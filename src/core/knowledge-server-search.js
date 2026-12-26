import { S } from './store.js';
import { searchKnowledgePage, getSessionGeneration, knowledgeCatalogMode } from './api.js';
import { workspaceDocumentSyncIsClean } from './workspace-sync.js';
import { render } from '../shell/render.js';
import { parseKnowledgeQuery } from '../shared/knowledge-query.js';
const states = new Map();
export function clearKnowledgeSearch(mode = 'knowledge') {
  for (const key of [...states.keys()].filter(key => key === mode || key.startsWith(mode + ':'))) {
    clearTimeout(states.get(key)?.timer);
    states.get(key)?.controller.abort();
    states.delete(key);
  }
}
export function knowledgeServerPage(options, retry = false) {
  const mode = options.channel || options.mode || 'knowledge';
  const syntaxError = options.mode !== 'workspace' && parseKnowledgeQuery(options.query).error;
  if (syntaxError) {
    clearKnowledgeSearch(mode);
    return { syntaxError, error: true, ids: [], total: 0, start: 0, hasMore: false };
  }
  if (!options.query?.trim()) {
    clearKnowledgeSearch(mode);
    return null;
  }
  if (S.ui.knowledgeDirty || S.ui.offline || !workspaceDocumentSyncIsClean('knowledge', S.data)) {
    clearKnowledgeSearch(mode);
    return knowledgeCatalogMode() ? { localOnly: true } : null;
  }
  const generation = getSessionGeneration(),
    owner = S.ui.currentUser?.id,
    revision = S.ui.documentRevisions.knowledge;
  const favorites = S.prefs.favorites || '[]';
  const key = JSON.stringify([generation, owner, S.ui.activeWorkspace, revision, favorites, options]);
  if (!retry && states.get(mode)?.key === key) return states.get(mode).result;
  clearKnowledgeSearch(mode);
  const state = {
    key,
    controller: new AbortController(),
    result: { retrying: retry, pending: true, ids: [], total: null, start: options.offset || 0, hasMore: false },
  };
  states.set(mode, state);
  state.timer = setTimeout(async () => {
    const current = () =>
      states.get(mode) === state &&
      generation === getSessionGeneration() &&
      owner === S.ui.currentUser?.id &&
      revision === S.ui.documentRevisions.knowledge &&
      workspaceDocumentSyncIsClean('knowledge', S.data);
    try {
      // The catalogue re-applies personal ordering and favorites to the complete
      // match set. A concurrent preference write cannot invalidate body hits.
      const result = await searchKnowledgePage({
        ...options,
        folder: options.folder === 'favorites' ? 'all' : options.folder,
        signal: state.controller.signal,
      });
      if (!current()) return;
      if (Number(result.revision) !== Number(revision)) {
        const { refreshWorkspaceFromServer } = await import('./bootstrap.js');
        if (!current()) return;
        const refreshed = await refreshWorkspaceFromServer();
        if (refreshed.status === 'updated' && states.get(mode) === state && generation === getSessionGeneration()) {
          render();
          if (!current()) return;
        }
        state.result = { ...state.result, retrying: false, pending: false, error: true, reason: 'stale' };
      } else state.result = result;
    } catch (error) {
      if (current()) state.result = { ...state.result, retrying: false, pending: false, error: true, reason: error.code || 'request' };
    }
    if (current()) render();
  }, 250);
  return state.result;
}
window.addEventListener('smena:upload-scope-change', () => {
  for (const mode of [...states.keys()]) clearKnowledgeSearch(mode);
});
window.addEventListener('smena:session-account-changed', () => {
  for (const mode of [...states.keys()]) clearKnowledgeSearch(mode);
});
