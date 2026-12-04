import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { unzipSync, strFromU8 } from 'fflate';
import { app } from '../../src/server/app.js';
import { createTrackedSession, getAccessProfiles } from '../../src/server/auth.js';
import { getStorageProvider, resetStorageProvider } from '../../src/server/storage/index.js';
import { getWorkspaceDatabase, replaceWorkspaceDatabase, resetWorkspaceStore } from '../../src/server/workspace-store.js';
import { createUploadTicket } from '../../src/server/upload-ticket.js';

test('authenticated editors can upload and range-download a workspace file', async t => {
  const directory = path.join(process.cwd(), '.data', 'tests', `file-routes-${process.pid}`);
  await fs.promises.rm(directory, { recursive: true, force: true });
  process.env.DATABASE_PATH = path.join(directory, 'workspace.json');
  process.env.UPLOADS_PATH = path.join(directory, 'uploads');
  process.env.SESSION_SECRET = 'file-route-session-secret-that-is-long-enough';
  process.env.ACCESS_IDS_JSON = JSON.stringify([
    { id: 'm1', name: 'Editor', email: 'editor@example.test', role: 'editor', accessId: 'editor-file-access-id-value', active: true },
  ]);
  delete process.env.VERCEL;
  resetStorageProvider();
  resetWorkspaceStore();
  t.after(async () => {
    resetStorageProvider();
    resetWorkspaceStore();
    delete process.env.DATABASE_PATH;
    delete process.env.UPLOADS_PATH;
    delete process.env.SESSION_SECRET;
    delete process.env.ACCESS_IDS_JSON;
    await fs.promises.rm(directory, { recursive: true, force: true });
  });

  const initial = await getWorkspaceDatabase();
  await replaceWorkspaceDatabase(
    {
      ...initial,
      ws: { name: 'Команда' },
      me: 'm1',
      members: [{ id: 'm1', name: 'Editor', email: 'editor@example.test' }],
      projects: [{ id: 'p1', name: 'Проект', members: ['m1'], fileFolders: [{ id: 'folder-a', name: 'A' }] }],
      tasks: [],
      files: [],
    },
    0,
  );
  const token = await createTrackedSession(getAccessProfiles()[0], { get: () => '' }, 'access_id');
  const prepared = await getWorkspaceDatabase();
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const uploadPreflight = await fetch(`${origin}/api/files/upload-preflight`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ project: 'p1', files: [{ name: 'image.png', size: 2048, type: 'image/png' }] }),
  });
  assert.equal(uploadPreflight.status, 200);
  assert.equal((await uploadPreflight.json()).bytes, 2048);
  const invalidPreflight = await fetch(`${origin}/api/files/upload-preflight`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ project: 'missing', files: [{ name: 'image.png', size: 2048 }] }),
  });
  assert.notEqual(invalidPreflight.status, 200);

  const form = new FormData();
  form.append('file', new Blob(['0123456789'], { type: 'text/plain' }), 'notes.txt');
  // A concurrent workspace write after the picker opened must not require sending the bytes again.
  form.append('revision', String(prepared.revision - 1));
  form.append('project', 'p1');
  form.append('folderId', 'folder-a');
  const uploadedResponse = await fetch(`${origin}/api/files/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  assert.equal(uploadedResponse.status, 201);
  const uploaded = await uploadedResponse.json();
  assert.equal(uploaded.file.name, 'notes.txt');
  assert.equal(uploaded.file.bytes, 10);
  assert.equal(uploaded.file.folderId, 'folder-a');
  assert.equal(uploaded.data.revision, prepared.revision + 1);
  assert.ok(uploaded.file.storageFileId);

  const contentResponse = await fetch(`${origin}/api/files/${uploaded.file.id}/content`, {
    headers: { Authorization: `Bearer ${token}`, Range: 'bytes=2-5' },
  });
  assert.equal(contentResponse.status, 206);
  assert.equal(contentResponse.headers.get('content-range'), 'bytes 2-5/10');
  assert.match(contentResponse.headers.get('content-disposition'), /^attachment;/);
  assert.equal(contentResponse.headers.get('content-security-policy'), "sandbox; default-src 'none'");
  assert.equal(contentResponse.headers.get('cross-origin-resource-policy'), 'same-origin');
  const etag = contentResponse.headers.get('etag');
  assert.match(etag, /^"[a-f\d]{64}"$/);
  assert.equal(await contentResponse.text(), '2345');

  const contentUrl = `${origin}/api/files/${uploaded.file.id}/content?download=1`;
  const resume = await fetch(contentUrl, { headers: { Authorization: `Bearer ${token}`, Range: 'bytes=6-', 'If-Range': etag } });
  assert.equal(resume.status, 206);
  assert.equal(resume.headers.get('etag'), etag);
  assert.equal(resume.headers.get('content-range'), 'bytes 6-9/10');
  assert.equal(await resume.text(), '6789');
  for (const [range, previous] of [
    ['bytes=6-', 'W/' + etag],
    ['bytes=20-', '"obsolete"'],
  ]) {
    const restarted = await fetch(contentUrl, { headers: { Authorization: `Bearer ${token}`, Range: range, 'If-Range': previous } });
    assert.equal(restarted.status, 200);
    assert.equal(restarted.headers.get('etag'), etag);
    assert.equal(restarted.headers.get('content-range'), null);
    assert.equal(await restarted.text(), '0123456789');
  }

  const suffixResponse = await fetch(`${origin}/api/files/${uploaded.file.id}/content`, {
    headers: { Authorization: `Bearer ${token}`, Range: 'bytes=-3' },
  });
  assert.equal(suffixResponse.status, 206);
  assert.equal(suffixResponse.headers.get('content-range'), 'bytes 7-9/10');
  assert.equal(await suffixResponse.text(), '789');

  const invalidRangeResponse = await fetch(`${origin}/api/files/${uploaded.file.id}/content`, {
    headers: { Authorization: `Bearer ${token}`, Range: 'bytes=20-30' },
  });
  assert.equal(invalidRangeResponse.status, 416);
  assert.equal(invalidRangeResponse.headers.get('content-range'), 'bytes */10');

  const headers = { Authorization: `Bearer ${token}`, 'X-Smena-File-Catalog': 'pages', 'Content-Type': 'application/json' };
  const manifest = await (await fetch(`${origin}/api/workspace`, { headers })).json();
  assert.equal(manifest.data.files, undefined);
  assert.equal(manifest.fileCatalog.total, 1);
  const catalog = await (await fetch(`${origin}/api/files/catalog?revision=${manifest.data.revision}`, { headers })).json();
  assert.equal(catalog.files[0].id, uploaded.file.id);
  const changed = { ...uploaded.file, name: 'renamed.txt' };
  // Model a cold Vercel worker: auth can read the root, but only the atomic
  // mutation may materialize canonical file records. No second pre-write load.
  const storage = getStorageProvider();
  const load = storage.loadDatabase.bind(storage);
  let fullReads = 0;
  storage.loadDatabaseCore = async () => ({ ...(await load()), files: [] });
  storage.loadDatabase = async () => {
    fullReads++;
    return load();
  };
  resetWorkspaceStore();
  process.env.VERCEL = '1';
  process.env.WORKSPACE_WRITE_MODE = 'drive';
  let patchResponse;
  try {
    patchResponse = await fetch(`${origin}/api/workspace`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ data: manifest.data, revision: manifest.data.revision, fileChanges: { upsert: [changed], remove: [] } }),
    });
    assert.equal(fullReads, 1, 'A cold catalog delta save materializes the catalog exactly once');
  } finally {
    delete process.env.VERCEL;
    delete process.env.WORKSPACE_WRITE_MODE;
    storage.loadDatabase = load;
    delete storage.loadDatabaseCore;
  }
  assert.equal(patchResponse.status, 200);
  const patched = await patchResponse.json();
  assert.equal(patched.data.files, undefined);
  assert.equal((await getWorkspaceDatabase()).files[0].name, 'renamed.txt');
  assert.equal((await fetch(`${origin}/api/files/catalog?revision=${manifest.data.revision}`, { headers })).status, 409);
  uploaded.data.revision = patched.data.revision;
  const preflight = await fetch(`${origin}/api/files/archive/preflight`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ ids: [uploaded.file.id], revision: patched.data.revision }),
  });
  assert.equal(preflight.status, 200);
  assert.deepEqual(await preflight.json(), { revision: patched.data.revision, files: 1, bytes: 10 });
  const stalePreflight = await fetch(`${origin}/api/files/archive/preflight`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ ids: [uploaded.file.id], revision: patched.data.revision - 1 }),
  });
  assert.equal(stalePreflight.status, 409);
  const archive = await fetch(`${origin}/api/files/archive?account=m1`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ ids: [uploaded.file.id], revision: patched.data.revision }),
  });
  assert.equal(archive.status, 200);
  assert.match(archive.headers.get('content-disposition'), /attachment/);
  const exported = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  assert.equal(strFromU8(exported['Проект/A/renamed.txt']), '0123456789');
  assert.equal(
    (
      await fetch(`${origin}/api/files/archive?account=other`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ ids: [uploaded.file.id], revision: patched.data.revision }),
      })
    ).status,
    409,
  );

  const jobResponse = await fetch(`${origin}/api/files/exports`, { method: 'POST', headers, body: JSON.stringify({ ids: [uploaded.file.id] }) });
  assert.equal(jobResponse.status, 201);
  const job = (await jobResponse.json()).job;
  const advanced = await fetch(`${origin}/api/files/exports/${job.id}/advance`, { method: 'POST', headers });
  assert.equal(advanced.status, 200);
  assert.equal((await advanced.json()).job.phase, 'ready');
  const resultUrl = `${origin}/api/files/exports/${job.id}/download?account=m1`;
  const result = await fetch(resultUrl, { headers });
  assert.equal(result.status, 200);
  const resultBytes = new Uint8Array(await result.arrayBuffer());
  assert.equal(strFromU8(unzipSync(resultBytes)['Проект/A/renamed.txt']), '0123456789');
  const range = await fetch(resultUrl, { headers: { ...headers, Range: 'bytes=12-35', 'If-Range': result.headers.get('etag') } });
  assert.equal(range.status, 206);
  assert.deepEqual(new Uint8Array(await range.arrayBuffer()), resultBytes.slice(12, 36));
  assert.equal((await fetch(`${origin}/api/files/exports/${job.id}`, { method: 'DELETE', headers })).status, 200);
  assert.equal((await fetch(resultUrl, { headers })).status, 410);
  uploaded.data.revision = (await getWorkspaceDatabase()).revision;
  const deletedResponse = await fetch(`${origin}/api/files/${uploaded.file.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ revision: uploaded.data.revision }),
  });
  assert.equal(deletedResponse.status, 200);
  const deleted = await deletedResponse.json();
  assert.equal(deleted.data.revision, uploaded.data.revision + 1);
  assert.equal(deleted.data.files.length, 0);

  const missingResponse = await fetch(`${origin}/api/files/${uploaded.file.id}/content`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(missingResponse.status, 404);
  const latest = await getWorkspaceDatabase();
  latest.projects.push({ id: 'private-project', name: 'Private', private: true, members: ['another-member'] });
  const privateFile = { id: 'private-file', name: 'Private metadata', project: 'private-project', type: 'doc' };
  latest.files.push(privateFile);
  const privateData = await replaceWorkspaceDatabase(latest, latest.revision);
  const demandHeaders = { ...headers, 'X-Smena-File-Catalog': 'demand' };
  const bootstrap = await (await fetch(`${origin}/api/workspace`, { headers: demandHeaders })).json();
  assert.equal(bootstrap.data.files, undefined);
  assert.equal(bootstrap.fileCatalog.mode, 'demand');
  assert.equal(bootstrap.fileCatalog.total, 0);
  for (const [route, body] of [
    ['query', { revision: privateData.revision, project: 'private-project' }],
    ['resolve', { revision: privateData.revision, ids: ['private-file'] }],
  ]) {
    const result = await fetch(`${origin}/api/files/catalog/${route}`, { method: 'POST', headers: demandHeaders, body: JSON.stringify(body) });
    assert.equal(result.status, 200);
    const value = await result.json();
    assert.deepEqual(value.files, []);
    assert.equal(JSON.stringify(value).includes('Private metadata'), false);
  }
  const forbiddenChange = await fetch(`${origin}/api/workspace`, {
    method: 'PUT',
    headers: demandHeaders,
    body: JSON.stringify({ revision: privateData.revision, data: bootstrap.data, fileChanges: { upsert: [{ ...privateFile, name: 'Tampered' }], remove: [] } }),
  });
  assert.equal(forbiddenChange.status, 403);
  assert.equal((await getWorkspaceDatabase()).files[0].name, 'Private metadata');
  const check = async payload =>
    fetch(`${origin}/api/files/upload-check`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ ticket: createUploadTicket({ profileId: getAccessProfiles()[0].id, ...payload }) }),
    });
  assert.equal((await check({ projectId: 'p1', folderId: 'folder-a' })).status, 200);
  assert.equal((await check({ projectId: 'private-project' })).status, 403);
  assert.equal((await check({ profileId: 'another-account', projectId: 'p1' })).status, 403);
  const recover = async payload =>
    fetch(`${origin}/api/files/upload-check`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ ticket: createUploadTicket({ profileId: getAccessProfiles()[0].id, projectId: 'p1', ...payload }, Date.now() - 2 * 86400000) }),
    });
  const renewed = await recover({});
  assert.equal(renewed.status, 200);
  assert.ok((await renewed.json()).ticket.startsWith('smena_upload_'));
  assert.equal((await recover({ profileId: 'another-account' })).status, 403);
  assert.equal((await recover({ projectId: 'private-project' })).status, 403);
});
