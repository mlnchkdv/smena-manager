import { htmlPreviewDocument, decodeHtml, HTML_PREVIEW_CSP, INTERACTIVE_HTML_PREVIEW_CSP, HTML_PREVIEW_MAX_BYTES } from './html-preview.js';
import crypto from 'node:crypto';
import { installHtmlReaderPosition } from '../shared/html-reader-frame.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Router, urlencoded } from 'express';
import multer from 'multer';
import { requireRole, getWorkspaceAccessProfiles } from './auth.js';
import { searchFilePage } from './file-search.js';
import { requestSignal } from './request-signal.js';
import { filePresentationType, formatFileSize, getFileResponsePolicy, getFileUploadPolicy, validateFileUpload, multipartFilename } from './file-policy.js';
import { getStorageProvider } from './storage/index.js';
import {
  getWorkspaceDatabase,
  getWorkspaceFileCatalogPage,
  getWorkspaceFileSnapshot,
  getWorkspaceFilesSnapshot,
  queryWorkspaceFileCatalog,
  mutateWorkspaceCatalogCommand,
  getWorkspaceUploadSnapshot,
  RevisionConflictError,
} from './workspace-store.js';
import { createUploadTicket, renewUploadTicket, verifyUploadTicket } from './upload-ticket.js';
import { detachTaskFile } from '../shared/file-identity.js';
import { memberForProfile } from '../shared/member-identity.js';
import { canEditProject, canReadProject } from '../shared/project-access.js';
import { retainDetachedFile } from './file-retention.js';
import { reportProviderError } from './provider-safety.js';
import { registerFileMetadata } from './file-registry.js';
import { workspaceMemberRole } from '../shared/workspace-access.js';
import { assertFileFolder } from '../shared/file-organization.js';
import { createFileArchivePlan, STREAM_ZIP_POLICY } from '../shared/file-archive-policy.js';
import { streamFileArchive } from './file-archive-stream.js';
import { assertArchiveFileAccess } from './file-archive-access.js';
import { uploadCapacity } from '../shared/upload-capacity.js';
import { safeMedia } from '../shared/media-policy.js';
import { mediaBackupRouter } from './media-backup-routes.js';

const temporaryDirectory = path.join(os.tmpdir(), 'smena-manager-uploads');
const DIRECT_UPLOAD_CHUNK_BYTES = 8 * 1024 * 1024;
fs.mkdirSync(temporaryDirectory, { recursive: true });
const upload = multer({
  storage: multer.diskStorage({
    destination: (_request, _file, callback) => callback(null, temporaryDirectory),
    filename: (_request, _file, callback) => callback(null, `${Date.now()}-${crypto.randomBytes(12).toString('hex')}.upload`),
  }),
  limits: { fileSize: getFileUploadPolicy().proxyMaxFileSizeBytes, files: 1, fields: 10 },
});

function expectedRevision(value) {
  const revision = Number(value);
  if (!Number.isSafeInteger(revision) || revision < 0) throw new TypeError('A non-negative expected revision is required.');
  return revision;
}

function storageFilename(originalName) {
  const extension = path
    .extname(originalName)
    .toLowerCase()
    .replace(/[^.a-z0-9]/g, '')
    .slice(0, 12);
  return `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${extension}`;
}

function memberIdFor(database, user) {
  return memberForProfile(database, user)?.id || user.id;
}

export function assertFileTarget(database, user, projectId, taskId, folderId = null) {
  const project = database.projects?.find(item => item.id === projectId);
  if (!project) throw new TypeError('Unknown project.');
  const memberId = memberIdFor(database, user);
  const member = database.members?.find(item => item.id === memberId);
  if (!member || ['removed', 'deactivated'].includes(member.status) || !canEditProject(project, memberId, workspaceMemberRole(member))) {
    throw Object.assign(new Error('You do not have access to this project.'), { statusCode: 403, code: 'FILE_FORBIDDEN' });
  }
  if (taskId && !database.tasks?.some(task => task.id === taskId && task.project === projectId)) throw new TypeError('Unknown task.');
  assertFileFolder(project, folderId);
}

function appendFileRecord(database, user, metadata, stored, projectId, taskId, folderId = null) {
  assertFileTarget(database, user, projectId, taskId, folderId);
  const existing = database.files?.find(item => item.storageFileId === stored.fileId);
  if (existing) return existing;
  const fileRecord = {
    id: `file-${crypto.randomUUID()}`,
    project: projectId,
    task: taskId,
    folderId,
    name: metadata.name,
    type: filePresentationType(metadata.name),
    size: formatFileSize(metadata.size),
    bytes: metadata.size,
    mimeType: metadata.mimeType,
    storageName: stored.filename,
    ...(stored.sha256 ? { sha256: stored.sha256 } : {}),
    storageFileId: stored.fileId,
    ownerId: user.id,
    by: memberIdFor(database, user),
    at: Date.now(),
  };
  database.files = Array.isArray(database.files) ? database.files : [];
  database.files.unshift(fileRecord);
  registerFileMetadata(database, fileRecord, true);
  database._pendingUploads = (database._pendingUploads || []).filter(upload => upload.filename !== stored.filename);
  if (taskId) {
    const task = database.tasks.find(item => item.id === taskId);
    task.attachments = Array.isArray(task.attachments) ? task.attachments : [];
    task.attachments.push(fileRecord);
  }
  return fileRecord;
}

function parseRange(value, size) {
  if (!value) return undefined;
  const match = /^bytes=(\d*)-(\d*)$/.exec(value.trim());
  if (!match || (!match[1] && !match[2])) return null;
  if (!match[1]) {
    const suffix = Math.min(size, Number(match[2]));
    return Number.isFinite(suffix) && suffix > 0 ? { start: size - suffix, end: size - 1 } : null;
  }
  const start = Number(match[1]);
  const end = match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  return Number.isFinite(start) && Number.isFinite(end) && start >= 0 && start <= end ? { start, end } : null;
}

function contentDisposition(filename, attachment) {
  const fallback = filename.replace(/[^a-z0-9._-]+/gi, '_').slice(0, 160) || 'download';
  return `${attachment ? 'attachment' : 'inline'}; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

export const fileRouter = Router();
const activeArchives = new Map();
fileRouter.post('/archive/preflight', async (request, response, next) => {
  try {
    const database = await getWorkspaceFilesSnapshot(request.user, request.body.ids);
    if (database.revision !== expectedRevision(request.body.revision)) throw new RevisionConflictError(database.revision);
    const plan = createFileArchivePlan({ ...database, me: memberIdFor(database, request.user) }, request.body.ids, request.user.role, STREAM_ZIP_POLICY);
    for (const item of plan) assertArchiveFileAccess(database, request.user, item.file);
    if (activeArchives.get(request.user.id) > Date.now() || [...activeArchives.values()].filter(expiry => expiry > Date.now()).length >= 8)
      throw Object.assign(new Error('Another archive is being downloaded. Try again later.'), { statusCode: 429 });
    response.json({ revision: database.revision, files: plan.length, bytes: plan.reduce((sum, item) => sum + item.file.bytes, 0) });
  } catch (error) {
    next(error);
  }
});
fileRouter.post('/archive', urlencoded({ extended: false, limit: '128kb', parameterLimit: 5 }), async (request, response, next) => {
  const controller = new AbortController();
  let timer,
    lease = null;
  const abort = () => {
    if (!response.writableFinished) controller.abort(new Error('Archive download interrupted.'));
  };
  try {
    for (const [id, expires] of activeArchives) if (expires <= Date.now()) activeArchives.delete(id);
    if (request.get('sec-fetch-site') === 'cross-site' || !request.query.account || request.query.account !== request.user.id)
      throw Object.assign(new Error('The account changed in another tab. Reload this page to continue.'), { statusCode: 403 });
    if (activeArchives.has(request.user.id) || activeArchives.size >= 8)
      throw Object.assign(new Error('Another archive is being downloaded. Try again later.'), { statusCode: 429 });
    lease = Date.now() + 55000;
    activeArchives.set(request.user.id, lease);
    const ids = typeof request.body.ids === 'string' ? JSON.parse(request.body.ids) : request.body.ids;
    const database = await getWorkspaceFilesSnapshot(request.user, ids);
    if (database.revision !== expectedRevision(request.body.revision)) throw new RevisionConflictError(database.revision);
    const data = { ...database, me: memberIdFor(database, request.user) };
    const plan = createFileArchivePlan(data, ids, request.user.role, STREAM_ZIP_POLICY);
    timer = setTimeout(() => controller.abort(new Error('Archive time limit reached. Download a smaller batch.')), 45000);
    response.once('close', abort);
    response.setHeader('Content-Type', 'application/zip');
    response.setHeader('Content-Disposition', 'attachment; filename="smena-files-stream.zip"');
    response.setHeader('X-Accel-Buffering', 'no');
    await streamFileArchive(
      plan,
      response,
      (file, signal) => {
        const pending = getStorageProvider().openDownloadStream(file.storageName, file.storageFileId);
        return new Promise((resolve, reject) => {
          const cancel = () => reject(signal.reason);
          signal.addEventListener('abort', cancel, { once: true });
          pending.then(
            result => {
              signal.removeEventListener('abort', cancel);
              if (signal.aborted) {
                result?.stream?.destroy();
                reject(signal.reason);
              } else resolve(result);
            },
            error => {
              signal.removeEventListener('abort', cancel);
              reject(error);
            },
          );
        });
      },
      {
        signal: controller.signal,
        validate: async file => {
          const latest = await getWorkspaceFileSnapshot(request.user, file.id);
          assertArchiveFileAccess(latest, request.user, file);
        },
      },
    );
  } catch (error) {
    if (response.headersSent) response.destroy(error);
    else {
      response.removeHeader('Content-Disposition');
      response.removeHeader('Content-Type');
      next(error);
    }
  } finally {
    clearTimeout(timer);
    response.removeListener('close', abort);
    if (lease && activeArchives.get(request.user.id) === lease) activeArchives.delete(request.user.id);
  }
});

fileRouter.post('/catalog/query', async (request, response, next) => {
  try {
    const query = request.body;
    const start = performance.now();
    const page = await queryWorkspaceFileCatalog(request.user, query);
    const found = performance.now();
    // Resolve only visible result IDs, against the same authorized catalog revision.
    if (query.recordsAtRevision === page.revision && !query.countsOnly) {
      const known = new Set(Array.isArray(query.knownFileIds) ? query.knownFileIds.slice(0, 100) : []);
      const ids = page.files.map(file => file.id).filter(id => !known.has(id));
      if (ids.length) {
        const records = await getWorkspaceFileCatalogPage(request.user, { revision: page.revision, ids });
        if (records.nextOffset === null) page.records = records.files;
      } else page.records = [];
    }
    const { catalogStart, catalogAuthenticated } = response.locals;
    if (catalogAuthenticated !== undefined) {
      response.setHeader(
        'Server-Timing',
        [
          `auth;dur=${(catalogAuthenticated - catalogStart).toFixed(1)}`,
          `workspace;dur=${(start - catalogAuthenticated).toFixed(1)}`,
          `search;dur=${(found - start).toFixed(1)}`,
          `rows;dur=${(performance.now() - found).toFixed(1)}`,
        ].join(', '),
      );
    }
    response.json(page);
  } catch (error) {
    next(error);
  }
});

fileRouter.post('/catalog/counts', async (request, response, next) => {
  const signal = requestSignal(request, response);
  try {
    response.setHeader('Cache-Control', 'no-store');
    response.json(await queryWorkspaceFileCatalog(request.user, { ...request.body, countsOnly: true }, { signal }));
  } catch (error) {
    if (!signal.aborted) next(error);
  }
});
fileRouter.post('/catalog/search', async (request, response, next) => {
  const signal = requestSignal(request, response);
  try {
    response.setHeader('Cache-Control', 'no-store');
    response.json(await searchFilePage({ ...request.body, signal }, request.user, getWorkspaceAccessProfiles()));
  } catch (error) {
    if (!signal.aborted) next(error);
  }
});

fileRouter.post('/catalog/resolve', async (request, response, next) => {
  try {
    if (!Array.isArray(request.body?.ids)) throw new TypeError('File identities are required.');
    response.json(
      await getWorkspaceFileCatalogPage(request.user, {
        revision: request.body.revision,
        token: request.body.token,
        ids: request.body.ids,
        offset: request.body.offset || 0,
      }),
    );
  } catch (error) {
    next(error);
  }
});

fileRouter.get('/catalog', async (request, response, next) => {
  try {
    response.json(
      await getWorkspaceFileCatalogPage(request.user, {
        revision: Number(request.query.revision),
        offset: Number(request.query.offset || 0),
        project: request.query.project || 'all',
        token: request.query.token,
      }),
    );
  } catch (error) {
    next(error);
  }
});

fileRouter.use('/media-backups', mediaBackupRouter);
fileRouter.post('/upload-preflight', requireRole('admin', 'editor'), async (request, response, next) => {
  try {
    const input = request.body;
    if (!Array.isArray(input?.files) || !input.files.length || input.files.length > 500) throw new TypeError('Choose 1–500 files.');
    const storage = getStorageProvider();
    const direct = typeof storage.createResumableUpload === 'function';
    const bytes = input.files.reduce(
      (sum, file) => sum + validateFileUpload({ originalname: file.name, size: file.size, mimetype: file.type }, process.env, { proxy: !direct }).size,
      0,
    );
    if (!Number.isSafeInteger(bytes)) throw new TypeError('Upload batch is too large.');
    const database = await getWorkspaceDatabase({ fields: ['projects', 'tasks', 'members'] });
    try {
      assertFileTarget(database, request.user, input.project, input.task, input.folderId);
    } catch (error) {
      if (error.code === 'FILE_FORBIDDEN') throw error;
      throw Object.assign(new Error('The upload destination is unavailable.'), { statusCode: 404, code: 'FILE_TARGET_UNAVAILABLE' });
    }
    let status;
    try {
      status = await storage.getStatus();
    } catch {
      throw Object.assign(new Error('Storage is unavailable.'), { statusCode: 503, code: 'FILE_STORAGE_UNAVAILABLE' });
    }
    const reserved = Number.isSafeInteger(input.reservedBytes) && input.reservedBytes >= 0 ? input.reservedBytes : 0;
    response.json(uploadCapacity(bytes, status, reserved));
  } catch (error) {
    next(error);
  }
});
fileRouter.get('/policy', (_request, response) => {
  const policy = getFileUploadPolicy();
  const storage = getStorageProvider();
  const directUploadEnabled = typeof storage.createResumableUpload === 'function';
  response.json({ ...policy, maxFileSizeBytes: directUploadEnabled ? policy.maxFileSizeBytes : policy.proxyMaxFileSizeBytes, directUploadEnabled });
});

const receiveSingleFile = (request, response, next) => {
  upload.single('file')(request, response, error => {
    if (error) {
      error.statusCode = error.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
      next(error);
    } else next();
  });
};

fileRouter.post('/upload', requireRole('admin', 'editor'), receiveSingleFile, async (request, response, next) => {
  const temporaryPath = request.file?.path;
  let stored = null;
  try {
    if (!request.file) throw new TypeError('No file was uploaded.');
    const metadata = validateFileUpload(
      { ...request.file, originalname: typeof request.body?.name === 'string' ? request.body.name : multipartFilename(request.file.originalname) },
      process.env,
      { proxy: true },
    );
    const revision = expectedRevision(request.body?.revision);
    const projectId = String(request.body?.project || '').trim();
    const taskId = String(request.body?.task || '').trim() || null;
    const folderId = request.body?.folderId || null;
    const filename = storageFilename(metadata.name);
    assertFileTarget(await getWorkspaceDatabase({ fields: ['projects', 'tasks', 'members'] }), request.user, projectId, taskId, folderId);
    stored = await getStorageProvider().uploadFile(filename, { path: request.file.path, size: metadata.size }, metadata.mimeType);
    response.status(201).json(await registerStoredUpload(request, metadata, stored, { projectId, taskId, folderId }, revision));
  } catch (error) {
    // A timed-out conditional write may already have published the reference.
    // Never destroy uploaded content based solely on an unconfirmed response.
    // Unreferenced proxy uploads need later reconciliation, not eager deletion.
    if (stored) reportProviderError('[Files] Uploaded content retained after an unconfirmed catalog write', error);
    next(error);
  } finally {
    if (temporaryPath) await fs.promises.unlink(temporaryPath).catch(() => undefined);
  }
});

export async function startResumableFileUpload(request) {
  const metadata = validateFileUpload({
    originalname: request.body?.name,
    mimetype: request.body?.mimeType,
    size: request.body?.size,
  });
  const projectId = String(request.body?.project || '').trim();
  const taskId = String(request.body?.task || '').trim() || null;
  const folderId = request.body?.folderId || null;
  assertFileTarget(await getWorkspaceDatabase({ fields: ['projects', 'tasks', 'members'] }), request.user, projectId, taskId, folderId);
  const storage = getStorageProvider();
  if (typeof storage.createResumableUpload !== 'function') {
    throw Object.assign(new Error('Direct uploads are unavailable for this storage provider.'), {
      statusCode: 409,
      code: 'DIRECT_UPLOAD_UNAVAILABLE',
    });
  }
  const filename = request.uploadIdentity?.filename || storageFilename(metadata.name);
  const marker = request.uploadIdentity?.marker || crypto.randomUUID();
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const current = await getWorkspaceDatabase({ fields: ['revision', 'projects', 'tasks', 'members'] });
    try {
      await mutateWorkspaceCatalogCommand(
        (database, actor = request.user) => {
          assertFileTarget(database, actor, projectId, taskId, folderId);
          const pending = database._pendingUploads || [];
          const prior = pending.find(item => item.filename === filename);
          if (prior) {
            if (prior.marker !== marker || prior.ownerId !== request.user.id || prior.projectId !== projectId || prior.size !== metadata.size)
              throw Object.assign(new Error('Upload reservation mismatch.'), { code: 'UPLOAD_IDENTITY_CONFLICT', statusCode: 409 });
            return database;
          }
          if (pending.length >= 500)
            throw Object.assign(new Error('Too many pending uploads. Try again later.'), { statusCode: 429, code: 'UPLOAD_QUEUE_FULL' });
          database._pendingUploads = [
            ...pending,
            {
              filename,
              marker,
              size: metadata.size,
              mimeType: metadata.mimeType,
              ownerId: request.user.id,
              projectId,
              taskId,
              folderId,
              createdAt: Date.now(),
            },
          ];
          return database;
        },
        current.revision,
        { role: 'admin', user: request.user, demand: request.get('x-smena-file-catalog') === 'demand', project: projectId },
      );
      break;
    } catch (error) {
      if (!(error instanceof RevisionConflictError) || attempt === 2) throw error;
    }
  }
  const session = await storage.createResumableUpload(
    filename,
    metadata.size,
    metadata.mimeType,
    marker,
    request.get('origin') || process.env.APP_ORIGIN || '',
  );
  const ticket = createUploadTicket({
    profileId: request.user.id,
    projectId,
    taskId,
    folderId,
    name: metadata.name,
    size: metadata.size,
    mimeType: metadata.mimeType,
    filename,
    marker,
  });
  return { uploadUrl: session.uploadUrl, ticket, chunkSizeBytes: DIRECT_UPLOAD_CHUNK_BYTES };
}
fileRouter.post('/upload-session', requireRole('admin', 'editor'), async (request, response, next) => {
  try {
    response.status(201).json(await startResumableFileUpload(request));
  } catch (error) {
    next(error);
  }
});

fileRouter.post('/upload-check', requireRole('admin', 'editor'), async (request, response, next) => {
  try {
    const ticket = verifyUploadTicket(request.body?.ticket, Date.now(), { allowRenewal: true });
    if (ticket.profileId !== request.user.id)
      throw Object.assign(new Error('This upload belongs to another account.'), { statusCode: 403, code: 'FILE_FORBIDDEN' });
    assertFileTarget(await getWorkspaceDatabase({ fields: ['projects', 'tasks', 'members'] }), request.user, ticket.projectId, ticket.taskId, ticket.folderId);
    response.setHeader('Cache-Control', 'no-store');
    response.json({ ok: true, ticket: renewUploadTicket(ticket) });
  } catch (error) {
    next(error);
  }
});

export async function completeResumableFileUpload(request) {
  const ticket = verifyUploadTicket(request.body?.ticket);
  if (ticket.profileId !== request.user.id) {
    throw Object.assign(new Error('This upload belongs to another account.'), { statusCode: 403, code: 'FILE_FORBIDDEN' });
  }
  const storage = getStorageProvider();
  if (typeof storage.verifyResumableUpload !== 'function') {
    throw Object.assign(new Error('Direct uploads are unavailable for this storage provider.'), {
      statusCode: 409,
      code: 'DIRECT_UPLOAD_UNAVAILABLE',
    });
  }
  const stored = await storage.verifyResumableUpload(ticket.filename, ticket.size, ticket.marker, String(request.body?.fileId || '').trim());
  if (!stored) {
    throw Object.assign(new Error('The uploaded Google Drive file could not be verified.'), {
      statusCode: 400,
      code: 'UPLOAD_VERIFICATION_FAILED',
    });
  }
  if (request.expectedSha256 && stored.sha256 !== request.expectedSha256)
    throw Object.assign(new Error('Upload checksum mismatch.'), { statusCode: 409, code: 'UPLOAD_CHECKSUM_MISMATCH' });
  const metadata = { name: ticket.name, size: ticket.size, mimeType: ticket.mimeType };
  return registerStoredUpload(request, metadata, stored, ticket);
}

async function registerStoredUpload(request, metadata, stored, target, initialRevision) {
  let fileRecord;
  let data;
  for (let attempt = 0; attempt < 3; attempt++) {
    let revision = initialRevision;
    if (attempt || revision === undefined) {
      const current = await getWorkspaceUploadSnapshot(`id:${stored.fileId}`);
      assertFileTarget(current, request.user, target.projectId, target.taskId, target.folderId);
      const existing = current.files?.find(item => item.storageFileId === stored.fileId);
      if (existing) return { file: existing, data: current };
      revision = current.revision;
    }
    try {
      data = await mutateWorkspaceCatalogCommand(
        async (database, actor = request.user) => {
          if (request.authorizeCatalogWrite) await request.authorizeCatalogWrite(database);
          fileRecord = appendFileRecord(database, actor, metadata, stored, target.projectId, target.taskId, target.folderId);
          return database;
        },
        revision,
        {
          role: request.user.role,
          user: request.user,
          demand: request.get('x-smena-file-catalog') === 'demand',
          project: target.projectId,
          physicalKey: `id:${stored.fileId}`,
        },
      );
      break;
    } catch (error) {
      if (!(error instanceof RevisionConflictError) || attempt === 2) throw error;
    }
  }
  return { file: fileRecord, data };
}
fileRouter.post('/upload-complete', requireRole('admin', 'editor'), async (request, response, next) => {
  try {
    response.status(201).json(await completeResumableFileUpload(request));
  } catch (error) {
    next(error);
  }
});

export async function renderHtmlFilePreview(request, response, next) {
  try {
    if (request.query.account !== request.user.id) return response.sendStatus(403);
    const interactive = request.query.mode === 'interactive';
    const reader = request.query.reader === '1';
    if ((interactive || reader) && (request.get('Sec-Fetch-Dest') !== 'iframe' || request.get('Sec-Fetch-Site') !== 'same-origin'))
      return response.sendStatus(403);
    const data = await getWorkspaceFileSnapshot(request.user, request.params.id);
    const file = data.files?.find(row => row.id === request.params.id && !row.archived);
    const project = data.projects?.find(row => row.id === file?.project);
    if (!file?.storageName || !canReadProject(project, memberIdFor(data, request.user), request.user.role)) return response.sendStatus(404);
    if (!/\.html?$/i.test(file.name) && !['text/html', 'application/xhtml+xml'].includes(String(file.mimeType).split(';')[0])) return response.sendStatus(415);
    if (file.bytes > HTML_PREVIEW_MAX_BYTES) return response.sendStatus(413);
    const result = await getStorageProvider().openDownloadStream(file.storageName, file.storageFileId);
    if (!result) return response.sendStatus(404);
    const chunks = [];
    let size = 0;
    for await (const chunk of result.stream) {
      size += chunk.length;
      if (size > HTML_PREVIEW_MAX_BYTES) {
        result.stream.destroy();
        return response.sendStatus(413);
      }
      chunks.push(chunk);
    }
    const source = decodeHtml(Buffer.concat(chunks), file.mimeType);
    const nonce = reader ? crypto.randomBytes(18).toString('base64') : '';
    const script = reader ? `<script nonce="${nonce}">(${installHtmlReaderPosition.toString()})()</script>` : '';
    const safePolicy = reader
      ? HTML_PREVIEW_CSP.replace('sandbox;', 'sandbox allow-scripts;').replace("script-src 'none'", `script-src 'nonce-${nonce}'`)
      : HTML_PREVIEW_CSP;
    response
      .set({
        'Content-Security-Policy': interactive ? INTERACTIVE_HTML_PREVIEW_CSP : safePolicy,
        'Referrer-Policy': 'no-referrer',
        'Cache-Control': 'private, no-store',
      })
      .type('html')
      .send((interactive ? source : htmlPreviewDocument(source)) + script);
  } catch (error) {
    next(error);
  }
}
fileRouter.get('/:id/html-preview', renderHtmlFilePreview);

export async function streamFileContent(request, response, next) {
  const lookupStarted = performance.now();
  try {
    const database = await getWorkspaceFileSnapshot(request.user, request.params.id);
    const file = database.files?.find(item => item.id === request.params.id);
    if (request.publicFileGuard) await request.publicFileGuard(database, file);
    if (!file?.storageName) {
      response.status(404).json({ error: 'Stored file not found.', code: 'FILE_NOT_FOUND' });
      return;
    }
    const project = database.projects?.find(item => item.id === file.project);
    const memberId = memberIdFor(database, request.user);
    if (!canReadProject(project, memberId, request.user.role)) {
      response.status(403).json({ error: 'You do not have access to this file.', code: 'FILE_FORBIDDEN' });
      return;
    }
    if (request.query.media === '1' && (request.query.account !== request.user.id || !safeMedia(file)))
      throw Object.assign(new Error('Media preview is unavailable.'), { statusCode: 403, code: 'FILE_FORBIDDEN' });
    const range = parseRange(request.get('range'), Number(file.bytes || 0));
    const ifRange = request.get('if-range');
    const streamStarted = performance.now();
    const result = range === null && !ifRange ? null : await getStorageProvider().openDownloadStream(file.storageName, file.storageFileId, range, { ifRange });
    if (range === null && (!ifRange || result?.etag === ifRange)) {
      result?.stream.destroy();
      response
        .status(416)
        .setHeader('Content-Range', `bytes */${result?.size ?? (file.bytes || 0)}`)
        .end();
      return;
    }
    if (!result) {
      response.status(404).json({ error: 'Stored file is unavailable.', code: 'FILE_UNAVAILABLE' });
      return;
    }
    const partial = result.partial ?? Boolean(range);
    const { fileReadStart } = response.locals;
    if (fileReadStart !== undefined)
      response.setHeader(
        'Server-Timing',
        `access;dur=${(lookupStarted - fileReadStart).toFixed(1)}, file;dur=${(streamStarted - lookupStarted).toFixed(1)}, storage;dur=${(performance.now() - streamStarted).toFixed(1)}`,
      );
    response.status(partial ? 206 : 200);
    response.setHeader('Accept-Ranges', 'bytes');
    if (result.etag) response.setHeader('ETag', result.etag);
    const responsePolicy = getFileResponsePolicy(file.name, file.mimeType || result.mimeType, request.query.download === '1');
    if (request.query.media === '1' && request.query.download !== '1') {
      responsePolicy.attachment = false;
      responsePolicy.contentType = safeMedia(file).mime;
    }
    response.setHeader('Content-Type', responsePolicy.contentType);
    response.setHeader('Content-Disposition', contentDisposition(file.name, responsePolicy.attachment));
    response.setHeader('Content-Security-Policy', "sandbox; default-src 'none'");
    response.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    response.setHeader('Content-Length', String(result.end - result.start + 1));
    if (partial) response.setHeader('Content-Range', `bytes ${result.start}-${result.end}/${result.size}`);
    await pipeline(result.stream, response);
  } catch (error) {
    next(error);
  }
}
fileRouter.get('/:id/content', streamFileContent);

fileRouter.delete('/:id', requireRole('admin', 'editor'), async (request, response, next) => {
  try {
    const revision = expectedRevision(request.body?.revision);
    let removed;
    const data = await mutateWorkspaceCatalogCommand(
      (database, actor = request.user) => {
        removed = database.files?.find(item => item.id === request.params.id);
        if (!removed) throw Object.assign(new Error('File not found.'), { statusCode: 404, code: 'FILE_NOT_FOUND' });
        assertFileTarget(database, actor, removed.project, removed.task);
        if (actor.role !== 'admin' && removed.ownerId && removed.ownerId !== actor.id) {
          throw Object.assign(new Error('Only the owner or an administrator can delete this file.'), { statusCode: 403, code: 'FILE_FORBIDDEN' });
        }
        database.files = database.files.filter(item => item.id !== removed.id);
        retainDetachedFile(database, removed);
        if (removed.task) {
          const task = database.tasks?.find(item => item.id === removed.task);
          detachTaskFile(task, removed);
        }
        return database;
      },
      revision,
      { role: request.user.role, user: request.user, demand: request.get('x-smena-file-catalog') === 'demand', ids: [request.params.id] },
    );
    response.json({ file: removed, data, cleanupPending: false, contentRetainedForBackups: Boolean(removed.storageName) });
  } catch (error) {
    next(error);
  }
});
