import test from 'node:test';
import assert from 'node:assert/strict';
import { getStorageProvider, resetStorageProvider } from '../../src/server/storage/index.js';
import { GoogleDriveStorageProvider } from '../../src/server/storage/google-drive.js';
import { catalogCore, materializeCatalog, writeCatalogShards } from '../../src/server/storage/file-catalog-shards.js';
import { rememberStorageVersion } from '../../src/server/storage/version-token.js';
import { createCatalogAccounting } from '../../src/server/file-catalog-accounting.js';
import { createEmptyDatabase, getWorkspaceDatabase, mutateWorkspaceMetadata, resetWorkspaceStore } from '../../src/server/workspace-store.js';
import { replaceWorkspaceDocument } from '../../src/server/workspace-document-store.js';
import { applyPersonalSettings } from '../../src/shared/personal-settings.js';
import { defaultProjectWorkflow } from '../../src/shared/project-workflow.js';
import { readProjectWorkflow, writeProjectWorkflow } from '../../src/server/project-workflow-store.js';
import { readProjectAutomations, writeProjectAutomations, previewProjectAutomations } from '../../src/server/project-automations-store.js';
import { metadataWriteBase, patchCatalogMetadata } from '../../src/server/storage/catalog-metadata-write.js';
import { stageKnowledgeMetadata, materializeKnowledgeMetadata } from '../../src/server/storage/knowledge-metadata-shards.js';
import { storeKnowledgeBody } from '../../src/server/knowledge-body-store.js';
import { readKnowledgeSearchStatus, rebuildKnowledgeSearch } from '../../src/server/knowledge-migration.js';
import { queryKnowledgeIndex } from '../../src/server/knowledge-search-query.js';

async function fixture(t, extra = {}, { shardKnowledge = false } = {}) {
  const keys = ['VERCEL', 'WORKSPACE_WRITE_MODE', 'REDIS_URL', 'KNOWLEDGE_CATALOG_ENABLED', 'KNOWLEDGE_METADATA_SHARDS_ENABLED'];
  const env = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  delete process.env.VERCEL;
  resetStorageProvider();
  resetWorkspaceStore();
  const storage = getStorageProvider();
  let raw = {
    ...createEmptyDatabase(),
    _aggregateVersion: 1,
    revision: 9,
    members: [
      { id: 'me', role: 'Owner' },
      { id: 'other', role: 'Guest' },
    ],
    projects: [
      { id: 'p', name: 'Public' },
      { id: 'private', name: 'Private', access: 'private', members: ['other'] },
    ],
    files: [
      { id: 'f', project: 'p', name: 'Guide.md', storageName: 'guide', storageFileId: 'physical', bytes: 12, history: ['canonical metadata'] },
      { id: 'hidden', project: 'private', name: 'Private.txt', bytes: 20 },
    ],
    relations: [{ id: 'r', from: 'file:f', to: 'project:p', type: 'related' }],
    _documentRevisions: { knowledge: { revision: 2 }, bookmarks: { revision: 3 } },
    notifs: [
      { id: 'mine', recipient: 'me', read: false },
      { id: 'theirs', recipient: 'other', read: false },
    ],
    ...extra,
  };
  storage.init = async () => {};
  storage.loadDatabase = async () => structuredClone(raw);
  raw = await getWorkspaceDatabase(); // The same normalization used by canonical publication.
  resetWorkspaceStore();
  const parts = new Map();
  const writePart = async text => {
    const id = `part-${parts.size}`;
    parts.set(id, text);
    return id;
  };
  let root = await writeCatalogShards(raw, null, writePart);
  const reads = { full: 0, metadata: 0, core: 0, writes: 0 };
  const drive = new GoogleDriveStorageProvider();
  const knowledgeParts = new Map();
  drive.writeKnowledgeMetadata = async (text, sha) => {
    knowledgeParts.set(sha, text);
  };
  if (shardKnowledge) {
    process.env.KNOWLEDGE_CATALOG_ENABLED = 'true';
    process.env.KNOWLEDGE_METADATA_SHARDS_ENABLED = 'true';
    root = await stageKnowledgeMetadata(root, drive);
  }
  reads.knowledge = 0;
  drive.readKnowledgeMetadata = async sha => {
    reads.knowledge++;
    return knowledgeParts.get(sha);
  };
  drive.databaseFileId = 'db';
  let beforeWrite;
  drive.readDatabaseRoot = async (options = {}) => {
    reads.metadata++;
    return rememberStorageVersion(await materializeKnowledgeMetadata(structuredClone(root), drive, options), `v${root.revision}`);
  };
  drive.updateVersionedJson = async (request, options) => {
    if (beforeWrite) {
      const callback = beforeWrite;
      beforeWrite = null;
      callback(root);
    }
    if (options.headers['If-Match'] !== `v${root.revision}`) throw Object.assign(new Error('Precondition failed'), { code: 412 });
    let text = '';
    for await (const chunk of request.media.body) text += chunk;
    root = JSON.parse(text);
    reads.writes++;
    return { headers: { etag: `v${root.revision}` } };
  };
  drive.readCatalogPart = () => assert.fail('Metadata writes must not read immutable parts');
  storage.loadDatabaseMetadata = drive.loadDatabaseMetadata.bind(drive);
  storage.saveDatabaseMetadata = drive.saveDatabaseMetadata.bind(drive);
  storage.loadDatabaseCore = async options => {
    reads.core++;
    return shardKnowledge ? drive.loadDatabaseCore(options) : catalogCore(root, { identities: options.identities });
  };
  storage.loadDatabase = async () => {
    reads.full++;
    return rememberStorageVersion(await materializeCatalog(root, async id => parts.get(id)), `v${root.revision}`);
  };
  storage.saveDatabase = async (next, options) => {
    assert.equal(options.expectedEtag, `v${root.revision}`);
    root = await writeCatalogShards(next, root._fileCatalog, writePart);
    reads.writes++;
  };
  process.env.VERCEL = '1';
  process.env.WORKSPACE_WRITE_MODE = 'drive';
  delete process.env.REDIS_URL;
  t.after(() => {
    for (const key of keys) {
      if (env[key] === undefined) delete process.env[key];
      else process.env[key] = env[key];
    }
    resetStorageProvider();
    resetWorkspaceStore();
  });
  return {
    storage,
    reads,
    raw,
    root: () => root,
    full: () => materializeCatalog(root, async id => parts.get(id)),
    knowledge: () => materializeKnowledgeMetadata(structuredClone(root), drive),
    race: callback => {
      beforeWrite = callback;
    },
  };
}

test('document and personal saves read no catalog parts and never poison the full canonical cache', async t => {
  const f = await fixture(t);
  await getWorkspaceDatabase(); // A warm full cache must be invalidated by root-only writes.
  f.reads.full = 0;
  const descriptors = structuredClone(f.root()._fileCatalog.shards);
  const saved = await replaceWorkspaceDocument('knowledge', { knowledgeNotes: [{ id: 'n', title: 'Заметка Guide' }], knowledgeFolders: [] }, 2);
  assert.equal(saved.revision, 3);
  const preferences = await mutateWorkspaceMetadata(
    db =>
      applyPersonalSettings(db, 'me', {
        preferences: { lang: 'English (US)' },
        profile: { name: 'Updated' },
        readState: { ids: ['mine', 'theirs'], read: true },
      }),
    10,
    { scope: 'preferences', memberId: 'me' },
  );
  assert.equal(preferences.files.length, 2, 'Identity rows preserve API ACL projection and demand catalog totals');
  assert.equal(preferences.files[0].history, undefined);
  assert.equal(f.reads.full, 0);
  assert.equal(f.reads.writes, 2);
  assert.deepEqual(f.root()._fileCatalog.shards, descriptors);
  const complete = await getWorkspaceDatabase();
  assert.equal(f.reads.full, 1);
  assert.deepEqual(complete.files, f.raw.files);
  assert.equal(complete.knowledgeNotes[0].title, 'Заметка Guide');
  assert.equal(complete.members[0].name, 'Updated');
  assert.equal(complete.notifs[0].read, true);
  assert.equal(complete.notifs[1].read, false);
  assert.deepEqual(f.root()._fileCatalog.accounting, createCatalogAccounting(complete));
  assert.deepEqual(complete._fileRegistry, f.raw._fileRegistry);
});
test('workflow configuration uses root CAS without reading file parts; exact target replay does not write twice', async t => {
  const f = await fixture(t),
    owner = { id: 'me', role: 'admin' },
    viewer = { id: 'other', role: 'editor' };
  const before = await readProjectWorkflow('p', owner),
    flow = defaultProjectWorkflow();
  flow.wip.progress = 2;
  const pointers = structuredClone(f.root()._fileCatalog.shards),
    registry = structuredClone(f.root()._fileRegistry);
  await assert.rejects(writeProjectWorkflow('p', { workflow: flow, workflowHash: before.workflowHash }, viewer), { code: 'WORKSPACE_FORBIDDEN' });
  f.race(root => {
    root.revision++;
    root.ws = { name: 'Concurrent workspace' };
    root._fileCatalog.accounting.revision++;
    root._fileCatalog.accounting.catalogBytes++;
  });
  const saved = await writeProjectWorkflow('p', { workflow: flow, workflowHash: before.workflowHash }, owner);
  assert.equal(saved.revision, 1);
  assert.equal(saved.updatedBy, 'me');
  assert.equal(saved.workflow.wip.progress, 2);
  assert.equal(f.root().ws.name, 'Concurrent workspace');
  assert.equal(f.reads.writes, 1);
  assert.equal(f.reads.full, 0);
  const revision = f.root().revision;
  assert.equal((await writeProjectWorkflow('p', { workflow: flow, workflowHash: before.workflowHash }, owner)).revision, 1);
  assert.equal(f.root().revision, revision);
  assert.equal(f.reads.writes, 1);
  const stale = structuredClone(flow);
  stale.wip.progress = 3;
  await assert.rejects(writeProjectWorkflow('p', { workflow: stale, workflowHash: before.workflowHash }, owner), { code: 'WORKFLOW_STALE' });
  assert.deepEqual(f.root()._fileCatalog.shards, pointers);
  assert.deepEqual(f.root()._fileRegistry, registry);
  assert.deepEqual((await f.full()).files, f.raw.files);
  assert.equal(f.reads.full, 0);
  await assert.rejects(
    mutateWorkspaceMetadata(
      db => {
        db.projects[0].name = 'Forbidden rename';
        return db;
      },
      revision,
      { role: 'admin', scope: 'workflow' },
    ),
    { code: 'METADATA_WRITE_FORBIDDEN' },
  );
  assert.equal(f.root().revision, revision);
});
test('thin workflow activation refuses unknown legacy cycle identities before publication', async t => {
  const f = await fixture(t, { tasks: [{ id: 'legacy', title: 'Legacy', project: 'p', status: 'todo', cycleId: 'external-cycle' }] });
  const actor = { id: 'me', role: 'admin' },
    model = await readProjectWorkflow('p', actor);
  await assert.rejects(writeProjectWorkflow('p', { workflow: defaultProjectWorkflow(), workflowHash: model.workflowHash }, actor), {
    code: 'WORKFLOW_CYCLE_UNAVAILABLE',
  });
  assert.equal(f.reads.writes, 0);
  assert.equal(f.reads.full, 0);
  assert.equal(f.root().revision, 9);
});
test('workflow reads and writes retain sharded knowledge without reading its metadata or bodies, including denied actors', async t => {
  const notes = Array.from({ length: 1001 }, (_, i) => ({ id: `n-${i}`, title: `Заметка / Note ${i}`, summary: 'Metadata '.repeat(20) }));
  const f = await fixture(t, { knowledgeNotes: notes }, { shardKnowledge: true }),
    actor = { id: 'me', role: 'admin' };
  const directory = structuredClone(f.root()._knowledgeCatalog),
    files = structuredClone(f.root()._fileCatalog.shards);
  const model = await readProjectWorkflow('p', actor),
    flow = defaultProjectWorkflow();
  flow.wip.progress = 3;
  await assert.rejects(writeProjectWorkflow('p', { workflow: flow, workflowHash: model.workflowHash }, { id: 'other', role: 'viewer' }), {
    code: 'WORKSPACE_FORBIDDEN',
  });
  const saved = await writeProjectWorkflow('p', { workflow: flow, workflowHash: model.workflowHash }, actor);
  assert.equal(saved.workflow.wip.progress, 3);
  assert.equal(f.reads.knowledge, 0);
  assert.equal(f.reads.full, 0);
  assert.deepEqual(f.root()._knowledgeCatalog, directory);
  assert.deepEqual(f.root()._fileCatalog.shards, files);
  assert.equal(f.root().schemaVersion, 4);
  const complete = await f.knowledge();
  assert.equal(complete.knowledgeNotes.length, 1001);
  assert.equal(complete.knowledgeNotes.at(-1).title, notes.at(-1).title);
});

test('rebuilding sharded search metadata publishes only the index and preserves document revisions', async t => {
  const bodies = new Map();
  const note = await storeKnowledgeBody(
    { writeKnowledgeBody: async (text, sha) => bodies.set(sha, text) },
    { id: 'n', title: 'Guide', formatted_markdown: 'Калибровка and photogrammetry' },
  );
  const f = await fixture(t, { knowledgeNotes: [note] }, { shardKnowledge: true });
  const search = new Map();
  f.storage.readKnowledgeBody = async sha => bodies.get(sha);
  f.storage.readKnowledgeSearch = async sha => search.get(sha);
  f.storage.writeKnowledgeSearch = async (text, sha) => search.set(sha, text);
  const owner = { id: 'me', role: 'admin' };
  const before = structuredClone(f.root());
  const baseline = await f.knowledge();
  await assert.rejects(queryKnowledgeIndex(baseline, owner, [], { query: 'photogrammetry' }), { code: 'KNOWLEDGE_SEARCH_UNAVAILABLE' });
  assert.deepEqual(await readKnowledgeSearchStatus(owner), { status: 'unavailable', indexed: 0, total: 1, rebuiltAt: null });
  await assert.rejects(readKnowledgeSearchStatus({ id: 'other', role: 'viewer' }), { statusCode: 403 });
  await assert.rejects(rebuildKnowledgeSearch({ id: 'other', role: 'viewer' }), { statusCode: 403 });
  assert.deepEqual(await rebuildKnowledgeSearch(owner), { indexed: 1 });
  const rebuilt = await f.knowledge();
  for (const query of ['калибровка', 'photogrammetry']) assert.deepEqual((await queryKnowledgeIndex(rebuilt, owner, [], { query })).matches, ['n']);
  const status = await readKnowledgeSearchStatus(owner, [], { verify: true });
  assert.equal(status.status, 'verified');
  assert.equal(status.indexed, 1);
  assert.ok(Number.isFinite(Date.parse(status.checkedAt)));
  assert.ok(Number.isFinite(Date.parse(status.rebuiltAt)));
  search.delete(rebuilt._knowledgeSearch.parts[0].sha256);
  assert.equal((await readKnowledgeSearchStatus(owner, [], { verify: true })).status, 'unavailable', 'Read cold objects even after a successful search');
  const actual = structuredClone(f.root());
  delete actual._knowledgeCatalog.fields._knowledgeSearch;
  assert.deepEqual(actual, {
    ...before,
    revision: 10,
    updatedAt: actual.updatedAt,
    _fileCatalog: {
      ...before._fileCatalog,
      accounting: { ...before._fileCatalog.accounting, revision: 10, catalogBytes: before._fileCatalog.accounting.catalogBytes + 1 },
    },
  });
  assert.equal(f.reads.full, 0);
  assert.equal(f.reads.writes, 1);
});

test('automation metadata settings preserve receipts and reject attempts to erase the server journal', async t => {
  const f = await fixture(t),
    actor = { id: 'me', role: 'admin' };
  const history = [
    {
      id: 'a'.repeat(64),
      at: '2026-11-10T13:00:00.000Z',
      actorId: 'me',
      sourceRevision: 1,
      revision: 2,
      programHash: 'b'.repeat(64),
      tasks: ['former-task'],
      matchedTasks: 1,
      assignments: 1,
      noops: 0,
    },
  ];
  f.root().projects[0].automationHistory = structuredClone(history);
  const model = await readProjectAutomations('p', actor);
  assert.deepEqual(model.history, history);
  await assert.rejects(
    mutateWorkspaceMetadata(
      db => {
        db.projects[0].automationHistory = [];
        return db;
      },
      f.root().revision,
      { role: 'admin', scope: 'automations' },
    ),
    { code: 'METADATA_WRITE_FORBIDDEN' },
  );
  const program = {
    version: 1,
    rules: [{ id: 'r', name: 'New draft', enabled: false, trigger: { from: ['todo'], to: 'progress' }, actions: [{ field: 'priority', value: 'high' }] }],
  };
  const saved = await writeProjectAutomations('p', { program, programHash: model.programHash }, actor);
  assert.deepEqual(saved.history, history);
  assert.deepEqual(f.root().projects[0].automationHistory, history);
  assert.equal(f.reads.full, 0);
  assert.equal(f.reads.writes, 1);
});

test('automation activation and preview keep file/knowledge shards cold, including a root CAS race and lost acknowledgement replay', async t => {
  const notes = Array.from({ length: 1001 }, (_, i) => ({ id: 'n-' + i, title: 'Metadata ' + i, summary: 'Unchanged '.repeat(20) }));
  const f = await fixture(
      t,
      { knowledgeNotes: notes, tasks: [{ id: 'a', project: 'p', status: 'todo', priority: 'low', deps: [], subtasks: [] }] },
      { shardKnowledge: true },
    ),
    actor = { id: 'me', role: 'admin' };
  const directory = structuredClone(f.root()._knowledgeCatalog),
    files = structuredClone(f.root()._fileCatalog.shards),
    registry = structuredClone(f.root()._fileRegistry);
  const model = await readProjectAutomations('p', actor),
    program = {
      version: 1,
      rules: [{ id: 'r', name: 'Draft', enabled: true, trigger: { from: ['todo'], to: 'progress' }, actions: [{ field: 'priority', value: 'high' }] }],
    };
  await assert.rejects(writeProjectAutomations('p', { program, programHash: model.programHash }, { id: 'other', role: 'viewer' }), {
    code: 'WORKSPACE_FORBIDDEN',
  });
  f.race(root => {
    root.revision++;
    root.ws = { name: 'Concurrent configuration' };
    root._fileCatalog.accounting.revision++;
    root._fileCatalog.accounting.catalogBytes++;
  });
  const saved = await writeProjectAutomations('p', { program, programHash: model.programHash }, actor);
  assert.equal(saved.revision, 1);
  assert.equal(f.root().ws.name, 'Concurrent configuration');
  assert.equal(f.reads.writes, 1);
  const revision = f.root().revision;
  assert.equal((await writeProjectAutomations('p', { program, programHash: model.programHash }, actor)).revision, 1);
  assert.equal(f.root().revision, revision);
  assert.equal(f.reads.writes, 1);
  const preview = await previewProjectAutomations('p', { program, transitions: [{ taskId: 'a', to: 'progress' }] }, actor);
  assert.equal(preview.blocked, false);
  assert.equal(preview.canExecute, false);
  assert.equal(preview.appliedOperations, 0);
  assert.equal(f.root().tasks[0].status, 'todo');
  assert.equal(f.root().tasks[0].priority, 'low');
  assert.equal(f.root().revision, revision);
  assert.equal(f.reads.writes, 1);
  const stale = structuredClone(program);
  stale.rules[0].name += ' stale';
  await assert.rejects(writeProjectAutomations('p', { program: stale, programHash: model.programHash }, actor), { code: 'AUTOMATION_STALE' });
  assert.equal(f.reads.full, 0);
  assert.equal(f.reads.knowledge, 0);
  assert.deepEqual(f.root()._knowledgeCatalog, directory);
  assert.deepEqual(f.root()._fileCatalog.shards, files);
  assert.deepEqual(f.root()._fileRegistry, registry);
  assert.deepEqual((await f.full()).files, f.raw.files);
});

test('automation metadata scope cannot change tasks, project access, process, names or corrupt configuration', async t => {
  const f = await fixture(t, { tasks: [{ id: 'a', project: 'p', status: 'todo', priority: 'low', deps: [], subtasks: [] }] }),
    revision = f.root().revision;
  for (const mutate of [
    db => (db.projects[0].name = 'Forbidden'),
    db => (db.projects[0].members = ['forged']),
    db => (db.projects[0].workflow = defaultProjectWorkflow()),
    db => (db.tasks[0].priority = 'high'),
  ]) {
    await assert.rejects(
      mutateWorkspaceMetadata(
        db => {
          mutate(db);
          return db;
        },
        revision,
        { role: 'admin', scope: 'automations' },
      ),
      { code: 'METADATA_WRITE_FORBIDDEN' },
    );
    assert.equal(f.root().revision, revision);
  }
  const base = metadataWriteBase(f.root()),
    next = { ...structuredClone(base), revision: revision + 1, updatedAt: new Date().toISOString() };
  next.projects[0].automations = { version: 99, rules: [] };
  assert.throws(() => patchCatalogMetadata(f.root(), base, next, 'automations'), { code: 'AUTOMATION_INTEGRITY' });
  assert.equal(f.reads.writes, 0);
  assert.equal(f.reads.full, 0);
});

test('automation CAS retry rechecks revoked canonical membership instead of trusting the original admin profile', async t => {
  const f = await fixture(t),
    actor = { id: 'me', role: 'admin' },
    model = await readProjectAutomations('p', actor);
  const program = {
    version: 1,
    rules: [{ id: 'r', name: 'Draft', enabled: false, trigger: { from: ['todo'], to: 'progress' }, actions: [{ field: 'priority', value: 'high' }] }],
  };
  f.race(root => {
    root.revision++;
    root.members[0].role = 'Guest';
    root.members[1].role = 'Owner';
    root._fileCatalog.accounting.revision++;
    root._fileCatalog.accounting.catalogBytes++;
  });
  await assert.rejects(writeProjectAutomations('p', { program, programHash: model.programHash }, actor), { code: 'WORKSPACE_FORBIDDEN' });
  assert.equal(f.root().projects[0].automations, undefined);
  assert.equal(f.root().members[0].role, 'Guest');
  assert.equal(f.reads.writes, 0);
  assert.equal(f.reads.full, 0);
});

test('automation CAS retry preserves a concurrently saved rule set and reports stale intent', async t => {
  const f = await fixture(t),
    actor = { id: 'me', role: 'admin' },
    model = await readProjectAutomations('p', actor);
  const program = {
      version: 1,
      rules: [{ id: 'r', name: 'My draft', enabled: false, trigger: { from: ['todo'], to: 'progress' }, actions: [{ field: 'priority', value: 'high' }] }],
    },
    concurrent = structuredClone(program);
  concurrent.rules[0].name = 'Other session';
  f.race(root => {
    root.revision++;
    Object.assign(root.projects[0], {
      automations: concurrent,
      automationsRevision: 1,
      automationsUpdatedBy: 'me',
      automationsUpdatedAt: '2026-11-10T13:00:00Z',
    });
    root._fileCatalog.accounting.revision++;
    root._fileCatalog.accounting.catalogBytes++;
  });
  await assert.rejects(writeProjectAutomations('p', { program, programHash: model.programHash }, actor), { code: 'AUTOMATION_STALE' });
  assert.deepEqual(f.root().projects[0].automations, concurrent);
  assert.equal(f.root().projects[0].automationsRevision, 1);
  assert.equal(f.reads.writes, 0);
  assert.equal(f.reads.full, 0);
});

test('stale documents and forbidden personal/file/ACL changes never publish or materialize', async t => {
  const f = await fixture(t);
  await assert.rejects(replaceWorkspaceDocument('knowledge', { knowledgeNotes: [], knowledgeFolders: [] }, 1), { code: 'REVISION_CONFLICT' });
  for (const mutate of [
    db => {
      db.members[0].role = 'Admin';
      return db;
    },
    db => {
      db.files = [{ id: 'injected' }];
      return db;
    },
    db => applyPersonalSettings(db, 'other', { profile: { name: 'Impersonated' } }),
  ]) {
    await assert.rejects(mutateWorkspaceMetadata(mutate, 9, { scope: 'preferences', memberId: 'me' }));
  }
  await assert.rejects(
    mutateWorkspaceMetadata(db => db, 9, { scope: 'toString' }),
    TypeError,
  );
  assert.equal(f.reads.full, 0);
  assert.equal(f.reads.writes, 0);
  assert.equal(f.root().revision, 9);
});

test('root CAS retries unrelated edits without losing them and refuses a concurrently changed document', async t => {
  const f = await fixture(t);
  f.race(root => {
    root.revision++;
    root.ws = { name: 'Concurrent workspace' };
    root._fileCatalog.accounting.revision++;
    root._fileCatalog.accounting.catalogBytes++;
  });
  const saved = await replaceWorkspaceDocument('bookmarks', { links: [{ id: 'l', title: 'Bookmark', url: 'https://example.test' }], linkFolders: [] }, 3);
  assert.equal(saved.revision, 4);
  assert.equal(f.root().ws.name, 'Concurrent workspace');
  assert.equal(f.root().revision, 11);
  assert.equal(f.reads.full, 0);
  f.race(root => {
    root.revision++;
    root._documentRevisions.bookmarks.revision++;
    root._fileCatalog.accounting.revision++;
  });
  await assert.rejects(replaceWorkspaceDocument('bookmarks', { links: [], linkFolders: [] }, 4), { code: 'REVISION_CONFLICT', currentRevision: 5 });
  assert.equal(f.reads.writes, 1);
  assert.equal(f.root().links.length, 1);
  assert.equal(f.reads.full, 0);
});

test('legacy accounting and normalization side effects safely fall back to a complete canonical write', async t => {
  const f = await fixture(t);
  delete f.root()._fileCatalog.accounting;
  await replaceWorkspaceDocument('knowledge', { knowledgeNotes: [], knowledgeFolders: [] }, 2);
  assert.equal(f.reads.full, 1);
  assert.deepEqual((await f.full()).files, f.raw.files);
  delete f.root().projects[0].desc;
  await replaceWorkspaceDocument('knowledge', { knowledgeNotes: [], knowledgeFolders: [] }, 3);
  assert.equal(f.reads.full, 2);
  assert.equal(f.root().projects[0].desc, '');
  assert.deepEqual((await f.full()).files, f.raw.files);
});

test('oversized documents are rejected before publication, without using absent rows for capacity checks', async t => {
  const f = await fixture(t);
  await assert.rejects(
    replaceWorkspaceDocument(
      'knowledge',
      { knowledgeNotes: [{ id: 'n', title: 'Big', formatted_markdown: 'x'.repeat(4 * 1024 * 1024) }], knowledgeFolders: [] },
      2,
    ),
    { code: 'WORKSPACE_TOO_LARGE' },
  );
  assert.equal(f.reads.full, 0);
  assert.equal(f.reads.writes, 0);
});

test('HTTP demand preferences preserve ACL-filtered file totals/relations while legacy clients receive canonical rows', async t => {
  const f = await fixture(t);
  const keys = ['SESSION_SECRET', 'ACCESS_IDS_JSON'];
  const env = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  process.env.SESSION_SECRET = 'isolated-metadata-api-test-session-secret';
  const profile = { id: 'me', role: 'editor', name: 'Member', accessId: 'isolated-access' };
  process.env.ACCESS_IDS_JSON = JSON.stringify([profile]);
  t.after(() => {
    for (const key of keys) {
      if (env[key] === undefined) delete process.env[key];
      else process.env[key] = env[key];
    }
  });
  let sessions = [];
  f.storage.loadAuthSessions = async () => structuredClone(sessions);
  f.storage.saveAuthSessions = async records => {
    sessions = structuredClone(records);
  };
  const { app } = await import('../../src/server/app.js');
  const { createSession } = await import('../../src/server/auth.js');
  const { registerAuthSession } = await import('../../src/server/auth-session-store.js');
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const sessionId = 'metadata-test-session';
  const issuedAt = Date.now(),
    expiresAt = issuedAt + 3600000;
  await registerAuthSession({ id: sessionId, userId: 'me', createdAt: issuedAt, lastSeenAt: issuedAt, expiresAt });
  const token = createSession(profile, { sessionId, issuedAt, expiresAt });
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'X-Smena-File-Catalog': 'demand' };
  const origin = `http://127.0.0.1:${server.address().port}`;
  assert.equal((await fetch(`${origin}/api/preferences`, { method: 'PUT', body: '{}', headers: { 'Content-Type': 'application/json' } })).status, 401);
  // The current stored role is authoritative, not the role embedded at sign-in.
  f.root().members[0].role = 'Guest';
  for (const lang of ['English (US)', 'Русский']) {
    const response = await fetch(`${origin}/api/preferences`, { method: 'PUT', headers, body: JSON.stringify({ preferences: { lang } }) });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.deepEqual(body.fileCatalog, { total: 1, mode: 'demand' });
    assert.equal(Object.hasOwn(body.data, 'files'), false);
    assert.deepEqual(
      body.data.projects.map(project => project.id),
      ['p'],
    );
    assert.deepEqual(
      body.data.relations.map(relation => relation.id),
      ['r'],
    );
    assert.equal(body.preferences.lang, lang);
  }
  assert.equal(f.reads.full, 0);
  const receipt = await fetch(`${origin}/api/preferences`, {
    method: 'PUT',
    headers: { ...headers, Prefer: 'return=minimal' },
    body: JSON.stringify({ preferences: { lang: 'English (US)' } }),
  });
  assert.equal(receipt.status, 200);
  const ack = await receipt.json();
  assert.equal(ack.revision, ack.previousRevision + 1);
  assert.equal(ack.member.locale, 'en');
  assert.equal(ack.preferences.lang, 'English (US)');
  assert.equal(Object.hasOwn(ack, 'data'), false);
  assert.equal(Object.hasOwn(ack, 'fileCatalog'), false);
  const forbidden = await fetch(`${origin}/api/preferences`, { method: 'PUT', headers, body: JSON.stringify({ profile: { role: 'Owner' } }) });
  assert.equal(forbidden.status, 400);
  const document = await fetch(`${origin}/api/workspace-documents/knowledge`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ data: { knowledgeNotes: [], knowledgeFolders: [] }, revision: 2 }),
  });
  assert.equal(document.status, 403);
  assert.equal(f.reads.writes, 3);
  delete headers['X-Smena-File-Catalog'];
  const legacy = await fetch(`${origin}/api/preferences`, { method: 'PUT', headers, body: JSON.stringify({ preferences: { lang: 'Русский' } }) });
  assert.equal(legacy.status, 200);
  const body = await legacy.json();
  assert.deepEqual(body.data.files[0].history, ['canonical metadata']);
  assert.equal(body.data.files.length, 1);
  assert.equal(f.reads.full, 1);
  assert.equal(f.root().members[0].role, 'Guest');
  assert.deepEqual((await f.full()).files, f.raw.files);
});
