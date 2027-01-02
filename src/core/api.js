export const bookmarkPageRequest = (suffix, options = {}) => request('/api/bookmark-pages' + suffix, options, true);
export const searchResearch = ({ query, offset, limit }, signal) =>
  request('/api/research/search?' + new URLSearchParams({ q: query, offset: String(offset), limit: String(limit) }), { signal }, true);
export const researchRequest = (project, suffix = '', payload, { signal } = {}) =>
  request(
    '/api/research/projects/' + encodeURIComponent(project) + suffix,
    payload === undefined ? { signal } : { signal, method: 'POST', body: JSON.stringify(payload) },
    true,
  );
export const downloadResearchZip = (project, id, lang, revision) =>
  request(
    `/api/research/projects/${encodeURIComponent(project)}/records/${encodeURIComponent(id)}/export?${new URLSearchParams({ format: 'zip', lang, revision: String(revision) })}`,
    { responseFormat: 'blob', signal: AbortSignal.timeout(120000) },
    true,
  );
import { hydrateWhiteboards, whiteboardCatalogWrite, wantWhiteboard } from './whiteboard-catalog-transport.js';
import { WORKSPACE_TRANSPORT_MAX_BYTES, workspaceTransportBytes } from '../shared/workspace-size.js';
import { workspaceCoreData } from '../shared/workspace-documents.js';
import { parseAppLocation } from '../shared/app-location.js';
import { clearKnowledgeBodies, cacheKnowledgeBody } from '../shared/knowledge-demand.js';
let knowledgeDemandEnabled = false;
export const knowledgeCatalogMode = () => knowledgeDemandEnabled;
export const knowledgeImportRequest = (suffix = '', payload) =>
  request('/api/knowledge/imports' + suffix, payload === undefined ? {} : { method: 'POST', body: JSON.stringify(payload) }, true);
export const getKnowledgeMigration = () => request('/api/knowledge/migration', {}, true);
export const knowledgeInspectionRequest = (operation = 'read', id) =>
  request('/api/storage/inspection', operation === 'read' ? {} : { method: 'POST', body: JSON.stringify({ operation, id }) }, true);
export const getKnowledgeSearchStatus = (verify = false) => request('/api/knowledge/search/status' + (verify ? '?verify=1' : ''), {}, true);
export const rebuildKnowledgeSearchIndex = () => request('/api/knowledge/search/rebuild', { method: 'POST', body: '{}' }, true);
export const startKnowledgeMigration = reviewKey => request('/api/knowledge/migration', { method: 'POST', body: JSON.stringify({ reviewKey }) }, true);
export const stepKnowledgeMigration = (id, pause = false) =>
  request(`/api/knowledge/migration/${encodeURIComponent(id)}`, { method: 'POST', body: JSON.stringify({ pause }) }, true);
export const trashKnowledgeNotes = (ids, revision) => request('/api/knowledge/trash', { method: 'POST', body: JSON.stringify({ ids, revision }) }, true);
export const restoreKnowledgeTrash = (id, revision) =>
  request(`/api/knowledge/trash/${encodeURIComponent(id)}/restore`, { method: 'POST', body: JSON.stringify({ revision }) }, true);
export const knowledgeReviewRequest = (id, payload) =>
  request(`/api/knowledge/notes/${encodeURIComponent(id)}/review`, payload === undefined ? {} : { method: 'POST', body: JSON.stringify(payload) }, true);
export const knowledgeIntakeRequest = (id, payload) =>
  request(`/api/knowledge/notes/${encodeURIComponent(id)}/intake`, payload === undefined ? {} : { method: 'POST', body: JSON.stringify(payload) }, true);
export const getKnowledgeIntakeQueue = options => request(`/api/knowledge/intake?${new URLSearchParams(options)}`, {}, true);
export const projectWorkflowRequest = (id, payload) =>
  request(`/api/projects/${encodeURIComponent(id)}/workflow`, payload === undefined ? {} : { method: 'POST', body: JSON.stringify(payload) }, true);
export const projectAutomationsRequest = (id, payload, suffix = '') =>
  request(`/api/projects/${encodeURIComponent(id)}/automations${suffix}`, payload === undefined ? {} : { method: 'POST', body: JSON.stringify(payload) }, true);

export const SESSION_STORAGE_KEY = 'smena.session.v1';
let memorySessionToken = '';
let sessionGeneration = 0;
let sessionAccount = '';
let sessionBlocked = false;
let revisionCache = null;
let activeWorkspace = '';
export const getActiveWorkspace = () => activeWorkspace || 'default';
export const integrationRequest = (suffix = '', options = {}) => request('/api/integrations' + suffix, options, true);
export const publicLinksRequest = (suffix = '', options = {}) => request('/api/public-links' + suffix, options, true);
export function setActiveWorkspace(value) {
  if (activeWorkspace === value) return;
  activeWorkspace = value;
  sessionGeneration += 1;
  revisionCache = null;
  clearKnowledgeBodies();
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('smena:upload-scope-change'));
}
export const workspaceDirectoryRequest = (options = {}) => request(options.path || '/api/workspaces', options, true);

export const getSessionGeneration = () => sessionGeneration;
function assertSessionGeneration(generation) {
  if (generation !== sessionGeneration) throw new ApiError('The signed-in account changed. Sign in again.', 0, 'SESSION_CHANGED', { staleSession: true });
}

export class ApiError extends Error {
  constructor(message, status = 0, code = 'API_ERROR', details = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    Object.assign(this, details);
  }
}

function readSessionToken() {
  try {
    return localStorage.getItem(SESSION_STORAGE_KEY) || memorySessionToken;
  } catch {
    return memorySessionToken;
  }
}

export function getSessionToken() {
  return readSessionToken();
}

export function setSessionToken(token) {
  clearKnowledgeBodies();
  sessionGeneration += 1;
  activeWorkspace = '';
  sessionAccount = '';
  sessionBlocked = false;
  revisionCache = null;
  memorySessionToken = token || '';
  if (typeof window !== 'undefined' && window.top === window) window.SmenaSession?.postMessage?.('flush');
  if (!token) void import('./upload-journal.js').then(module => module.clearUploadJournal()).catch(() => {});
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('smena:upload-scope-change', { detail: { signedOut: !token } }));
  try {
    if (token) localStorage.setItem(SESSION_STORAGE_KEY, token === 'cookie' ? 'cookie' : token);
    else localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    /* The in-memory token keeps the active tab working. */
  }
}

export function clearSession() {
  setSessionToken('');
}

function accountChanged() {
  if (!sessionBlocked) {
    sessionBlocked = true;
    sessionGeneration += 1;
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('smena:session-account-changed'));
  }
  return new ApiError('The account changed in another tab. Reload this page to continue.', 409, 'SESSION_ACCOUNT_CHANGED', { staleSession: true });
}

function addAccountHeader(headers) {
  if (knowledgeDemandEnabled) headers.set('X-Smena-Knowledge', 'demand');
  if (sessionBlocked) throw accountChanged();
  if (sessionAccount) headers.set('X-Smena-Account', encodeURIComponent(sessionAccount));
  if (activeWorkspace) headers.set('X-Smena-Workspace', activeWorkspace);
  return headers;
}

const moveProofs = new Map();
function acceptPublic(count) {
  return window.confirm(
    document.documentElement.lang.startsWith('ru')
      ? 'Любой, у кого есть ссылка на эту или родительскую папку, сможет открыть материалы (' +
          count +
          '), включая содержимое вложенных папок. Продолжить? Для выбора другой папки нажмите «Отмена».'
      : 'Anyone with a link to this folder or a parent folder can open these items (' +
          count +
          '), including subfolder contents. Continue? Cancel to choose a different folder.',
  );
}
async function folderPrompt(count, operation) {
  if (typeof HTMLDialogElement === 'undefined') return acceptPublic(count);
  const ru = document.documentElement.lang.startsWith('ru');
  const dialog = document.createElement('dialog');
  dialog.className = 'destination-consent';
  dialog.setAttribute('aria-labelledby', 'destination-warning');
  const message = document.createElement('p');
  message.id = 'destination-warning';
  message.textContent = ru
    ? 'Любой, у кого есть ссылка на эту или родительскую папку, сможет открыть добавленные материалы, включая содержимое вложенных папок. Выбрано объектов — ' +
      count
    : 'Anyone with a link to this folder or a parent folder can open these items, including subfolder contents. Selected items — ' + count;
  const cancel = document.createElement('button');
  cancel.className = 'btn btn-secondary';
  cancel.autofocus = true;
  cancel.textContent = ru ? 'Выбрать другую папку' : 'Choose another folder';
  const ok = document.createElement('button');
  ok.className = 'btn btn-primary';
  ok.textContent =
    operation === 'upload'
      ? ru
        ? 'Загрузить и открыть доступ'
        : 'Upload and share'
      : operation === 'import'
        ? ru
          ? 'Импортировать и открыть доступ'
          : 'Import and share'
        : ru
          ? 'Перенести и открыть доступ'
          : 'Move and share';
  dialog.append(message, cancel, ok);
  document.body.append(dialog);
  return new Promise(resolve => {
    const dismiss = () => dialog.close('cancel');
    cancel.onclick = dismiss;
    ok.onclick = () => dialog.close('share');
    dialog.onkeydown = event => event.stopPropagation();
    window.addEventListener('smena:upload-scope-change', dismiss);
    dialog.onclose = () => {
      window.removeEventListener('smena:upload-scope-change', dismiss);
      dialog.remove();
      resolve(dialog.returnValue === 'share');
    };
    dialog.showModal();
  });
}
export async function confirmDestination(targetId, projectId, count, current, operation = 'move') {
  if (!targetId) return { proof: null };
  const query = new URLSearchParams({ kind: projectId ? 'file-folder' : 'note-folder', targetId });
  if (projectId) query.set('projectId', projectId);
  let result;
  try {
    result = await publicLinksRequest('/destination?' + query);
  } catch {
    if (current())
      window.alert(
        document.documentElement.lang.startsWith('ru')
          ? 'Не удалось проверить доступ к папке. Повторите попытку.'
          : 'Could not check folder access. Please retry.',
      );
    return null;
  }
  if (!current() || (result.proof && (!(await folderPrompt(count, operation)) || !current()))) return null;
  if (result.proof && operation !== 'upload') moveProofs.set(targetId, { ...result, generation: sessionGeneration, expires: Date.now() + 60000 });
  return result;
}
async function request(path, options = {}, authenticated = false) {
  const generation = sessionGeneration;
  const { returnMeta = false, allowCookieOnly = false, catalogHydration = true, responseFormat = 'json', ...fetchOptions } = options;
  const headers = new Headers(fetchOptions.headers || {});
  headers.set('Accept', responseFormat === 'blob' ? 'application/zip' : 'application/json');
  if (fetchOptions.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  if (authenticated) {
    headers.set('X-Smena-File-Catalog', 'demand');
    headers.set('X-Smena-Whiteboards', 'demand');
    const token = getSessionToken();
    if (!token && !allowCookieOnly) throw new ApiError('Authentication required.', 401, 'AUTH_REQUIRED');
    if (token && token !== 'cookie') headers.set('Authorization', `Bearer ${token}`);
    addAccountHeader(headers);
    if (typeof fetchOptions.body === 'string' && !headers.has('X-Smena-Destination') && moveProofs.size) {
      const proofs = [];
      for (const [id, item] of moveProofs) {
        if (item.generation !== generation || Date.now() > item.expires) moveProofs.delete(id);
        else if (fetchOptions.body.includes(JSON.stringify(id))) {
          proofs.push(item.proof);
          moveProofs.delete(id);
        }
      }
      if (proofs.length) headers.set('X-Smena-Destination', proofs.join(','));
    }
  }

  let response;
  try {
    response = await fetch(path, { ...fetchOptions, credentials: 'include', headers });
  } catch (error) {
    throw new ApiError('The server is unavailable.', 0, 'NETWORK_ERROR', { cause: error });
  }

  const notModified = response.status === 304;
  const body = notModified
    ? {}
    : response.ok && responseFormat === 'blob'
      ? await response.blob()
      : response.ok && responseFormat === 'text'
        ? await response.text()
        : await response.json().catch(() => ({}));
  fetchOptions.signal?.throwIfAborted();
  if (authenticated && generation !== sessionGeneration)
    throw new ApiError('The signed-in account changed. Sign in again.', 0, 'SESSION_CHANGED', { staleSession: true });
  if (!response.ok && !notModified) {
    if (authenticated && response.status === 428 && body.code === 'PUBLIC_DESTINATION' && body.exposure?.length && !options.destinationRetried) {
      if (acceptPublic(body.exposure.reduce((n, r) => n + r.count, 0))) {
        headers.set('X-Smena-Destination', [headers.get('X-Smena-Destination'), ...body.exposure.map(r => r.proof)].filter(Boolean).join(','));
        return request(path, { ...options, headers, destinationRetried: true }, authenticated);
      }
      body.error = document.documentElement.lang.startsWith('ru')
        ? 'Доступ не подтверждён. Выберите другую папку.'
        : 'Access not confirmed. Choose another folder.';
    }
    if (authenticated && body.code === 'SESSION_ACCOUNT_CHANGED') throw accountChanged();
    const message =
      typeof body.error === 'string'
        ? body.error
        : response.status >= 500
          ? 'The server is unavailable.'
          : typeof body.error?.message === 'string'
            ? body.error.message
            : `Request failed (${response.status}).`;
    const code = typeof body.code === 'string' ? body.code : typeof body.error?.code === 'string' ? body.error.code : 'API_ERROR';
    const error = new ApiError(message, response.status, code, body);
    if (response.status === 401 && authenticated && generation === sessionGeneration) clearSession();
    throw error;
  }
  if (catalogHydration && (body.fileCatalog || body.whiteboardCatalog)) {
    const { requestFileIdentities } = await import('./file-catalog-transport.js');
    assertSessionGeneration(generation);
    if (typeof location !== 'undefined') {
      const target = parseAppLocation(location.pathname);
      if (target.kind === 'whiteboard' && target.key) wantWhiteboard(target.key, generation);
      if (target.kind === 'file' && target.key) requestFileIdentities([target.key], generation);
    }
    body.data = await readCatalogSnapshot(body, generation, fetchOptions.signal);
    delete body.fileCatalog;
    delete body.whiteboardCatalog;
    if (generation !== sessionGeneration) throw new ApiError('The signed-in account changed. Sign in again.', 0, 'SESSION_CHANGED', { staleSession: true });
  }
  return returnMeta ? { body, headers: response.headers, notModified } : body;
}

export const getAuthConfig = async (options = {}) => {
  const result = await request('/api/auth/config', options);
  knowledgeDemandEnabled = result.knowledgeCatalogEnabled === true;
  return result;
};
export const searchWhiteboards = (query, limit, offset, signal) =>
  request(`/api/whiteboards/search?${new URLSearchParams({ q: query, limit: String(limit), offset: String(offset) })}`, { signal }, true);
export const searchWorkspaceFiles = (options, signal) => request('/api/files/catalog/search', { method: 'POST', body: JSON.stringify(options), signal }, true);
export const getWhiteboardVersions = id => request(`/api/whiteboards/${encodeURIComponent(id)}/versions`, {}, true);
export const getPersonalPreferences = (options = {}) => request('/api/preferences', options, true);
export const listFileExports = () => request('/api/files/exports', {}, true);
export const mediaBackupRequest = (path = '', body) =>
  request('/api/files/media-backups' + path, body ? { method: 'POST', body: JSON.stringify(body) } : {}, true);
export const preflightUpload = (input, signal) => request('/api/files/upload-preflight', { method: 'POST', body: JSON.stringify(input), signal }, true);
export const createFileExport = ids => request('/api/files/exports', { method: 'POST', body: JSON.stringify({ ids }) }, true);
export const advanceFileExport = id => request(`/api/files/exports/${encodeURIComponent(id)}/advance`, { method: 'POST' }, true);
export const cancelFileExport = id => request(`/api/files/exports/${encodeURIComponent(id)}`, { method: 'DELETE' }, true);
export const prepareFileArchive = (ids, revision, signal) =>
  request('/api/files/archive/preflight', { method: 'POST', body: JSON.stringify({ ids, revision }), signal }, true);
export const savePersonalPreferences = data =>
  request('/api/preferences', { method: 'PUT', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(data), catalogHydration: false }, true);
export const savePersonalSettings = data => request('/api/preferences', { method: 'PUT', body: JSON.stringify(data) }, true);
export const retryNotificationDelivery = () => request('/api/notifications/retry', { method: 'POST' }, true);
export const reviewNotificationDelivery = body => request('/api/notifications/review', { method: 'POST', body: JSON.stringify(body) }, true);
export const sendTestNotification = channel => request('/api/notifications/test', { method: 'POST', body: JSON.stringify({ channel }) }, true);
export const commitPortableImport = (payload, revision, conflictPolicy, includeDefinitions) =>
  request('/api/import/portable', { method: 'POST', body: JSON.stringify({ payload, revision, conflictPolicy, includeDefinitions }) }, true);

export async function loginWithAccessId(accessId) {
  await finishLogout();
  const result = await request('/api/auth/validate', {
    method: 'POST',
    body: JSON.stringify({ accessId }),
  });
  setSessionToken('cookie');
  sessionAccount = result.user?.id || '';
  return result.user;
}

export async function loginWithGoogle(credential) {
  await finishLogout();
  const result = await request('/api/auth/google', {
    method: 'POST',
    body: JSON.stringify({ credential }),
  });
  setSessionToken('cookie');
  sessionAccount = result.user?.id || '';
  return result.user;
}

export async function getSessionDirectory(options = {}) {
  const route = typeof location !== 'undefined' && parseAppLocation(location.pathname);
  const target = route?.kind === 'file' && route.key && route.slug ? '&fileWorkspace=' + encodeURIComponent(route.slug) : '';
  const result = await request('/api/workspaces?session=1' + target, options, true);
  sessionAccount = result.user.id;
  return result;
}

export async function getCurrentUser(options = {}) {
  const result = await request('/api/auth/me', options, true);
  sessionAccount = result.user?.id || '';
  return result.user;
}

export async function migrateLegacySessionCookie() {
  const token = getSessionToken();
  if (!token || token === 'cookie') return;
  await request('/api/auth/cookie', { method: 'POST' }, true);
  setSessionToken('cookie');
}

export async function getAuthSessions() {
  const result = await request('/api/auth/sessions', {}, true);
  return result.sessions || [];
}

export async function revokeAuthSession(sessionId) {
  return request(`/api/auth/sessions/${encodeURIComponent(sessionId)}`, { method: 'DELETE' }, true);
}

export async function revokeOtherAuthSessions() {
  return request('/api/auth/sessions/others', { method: 'DELETE' }, true);
}

const logoutKey = 'smena.logout.pending';
let localLogout = false,
  revoking;
export function logoutPending() {
  try {
    return !!localStorage.getItem(logoutKey) || localLogout;
  } catch {
    return localLogout;
  }
}
export function revokeCurrentAuthSession() {
  try {
    localStorage.setItem(logoutKey, '1');
  } catch {
    localLogout = true;
  }
  const token = getSessionToken();
  globalThis.SmenaSession?.postMessage?.('logout');
  clearSession();
  return finishLogout(token);
}
export function finishLogout(token) {
  if (!logoutPending()) return Promise.resolve();
  if (revoking) return revoking;
  const retry = async () => {
    if (!logoutPending()) return;
    const headers = token && token !== 'cookie' ? { Authorization: 'Bearer ' + token } : {};
    try {
      await request('/api/auth/session', { method: 'DELETE', headers, signal: AbortSignal.timeout(10000) });
    } catch (error) {
      if (error.status !== 401) throw error;
    }
    localLogout = false;
    try {
      localStorage.removeItem(logoutKey);
    } catch {
      /* memory only */
    }
    if (typeof window !== 'undefined') {
      window.SmenaSession?.postMessage?.('flush');
      document.querySelector('[data-pending-logout]')?.remove();
    }
  };
  revoking = (globalThis.navigator?.locks ? navigator.locks.request(logoutKey, retry) : retry()).finally(() => {
    revoking = null;
  });
  return revoking;
}
if (typeof window !== 'undefined') window.addEventListener('online', () => void finishLogout().catch(() => {}));

export async function getWorkspace(options = {}) {
  return (await request('/api/workspace', options, true)).data;
}

async function readCatalogSnapshot(result, generation = sessionGeneration, signal) {
  const { hydrateFileCatalog, requestFileIdentities } = await import('./file-catalog-transport.js');
  assertSessionGeneration(generation);
  if (result?.file?.id) requestFileIdentities([result.file.id], generation);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (generation !== sessionGeneration) throw new ApiError('The signed-in account changed. Sign in again.', 0, 'SESSION_CHANGED', { staleSession: true });
    try {
      signal?.throwIfAborted();
      const snapshot = result || (await request('/api/workspace', { catalogHydration: false, signal }, true));
      const send = (path, options = {}) => request(path, { ...options, signal: signal || options.signal }, true);
      const data = await hydrateWhiteboards(snapshot, send, generation);
      return await hydrateFileCatalog({ ...snapshot, data }, send, generation);
    } catch (error) {
      if (error.code !== 'REVISION_CONFLICT' || attempt === 2) throw error;
      result = null;
    }
  }
}

const pendingCatalogQueries = new Set();
export async function queryFileCatalog(options) {
  const query = request('/api/files/catalog/query', { method: 'POST', body: JSON.stringify(options) }, true);
  pendingCatalogQueries.add(query);
  try {
    return await query;
  } finally {
    pendingCatalogQueries.delete(query);
  }
}
export const queryFileFolderCounts = options => request('/api/files/catalog/counts', { method: 'POST', body: JSON.stringify(options) }, true);
export const queryWorkspaceGraph = options => request('/api/graph/query', { method: 'POST', body: JSON.stringify(options) }, true);
export async function loadWhiteboardDocument(id) {
  wantWhiteboard(id, sessionGeneration);
  return getWorkspace();
}
export async function loadFileIdentities(ids, replace = false) {
  const generation = sessionGeneration;
  const { requestFileIdentities } = await import('./file-catalog-transport.js');
  assertSessionGeneration(generation);
  requestFileIdentities(ids, generation, replace);
  return getWorkspace();
}
export async function loadCompleteFileCatalog() {
  const generation = sessionGeneration;
  const current = await getWorkspace();
  const files = [];
  let offset = 0;
  do {
    assertSessionGeneration(generation);
    const page = await request(`/api/files/catalog?revision=${current.revision}&offset=${offset}`, {}, true);
    files.push(...page.files);
    offset = page.nextOffset;
  } while (offset !== null);
  assertSessionGeneration(generation);
  return loadFileIdentities(files.map(file => file.id));
}

export async function getWorkspaceRevision() {
  // Give the visible page priority over a background revision probe. A stuck
  // search or continuous typing must never starve external changes or revocations.
  if (pendingCatalogQueries.size) {
    const generation = sessionGeneration;
    let timer;
    try {
      await Promise.race([Promise.allSettled(pendingCatalogQueries), new Promise(resolve => (timer = setTimeout(resolve, 2_000)))]);
    } finally {
      clearTimeout(timer);
    }
    assertSessionGeneration(generation);
  }
  const result = await request(
    '/api/workspace/revision',
    { ...(revisionCache?.etag ? { headers: { 'If-None-Match': revisionCache.etag } } : {}), returnMeta: true },
    true,
  );
  if (result.notModified && revisionCache?.value) return revisionCache.value;
  const value = result.body;
  revisionCache = { etag: result.headers.get('etag') || '', value };
  return value;
}

export async function getWorkspaceDocument(name, options = {}) {
  if (name === 'knowledge' && knowledgeDemandEnabled) {
    const session = sessionGeneration;
    const { readKnowledgePages } = await import('./knowledge-catalog-transport.js');
    assertSessionGeneration(session);
    return readKnowledgePages(
      (path, requestOptions, auth) => request(path, { ...requestOptions, signal: options.signal || requestOptions?.signal }, auth),
      session,
      assertSessionGeneration,
    );
  }
  const result = await request(
    name === 'knowledge' && knowledgeDemandEnabled ? '/api/knowledge/catalog' : `/api/workspace-documents/${encodeURIComponent(name)}`,
    options,
    true,
  );
  return result.data;
}
export const getKnowledgeNote = id => request(`/api/knowledge/notes/${encodeURIComponent(id)}`, {}, true);
export async function searchKnowledgePage({
  query = '',
  folder = 'all',
  tag = '',
  sort = 'updated',
  offset = 0,
  mode = 'knowledge',
  recent = [],
  signal,
} = {}) {
  return request(
    `/api/knowledge/search?${new URLSearchParams({ q: query, folder, tag, sort, mode, recent: JSON.stringify(recent), offset: String(offset) })}`,
    { signal },
    true,
  );
}
export const getKnowledgeNoteVersion = (id, version) => request(`/api/knowledge/${encodeURIComponent(id)}/versions/${encodeURIComponent(version)}`, {}, true);

export async function putWorkspaceDocument(name, data, revision) {
  if (name === 'knowledge' && knowledgeDemandEnabled) {
    const session = sessionGeneration;
    const { writeKnowledgeDelta } = await import('./knowledge-catalog-transport.js');
    assertSessionGeneration(session);
    const saved = await writeKnowledgeDelta(data, revision, request, session, assertSessionGeneration);
    const sent = new Map(data.knowledgeNotes.map(note => [note.id, note]));
    for (const note of saved.knowledgeNotes) {
      const source = sent.get(note.id);
      if (typeof source?.formatted_markdown === 'string' && !source.restoreFromVersion) cacheKnowledgeBody(note.bodyToken, source.formatted_markdown);
    }
    return saved;
  }
  const actualBytes = workspaceTransportBytes(data, revision);
  if (actualBytes > WORKSPACE_TRANSPORT_MAX_BYTES) {
    throw new ApiError(`The ${name} document exceeds the 4 MB synchronization limit.`, 413, 'WORKSPACE_TOO_LARGE', {
      maxBytes: WORKSPACE_TRANSPORT_MAX_BYTES,
      actualBytes,
    });
  }
  const result = await request(
    name === 'knowledge' && knowledgeDemandEnabled ? '/api/knowledge/catalog' : `/api/workspace-documents/${encodeURIComponent(name)}`,
    { method: 'PUT', body: JSON.stringify({ data, revision }) },
    true,
  );
  if (name === 'knowledge' && knowledgeDemandEnabled) {
    const sent = new Map(data.knowledgeNotes.map(note => [note.id, note]));
    for (const note of result.data.knowledgeNotes) {
      const source = sent.get(note.id);
      if (typeof source?.formatted_markdown === 'string' && !source.restoreFromVersion) cacheKnowledgeBody(note.bodyToken, source.formatted_markdown);
    }
  }
  return result.data;
}

export async function getStorageStatus() {
  return request('/api/storage/status', {}, true);
}

export async function getPushConfig() {
  return request('/api/push/config', {}, true);
}

export async function getNotificationDeliveryStatus() {
  return request('/api/notifications/delivery-status', {}, true);
}

export async function savePushSubscription(subscription, locale) {
  return request(
    '/api/push/subscriptions',
    {
      method: 'POST',
      body: JSON.stringify({ subscription, locale }),
    },
    true,
  );
}

export async function deletePushSubscription(endpoint) {
  return request(
    '/api/push/subscriptions',
    {
      method: 'DELETE',
      body: JSON.stringify({ endpoint }),
    },
    true,
  );
}

export async function clearReadNotifications(revision) {
  return request(
    '/api/notifications/read',
    {
      method: 'DELETE',
      body: JSON.stringify({ revision }),
    },
    true,
  );
}

export async function putWorkspace(data, revision) {
  const generation = sessionGeneration;
  const { catalogWrite } = await import('./file-catalog-transport.js');
  assertSessionGeneration(generation);
  const coreData = workspaceCoreData(data);
  const payload = catalogWrite(whiteboardCatalogWrite(coreData, generation), revision, generation);
  const actualBytes = new TextEncoder().encode(JSON.stringify({ ...payload, revision })).byteLength;
  if (actualBytes > WORKSPACE_TRANSPORT_MAX_BYTES) {
    throw new ApiError('Workspace data exceeds the 4 MB synchronization limit.', 413, 'WORKSPACE_TOO_LARGE', {
      maxBytes: WORKSPACE_TRANSPORT_MAX_BYTES,
      actualBytes,
    });
  }
  const result = await request(
    '/api/workspace',
    {
      method: 'PUT',
      body: JSON.stringify({ ...payload, revision }),
    },
    true,
  );
  return result.data;
}

export async function deleteAllWorkspaces(revision) {
  const result = await request(
    '/api/workspace',
    {
      method: 'DELETE',
      body: JSON.stringify({ revision }),
    },
    true,
  );
  return result.data;
}

export async function getFileUploadPolicy(options = {}) {
  return request('/api/files/policy', options, true);
}

function uploadWorkspaceFileThroughApi(file, metadata, onProgress) {
  const generation = sessionGeneration;
  return new Promise((resolve, reject) => {
    if (metadata.signal?.aborted) return reject(new ApiError('Upload cancelled.', 0, 'UPLOAD_CANCELLED'));
    const token = getSessionToken();
    if (!token) {
      reject(new ApiError('Authentication required.', 401, 'AUTH_REQUIRED'));
      return;
    }
    if (sessionBlocked) return reject(accountChanged());
    const form = new FormData();
    form.append('file', file);
    form.append('name', file.name);
    form.append('revision', String(metadata.revision));
    form.append('project', metadata.project || '');
    if (metadata.folderId) form.append('folderId', metadata.folderId);
    if (metadata.task) form.append('task', metadata.task);
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/files/upload');
    if (metadata.destinationProof) xhr.setRequestHeader('X-Smena-Destination', metadata.destinationProof);
    if (activeWorkspace) xhr.setRequestHeader('X-Smena-Workspace', activeWorkspace);
    xhr.setRequestHeader('X-Smena-File-Catalog', 'demand');
    xhr.setRequestHeader('X-Smena-Whiteboards', 'demand');
    xhr.withCredentials = true;
    if (token !== 'cookie') xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    if (sessionAccount) xhr.setRequestHeader('X-Smena-Account', encodeURIComponent(sessionAccount));
    xhr.responseType = 'json';
    xhr.timeout = 120000;
    const abort = () => xhr.abort();
    metadata.signal?.addEventListener('abort', abort, { once: true });
    xhr.onloadend = () => metadata.signal?.removeEventListener('abort', abort);
    xhr.ontimeout = () => reject(new ApiError('Upload timed out. Try again.', 0, 'UPLOAD_TIMEOUT'));
    xhr.upload.onprogress = event => {
      if (event.lengthComputable) onProgress?.(Math.round((event.loaded / event.total) * 100));
    };
    xhr.onerror = () => reject(new ApiError('The server is unavailable.', 0, 'NETWORK_ERROR'));
    xhr.onabort = () => reject(new ApiError('Upload cancelled.', 0, 'UPLOAD_CANCELLED'));
    xhr.onload = async () => {
      if (generation !== sessionGeneration)
        return reject(new ApiError('The signed-in account changed. Sign in again.', 0, 'SESSION_CHANGED', { staleSession: true }));
      const body = xhr.response || {};
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          if (body.fileCatalog) {
            body.data = await readCatalogSnapshot(body, generation);
            delete body.fileCatalog;
            delete body.whiteboardCatalog;
          }
          if (generation !== sessionGeneration)
            throw new ApiError('The signed-in account changed. Sign in again.', 0, 'SESSION_CHANGED', { staleSession: true });
          resolve(body);
        } catch (error) {
          reject(error);
        }
      } else {
        if (body.code === 'SESSION_ACCOUNT_CHANGED') return reject(accountChanged());
        if (xhr.status === 401) clearSession();
        reject(new ApiError(body.error || `Upload failed (${xhr.status}).`, xhr.status, body.code || 'UPLOAD_FAILED', body));
      }
    };
    xhr.send(form);
  });
}

async function uploadWorkspaceFileDirect(file, metadata, onProgress) {
  const generation = sessionGeneration;
  // Queue entry loads the transfer code before starting jobs. A reconnection
  // must not depend on a lazy script fetch interrupted by the network outage.
  const uploadDirectFile = metadata.directTransfer || (await import('./direct-upload-session.js')).uploadDirectFile;
  assertSessionGeneration(generation);
  return uploadDirectFile(file, metadata, onProgress, {
    request: (path, opts, ...args) =>
      request(path, metadata.destinationProof ? { ...opts, headers: { ...opts?.headers, 'X-Smena-Destination': metadata.destinationProof } } : opts, ...args),
    assertScope: () => assertSessionGeneration(generation),
  });
}
export function uploadWorkspaceFile(file, metadata, onProgress) {
  return metadata.direct && file.size > 0 ? uploadWorkspaceFileDirect(file, metadata, onProgress) : uploadWorkspaceFileThroughApi(file, metadata, onProgress);
}

export function mediaContentUrl(id, account) {
  return getSessionToken() === 'cookie'
    ? `/api/files/${encodeURIComponent(id)}/content?media=1&account=${encodeURIComponent(account)}&workspace=${encodeURIComponent(getActiveWorkspace())}`
    : null;
}
export async function downloadWorkspaceFile(id, download = false, options = {}) {
  const generation = sessionGeneration;
  const token = getSessionToken();
  if (!token) throw new ApiError('Authentication required.', 401, 'AUTH_REQUIRED');
  let response;
  try {
    response = await fetch(`/api/files/${encodeURIComponent(id)}/content${download ? '?download=1' : ''}`, {
      headers: addAccountHeader(new Headers(token === 'cookie' ? {} : { Authorization: `Bearer ${token}` })),
      credentials: 'include',
      signal: options.signal,
    });
  } catch (error) {
    if (error.staleSession) throw error;
    throw new ApiError('The server is unavailable.', 0, 'NETWORK_ERROR', { cause: error });
  }
  if (generation !== sessionGeneration) {
    await response.body?.cancel().catch(() => {});
    throw new ApiError('The signed-in account changed. Sign in again.', 0, 'SESSION_CHANGED', { staleSession: true });
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    if (generation !== sessionGeneration) throw new ApiError('The signed-in account changed. Sign in again.', 0, 'SESSION_CHANGED', { staleSession: true });
    if (body.code === 'SESSION_ACCOUNT_CHANGED') throw accountChanged();
    throw new ApiError(body.error || 'Unable to open the file.', response.status, body.code || 'FILE_ERROR', body);
  }
  let blob;
  const bounded = Number.isFinite(options.maxBytes) && options.maxBytes >= 0;
  if (bounded && Number(response.headers.get('content-length')) > options.maxBytes) {
    await response.body?.cancel().catch(() => {});
    throw new ApiError('This file is too large to preview. Download it instead.', 413, 'PREVIEW_TOO_LARGE');
  }
  if (bounded && response.body?.getReader) {
    const reader = response.body.getReader();
    const chunks = [];
    let total = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > options.maxBytes) {
          await reader.cancel();
          throw new ApiError('This file is too large to preview. Download it instead.', 413, 'PREVIEW_TOO_LARGE');
        }
        chunks.push(value);
        options.onProgress?.(total);
      }
    } finally {
      reader.releaseLock();
    }
    blob = new Blob(chunks, { type: response.headers.get('content-type') || 'application/octet-stream' });
  } else blob = await response.blob();
  if (bounded && blob.size > options.maxBytes) throw new ApiError('This file is too large to preview. Download it instead.', 413, 'PREVIEW_TOO_LARGE');
  if (generation !== sessionGeneration) throw new ApiError('The signed-in account changed. Sign in again.', 0, 'SESSION_CHANGED', { staleSession: true });
  return { blob, disposition: response.headers.get('content-disposition') || '' };
}

export async function deleteWorkspaceFile(id, revision) {
  return request(
    `/api/files/${encodeURIComponent(id)}`,
    {
      method: 'DELETE',
      body: JSON.stringify({ revision }),
    },
    true,
  );
}

export async function getWorkspaceBackups() {
  const result = await request('/api/backups', {}, true);
  return result.backups || [];
}

export async function createWorkspaceBackup(label = '') {
  const result = await request('/api/backups', { method: 'POST', body: JSON.stringify({ label }) }, true);
  return result.backup;
}

export async function restoreWorkspaceBackup(id, revision) {
  const result = await request(`/api/backups/${encodeURIComponent(id)}/restore`, { method: 'POST', body: JSON.stringify({ revision }) }, true);
  return result.data;
}

export async function purgeWorkspaceTrash(id, revision) {
  const result = await request(`/api/trash/${encodeURIComponent(id)}`, { method: 'DELETE', body: JSON.stringify({ revision }) }, true);
  return result;
}
