import { catalogFilterFooter, collectionToolbar } from '../ui/collection-layout.js';
import { knowledgeBodyState, ensureKnowledgeBody } from '../core/knowledge-bodies.js';
import { compactKnowledgePath } from '../ui/knowledge-location.js';
import '../actions/material-actions.js';
import { isFavorite } from '../core/favorites.js';
import { folderNavigation } from '../ui/folder-navigation.js';
import { folderQuickLinks, installFolderShortcuts } from '../ui/knowledge-folder-shortcuts.js';
import { knowledgeQueryContext } from '../ui/knowledge-query-context.js';
import { knowledgeCreateMenu, knowledgeSavedSearchShortcuts } from '../ui/knowledge-create-menu.js';
import { knowledgeViewOptions } from '../ui/knowledge-view-options.js';
import { knowledgeCollectionTable, currentKnowledgeTableSort } from '../ui/knowledge-collection-table.js';
import { noteCardMeta } from '../ui/knowledge-card-meta.js';
import '../features/knowledge.js';
import '../ui/knowledge-tags.js';
import { smartCollections } from '../ui/knowledge-queries.js';
import '../ui/knowledge-templates.js';
import { actionLabel } from '../ui/action-label.js';
import { filterCriteria, filterSummaryLabel } from '../ui/filter-criteria.js';
import { ago, esc, fmtTimestamp } from '../core/utils.js';
import { ic } from '../core/icons.js';
import { D, S, visibleProjects } from '../core/store.js';
import { A } from '../actions/actions.js';
import { render } from '../shell/render.js';
import { empty } from '../ui/helpers.js';
import { knowledgeView } from '../shared/knowledge-view.js';
import { folderTrail, folderDescendants } from '../shared/knowledge-tools.js';
import { knowledgePreferences } from '../core/knowledge-preferences.js';
import { noteCardPreview, knowledgeSearchContext } from '../shared/knowledge-search.js';
import { highlightKnowledge } from '../ui/knowledge-highlight.js';
import { knowledgeBulkToolbar, knowledgeFolderBulk, knowledgeSelectionStart } from '../ui/knowledge-bulk.js';
import { materialLocation } from '../ui/material-location.js';
import { knowledgeServerPage } from '../core/knowledge-server-search.js';
import { t, isRussian, uiCount, locale } from '../core/i18n.js';
import { noteTypes } from '../shared/knowledge-types.js';
let retrySearch = false;
A.retryKnowledgeSearch = () => {
  retrySearch = true;
  render();
  document.getElementById('knowledge-search')?.focus({ preventScroll: true });
};
import { KNOWLEDGE_FILE_ACCEPT } from '../shared/knowledge-import.js';
import { createKnowledgeFolderIndex, knowledgeFolderRows } from '../shared/knowledge-folder-index.js';
import { knowledgeFolderCards } from '../ui/knowledge-folder-cards.js';
import { knowledgeDisclosure } from '../ui/knowledge-disclosure.js';
import { tokenizeKnowledgeQuery, knowledgeQueryErrorMessage } from '../shared/knowledge-query.js';
import { DEFAULT_KNOWLEDGE_PANE_WIDTH, knowledgeFolderOverlay } from '../shared/knowledge-layout.js';
import { disclosureAttributes } from '../ui/disclosure.js';

const noteTime = value => {
  const parsed = typeof value === 'number' ? value : Date.parse(value || '');
  return Number.isFinite(parsed) ? parsed : Date.now();
};

const knowledgeData = () => ({
  notes: Array.isArray(D().knowledgeNotes) ? D().knowledgeNotes : [],
  folders: Array.isArray(D().knowledgeFolders) ? D().knowledgeFolders : [],
});

function folderTree(index, activeId, readOnly, collapsed = {}, query = '') {
  const page = knowledgeFolderRows(index, { query, collapsed, offset: S.ui.knowledgeFolderNavOffset || 0, revealId: S.ui.knowledgeRevealFolder });
  S.ui.knowledgeFolderNavOffset = page.start;
  S.ui.knowledgeRevealFolder = null;
  const activePath = new Set(folderTrail(activeId, index.byId).map(f => f.id));
  const html = page.rows
    .map(({ folder, depth, hasChildren, isCollapsed }) => {
      const path = folderTrail(folder.id, index.byId)
        .map(item => item.name)
        .join(' / ');
      const actions = readOnly
        ? ''
        : `<details class="ui-menu knowledge-folder-actions knowledge-folder-menu" ${disclosureAttributes('knowledge-folder:' + folder.id)}><summary class="ibtn ibtn-xs" aria-label="${actionLabel('Folder actions', path)}" title="${actionLabel('Folder actions', path)}">${ic('ellipsis', 14)}</summary><div><button data-a="publicNoteFolderLink" data-folder="${esc(folder.id)}" translate="no">${ic('globe', 14)}${isRussian() ? 'Публичная ссылка' : 'Public link'}</button><button aria-label="${actionLabel('Rename folder', path)}" data-a="renameKnowledgeFolder" data-folder="${folder.id}">${ic('pencil', 14)}<span>Rename folder</span></button><button class="bad" aria-label="${actionLabel('Delete folder', path)}" data-a="deleteKnowledgeFolder" data-folder="${folder.id}">${ic('trash-2', 14)}<span>Delete folder</span></button></div></details>`;
      const toggle = hasChildren
        ? `<button class="ibtn ibtn-xs knowledge-folder-toggle" data-a="toggleKnowledgeFolder" data-folder="${folder.id}" aria-label="${actionLabel(isCollapsed ? 'Expand folder' : 'Collapse folder', path)}" aria-expanded="${!isCollapsed}" title="${isCollapsed ? 'Expand folder' : 'Collapse folder'}">${ic(isCollapsed ? 'chevron-right' : 'chevron-down', 13)}</button>`
        : '<span class="knowledge-folder-toggle-spacer" aria-hidden="true"></span>';
      const selectFolder =
        !readOnly && S.ui.knowledgeOrganize
          ? `<input type="checkbox" data-in="knowledgeFolderSelect" data-id="${esc(folder.id)}" aria-label="${actionLabel('Select folder', path)}" ${(S.ui.knowledgeFolderSelection || []).includes(folder.id) ? 'checked' : ''}>`
          : '';
      return `<div class="knowledge-folder-node${activePath.has(folder.id) ? ' in-active-path' : ''}"><div class="knowledge-folder-line">${selectFolder}${toggle}<button draggable="${!readOnly}" data-knowledge-drag="folder" class="knowledge-folder${activeId === folder.id ? ' on' : ''}" data-a="setKnowledgeFolder" data-folder="${folder.id}" style="--folder-depth:${Math.min(depth, 5)}" aria-current="${activeId === folder.id ? 'page' : 'false'}">${ic(hasChildren && !isCollapsed ? 'folder-open' : 'folder', 14)}<span class="trunc" translate="no">${esc(folder.name)}</span><span class="knowledge-folder-count">${index.counts.get(folder.id) || 0}</span></button>${actions}</div></div>`;
    })
    .join('');
  return (
    html +
    (page.total > 200
      ? `<div class="knowledge-folder-pages" role="group" aria-label="Folder pages"><button class="ibtn" data-a="knowledgeFolderNavPage" data-offset="${Math.max(0, page.start - 200)}" aria-label="Previous folders" ${!page.start ? 'disabled' : ''}>${ic('chevron-left', 14)}</button><span class="num">${page.start + 1}–${page.start + page.rows.length} / ${page.total}</span><button class="ibtn" data-a="knowledgeFolderNavPage" data-offset="${page.start + 200}" aria-label="Next folders" ${!page.hasMore ? 'disabled' : ''}>${ic('chevron-right', 14)}</button></div>`
      : '')
  );
}

function notePreviewCard(note, folder, readOnly, folderIndex, serverContext, duplicate, metadataOnly) {
  const location = folder
    ? folderTrail(folder.id, folderIndex.byId)
        .map(item => item.name)
        .join(' / ')
    : '';
  const timestamp = fmtTimestamp(noteTime(note.updatedAt));
  const actionLabel = action => esc(`${t(action)}: ${note.title || t('Untitled note')} · ${location || t('No folder')}${duplicate ? ' · ' + timestamp : ''}`);
  const titleId = `knowledge-note-title-${esc(note.id)}`;
  const tags = (note.tags || []).filter(Boolean);
  const context = metadataOnly ? null : serverContext || knowledgeSearchContext(note, S.ui.knowledgeQuery);
  const preview = context ? { excerpt: '', state: 'text' } : noteCardPreview(note, metadataOnly ? '' : S.ui.knowledgeQuery);
  if (preview.state === 'cold' && knowledgeBodyState(note).error) preview.state = 'error';
  const excerpt = context ? '' : preview.excerpt;
  return `<article class="knowledge-preview-card${!context && preview.state !== 'text' ? ' no-preview' : ''}${duplicate ? ' duplicate-title' : ''}${context ? ' has-search-context' : ''}" aria-labelledby="${titleId}" draggable="${!readOnly}" data-knowledge-drag="note" data-preview-state="${preview.state}" data-id="${note.id}">${readOnly || !S.ui.knowledgeSelecting ? '' : `<label class="knowledge-note-select"><input type="checkbox" data-in="knowledgeSelect" data-id="${note.id}" aria-label="${actionLabel('Select note')}" ${(S.ui.knowledgeSelection || []).includes(note.id) ? 'checked' : ''}></label>`}<button class="knowledge-preview-open" data-a="openKnowledgeNote" data-id="${note.id}">
    <div class="knowledge-preview-head"><span class="knowledge-note-icon">${ic('file-text', 16)}</span><strong id="${titleId}" class="trunc" translate="no" title="${esc(note.title || 'Untitled note')}">${S.ui.knowledgeQuery ? highlightKnowledge(note.title || 'Untitled note', S.ui.knowledgeQuery) : esc(note.title || 'Untitled note')}</strong><span class="knowledge-note-time" title="${esc(timestamp)}">${duplicate ? esc(timestamp) : ago(noteTime(note.updatedAt))}</span></div>
    ${context ? `<span class="knowledge-match-source">${t(context.label)}</span>` : ''}<p class="knowledge-preview-excerpt" ${!context && !excerpt ? 'hidden' : ''} ${context?.text || (!context && excerpt) ? 'translate="no"' : ''}>${context ? (context.message ? t(context.message) : highlightKnowledge(context.text, S.ui.knowledgeQuery)) : highlightKnowledge(excerpt || 'No summary', metadataOnly ? '' : S.ui.knowledgeQuery)}</p>
    ${!context && preview.state !== 'text' ? `<small class="knowledge-preview-status" translate="no">${preview.state === 'cold' ? (isRussian() ? 'Текст загрузится при открытии' : 'Text loads when opened') : preview.state === 'error' ? (isRussian() ? 'Не удалось загрузить текст' : 'Text could not be loaded') : preview.state === 'empty' ? (isRussian() ? 'Пустая заметка' : 'Empty note') : isRussian() ? 'Без текстового фрагмента' : 'No textual excerpt'}</small>` : ''}${noteCardMeta(note)}</button>${
      tags.length
        ? `<div class="knowledge-card-tag-list"><span class="knowledge-tag" translate="no">${esc(tags[0])}</span>${
            tags.length > 1
              ? `<details><summary aria-label="${isRussian() ? 'Остальные теги' : 'More tags'} (+${tags.length - 1})">+${tags.length - 1}</summary><div>${tags
                  .slice(1)
                  .map(tag => `<span class="knowledge-tag" translate="no">${esc(tag)}</span>`)
                  .join('')}</div></details>`
              : ''
          }</div>`
        : ''
    }${preview.state === 'error' ? `<button class="btn btn-ghost btn-sm" data-a="retryKnowledgeCard" data-id="${esc(note.id)}" translate="no">${isRussian() ? '\u041f\u043e\u0432\u0442\u043e\u0440\u0438\u0442\u044c \u0437\u0430\u0433\u0440\u0443\u0437\u043a\u0443' : 'Retry loading'}</button>` : ''}<div class="knowledge-preview-location">${!duplicate && !String(S.ui.knowledgeQuery || '').trim() && S.ui.knowledgeFolder === (note.folderId || 'root') ? '' : folder ? materialLocation(location, `note:${note.id}`) : `<span class="row">${ic('folder-open', 12)}<span>No folder</span></span>`}</div>${readOnly ? '' : `<button class="ibtn ibtn-xs knowledge-preview-move" data-a="moveKnowledgeNote" data-id="${note.id}" aria-label="${actionLabel('Move note')}" title="${actionLabel('Move note')}">${ic('folder-input', 15)}</button>`}<button class="ibtn ibtn-xs knowledge-preview-star" data-a="toggleKnowledgeFavorite" data-id="${note.id}" aria-label="${actionLabel(isFavorite('note', note) ? 'Remove from favorites' : 'Add to favorites')}" aria-pressed="${!!isFavorite('note', note)}" style="${isFavorite('note', note) ? 'color:var(--amber)' : ''}">${ic('star', 13)}</button></article>`;
}

A.retryKnowledgeCard = async el => {
  const note = D().knowledgeNotes.find(row => row.id === el.dataset.id);
  if (!note || knowledgeBodyState(note).loading) return;
  await ensureKnowledgeBody(note, true).catch(() => {});
  render();
};

function folderPath(folderId, folders) {
  const byId = new Map(folders.map(folder => [folder.id, folder]));
  const path = [];
  const seen = new Set();
  let current = byId.get(folderId);
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    path.unshift(current);
    current = byId.get(current.parentId);
  }
  return path;
}

function folderLabel(folderFilter, folders) {
  if (folderFilter === 'empty') return isRussian() ? 'Пустые заметки' : 'Empty notes';
  if (folderFilter === 'recent') return 'Recently opened';
  if (folderFilter === 'favorites') return 'Favorites';
  if (folderFilter === 'root') return 'No folder';
  if (folderFilter === 'all') return 'All notes';
  return folders.find(folder => folder.id === folderFilter)?.name || 'All notes';
}

export function pageKnowledge() {
  if (S.ui.knowledgeImportReading && S.ui.knowledgeImportOwner !== JSON.stringify([S.ui.currentUser?.id, D().ws.id || D().ws.url])) {
    S.ui.knowledgeImportAbort?.abort();
    S.ui.knowledgeImportAbort = null;
    S.ui.knowledgeImportReading = false;
    S.ui.knowledgeImportStatus = '';
  }
  knowledgePreferences();
  installFolderShortcuts();
  const { notes, folders } = knowledgeData();
  const criteria = [
    ...(S.ui.knowledgeTag ? [{ key: 'tag', label: 'Tags', value: S.ui.knowledgeTag }] : []),
    ...(S.ui.knowledgeSort === 'title' ? [{ key: 'sort', label: 'Sort', value: t('Note title') }] : []),
  ];
  const folderIndex = createKnowledgeFolderIndex(folders, notes);
  const folderFilter = S.ui.knowledgeFolder || 'all';
  const readOnly = S.ui.currentUser?.role === 'viewer';
  const viewOptions = {
    favorites: S.prefs.favorites,
    query: S.ui.knowledgeQuery,
    folder: folderFilter,
    tag: S.ui.knowledgeTag,
    sort: S.ui.knowledgeSort || 'updated',
    propertySort: S.ui.knowledgeNoteLayout === 'table' ? currentKnowledgeTableSort() : null,
    columnContext: { locale: locale(), types: noteTypes(D().ws), members: D().members, projects: visibleProjects() },
    limit: 60,
    offset: S.ui.knowledgeOffset || 0,
    recent: S.ui.knowledgeRecent || [],
    folders,
  };
  const indexed = knowledgeServerPage(
    {
      query: S.ui.knowledgeQuery || '',
      folder: folderFilter,
      tag: S.ui.knowledgeTag || '',
      sort: S.ui.knowledgeSort || 'updated',
      offset: S.ui.knowledgeOffset || 0,
      recent: S.ui.knowledgeRecent || [],
    },
    retrySearch,
  );
  retrySearch = false;
  const metadataOnly = Boolean(indexed?.retrying || (indexed?.error && !indexed?.syntaxError));
  let view = knowledgeView(notes, { ...viewOptions, metadataOnly });
  if (Array.isArray(indexed?.matches)) {
    const ids = new Set(indexed.matches);
    view = knowledgeView(
      notes.filter(note => ids.has(note.id)),
      { ...viewOptions, query: '' },
    );
  }
  const selectionScope = JSON.stringify([
    S.ui.currentUser?.id,
    D().ws.id || D().ws.url,
    folderFilter,
    S.ui.knowledgeQuery,
    S.ui.knowledgeTag,
    S.ui.knowledgeSort,
  ]);
  if (S.ui.knowledgeSelectionScope !== selectionScope) {
    S.ui.knowledgeSelectionScope = selectionScope;
    S.ui.knowledgeSelection = [];
    S.ui.knowledgeSelecting = false;
  }
  const { active: selected } = view;
  const byId = new Map(notes.map(note => [note.id, note]));
  const effectiveIndexed = metadataOnly || indexed?.localOnly || Array.isArray(indexed?.matches) ? null : indexed;
  const { total, hasMore, start } = effectiveIndexed || view;
  const visible = effectiveIndexed ? effectiveIndexed.ids.map(id => byId.get(id)).filter(Boolean) : view.visible;
  const titleCounts = new Map();
  for (const note of notes) titleCounts.set(note.title, (titleCounts.get(note.title) || 0) + 1);
  const searchStatus = indexed?.syntaxError
    ? indexed.syntaxError === 'too_many_terms'
      ? isRussian()
        ? `В запросе ${tokenizeKnowledgeQuery(S.ui.knowledgeQuery).tokens.length} условий, максимум 16. Удалите лишние условия.`
        : `Your query has ${tokenizeKnowledgeQuery(S.ui.knowledgeQuery).tokens.length} conditions. Remove extra conditions to reach the limit of 16.`
      : knowledgeQueryErrorMessage(indexed.syntaxError, isRussian() ? 'ru' : 'en')
    : indexed?.pending
      ? 'Searching knowledge…'
      : indexed?.error
        ? 'Search covers titles and tags only.'
        : indexed?.localOnly
          ? 'Search covers downloaded notes only.'
          : '';
  const scoped = folderFilter !== 'all' || String(S.ui.knowledgeQuery || '').trim() || S.ui.knowledgeTag;
  const folderTotal = folderIndex.counts.get(folderFilter);
  const resultSummary = metadataOnly
    ? (isRussian() ? 'Названия и теги · ' : 'Titles and tags · ') + total
    : indexed?.syntaxError
      ? isRussian()
        ? 'Проверьте запрос'
        : 'Check query'
      : indexed?.pending
        ? '…'
        : folderIndex.byId.has(folderFilter) && Number.isInteger(folderTotal) && total <= folderTotal
          ? !String(S.ui.knowledgeQuery || '').trim() && !S.ui.knowledgeTag && total === folderTotal
            ? uiCount(total, 'note')
            : isRussian()
              ? `В папке найдено ${total} из ${folderTotal}`
              : `${total} of ${folderTotal} in this folder`
          : scoped
            ? isRussian()
              ? `Найдено ${total} · В базе ${notes.length}`
              : `Found ${total} · ${notes.length} in library`
            : uiCount(notes.length, 'note');
  const pageSummary =
    total > visible.length && visible.length
      ? isRussian()
        ? ` · На странице ${start + 1}–${start + visible.length}`
        : ` · On page ${start + 1}–${start + visible.length}`
      : '';
  const active = selected;
  S.ui.knowledgeActive = active?.id || null;
  const currentPath = folderFilter !== 'all' && folderFilter !== 'root' && folderFilter !== 'favorites' ? folderPath(folderFilter, folders) : [];
  const crumbs = compactKnowledgePath(
    folderFilter === 'favorites' ? [{ id: 'favorites', name: t('Favorites') }] : folderFilter === 'root' ? [{ id: 'root', name: t('No folder') }] : currentPath,
  );
  const activeFolder = folders.find(folder => folder.id === folderFilter);
  const foldersAvailable = S.ui.knowledgeShowFolders !== false && (folderFilter === 'all' || !!activeFolder);
  const searching = Boolean(String(S.ui.knowledgeQuery || '').trim());
  const inlineFolders =
    Boolean(folderIndex.children.get(activeFolder?.id || null)?.length) &&
    S.ui.knowledgeNoteLayout !== 'table' &&
    foldersAvailable &&
    S.ui.knowledgeFolderLayout === 'inline' &&
    !searching;
  const folderCards = knowledgeFolderCards(folderIndex, folderFilter, readOnly, { inline: inlineFolders, hasNotes: visible.length > 0, searching });
  const excludedDestinations = activeFolder ? folderDescendants(activeFolder.id, folders) : new Set();
  const folderMove =
    activeFolder && !readOnly
      ? `<label class="knowledge-folder-move"><span>Move folder to</span><select class="select" data-in="knowledgeMoveFolder" data-id="${activeFolder.id}"><option value="">Root folder</option>${folders
          .filter(folder => !excludedDestinations.has(folder.id))
          .map(
            folder =>
              `<option value="${esc(folder.id)}" ${activeFolder.parentId === folder.id ? 'selected' : ''} translate="no">${esc(
                folderTrail(folder.id, folderIndex.byId)
                  .map(item => item.name)
                  .join(' / '),
              )}</option>`,
          )
          .join('')}</select></label>`
      : '';

  S.ui.knowledgeFolderOverlay = knowledgeFolderOverlay(window.innerWidth, S.ui.collapsed, document.querySelector('.main')?.clientWidth || undefined);
  return `<div data-folder-overlay="${S.ui.knowledgeFolderOverlay}" data-pane-hidden="${!!S.ui.knowledgePaneHidden}" style="--knowledge-pane-width:${S.ui.knowledgePaneWidth || DEFAULT_KNOWLEDGE_PANE_WIDTH}px" class="knowledge-shell${S.ui.knowledgeMobileFolders ? ' folders-open' : ''}${S.ui.knowledgeOrganize ? ' organizing-folders' : ''}">
    ${S.ui.knowledgeMobileFolders ? '<button class="knowledge-folder-scrim" data-a="toggleKnowledgeMobileFolders" aria-label="Close folders"></button>' : ''}
    <aside class="knowledge-sidebar">
      <div class="knowledge-sidebar-head">
        <div class="knowledge-head-main"><div class="knowledge-title-block"><span class="knowledge-pane-kicker">Folders</span><p translate="no">${uiCount(notes.length, 'note')} · ${uiCount(folders.length, 'folder')}</p></div>${readOnly ? '' : `<div class="knowledge-head-actions"><button class="ibtn" data-a="newKnowledgeFolder" aria-label="New folder" data-tip="New folder">${ic('folder-plus', 16)}</button></div>`}<button class="ibtn knowledge-mobile-folder-button" data-a="toggleKnowledgeMobileFolders" aria-label="Close folders">${ic('x', 18)}</button></div>
        ${folderQuickLinks(folders, folderFilter)}<div class="knowledge-folder-toolbar"><button class="ibtn ibtn-xs knowledge-folder-section-toggle" data-a="toggleKnowledgeFolderNav" aria-label="${S.ui.knowledgeFolderNavOpen === false ? 'Expand folders' : 'Collapse folders'}" aria-expanded="${S.ui.knowledgeFolderNavOpen !== false}" title="${S.ui.knowledgeFolderNavOpen === false ? 'Expand folders' : 'Collapse folders'}">${ic(S.ui.knowledgeFolderNavOpen === false ? 'chevron-right' : 'chevron-down', 13)}</button><span class="label">Folders</span><span class="sp"></span><details class="ui-menu knowledge-folder-help knowledge-folder-tools" ${disclosureAttributes('knowledge-folder-tools')}><summary class="ibtn ibtn-xs" aria-label="${isRussian() ? 'Инструменты папок' : 'Folder tools'}" title="${isRussian() ? 'Инструменты папок' : 'Folder tools'}">${ic('ellipsis', 16)}</summary><div><button class="btn btn-ghost" data-a="expandKnowledgeFolders">${ic('chevrons-down', 15)}Expand all</button><button class="btn btn-ghost" data-a="collapseKnowledgeFolders">${ic('chevrons-up', 15)}Collapse all</button><p class="hint">Folder counts include subfolders.</p></div></details></div>
        ${S.ui.knowledgeFolderNavOpen === false ? '' : `<div class="inwrap knowledge-folder-search">${ic('search', 13)}<input class="input" data-in="knowledgeFolderQuery" value="${esc(S.ui.knowledgeFolderQuery || '')}" placeholder="Filter folders" aria-label="Filter folders"></div>`}
        ${
          S.ui.knowledgeFolderNavOpen === false
            ? ''
            : `<nav class="knowledge-folders" data-keep="${esc(`knowledge-folders:${S.ui.knowledgeFolderQuery || ''}:${S.ui.knowledgeFolderNavOffset || 0}`)}" aria-label="Knowledge folders">
          <button class="knowledge-folder${folderFilter === 'all' ? ' on' : ''}" data-a="setKnowledgeFolder" data-folder="all" aria-current="${folderFilter === 'all' ? 'page' : 'false'}">${ic('library', 14)}<span class="trunc">All notes</span><span class="knowledge-folder-count">${notes.length}</span></button>
          <button class="knowledge-folder${folderFilter === 'favorites' ? ' on' : ''}" data-a="setKnowledgeFolder" data-folder="favorites" aria-current="${folderFilter === 'favorites' ? 'page' : 'false'}">${ic('star', 14)}<span class="trunc">Favorites</span><span class="knowledge-folder-count">${notes.filter(note => isFavorite('note', note)).length}</span></button>
          <button class="knowledge-folder${folderFilter === 'root' ? ' on' : ''}" data-a="setKnowledgeFolder" data-folder="root" aria-current="${folderFilter === 'root' ? 'page' : 'false'}">${ic('folder-open', 14)}<span class="trunc">No folder</span><span class="knowledge-folder-count">${notes.filter(note => !note.folderId).length}</span></button>
          <button class="knowledge-folder${folderFilter === 'empty' ? ' on' : ''}" data-a="setKnowledgeFolder" data-folder="empty" aria-current="${folderFilter === 'empty' ? 'page' : 'false'}" translate="no">${ic('file', 14)}<span class="trunc">${isRussian() ? 'Пустые заметки' : 'Empty notes'}</span></button>
          ${folderTree(folderIndex, folderFilter, readOnly, S.ui.knowledgeCollapsedFolders || {}, S.ui.knowledgeFolderQuery || '')}</nav>`
        }
        ${knowledgeSavedSearchShortcuts()}${smartCollections()}<div class="knowledge-folder-footer"><button class="knowledge-folder${folderFilter === 'recent' ? ' on' : ''}" data-a="setKnowledgeFolder" data-folder="recent">${ic('history', 14)}Recently opened</button>
        ${knowledgeFolderBulk()}</div>
        ${S.ui.knowledgeImportStatus ? `<div class="knowledge-import-status" role="status">${esc(S.ui.knowledgeImportStatus)}</div>` : ''}
      </div>
    </aside>
    <div class="knowledge-main" data-density="${S.ui.knowledgeCardDensity || S.prefs.density || 'comfortable'}" data-keep="${esc(`knowledge-main:${folderFilter}:${S.ui.knowledgeQuery || ''}:${S.ui.knowledgeTag || ''}:${S.ui.knowledgeSort || ''}:${start}`)}">
      <section class="knowledge-content" data-searching="${searching}" aria-label="Knowledge notes">

        <nav class="knowledge-breadcrumbs" data-root="${folderFilter === 'all'}" aria-label="Breadcrumbs">${folderNavigation('knowledge', folderFilter === 'all' ? null : { folder: activeFolder?.parentId || 'all' })}${crumbs}${folderMove ? `<details class="ui-menu knowledge-folder-options" ${knowledgeDisclosure(`folder:${folderFilter}`, 'settings')}><summary class="ibtn" aria-label="Folder options" title="Folder options">${ic('ellipsis', 16)}</summary><div><button class="btn btn-ghost" data-a="newKnowledgeFolder" data-parent="${esc(activeFolder.id)}">${ic('folder-plus', 16)}New subfolder</button>${folderMove}</div></details>` : `<button class="ibtn knowledge-folder-jump" data-a="toggleKnowledgeMobileFolders" aria-label="${isRussian() ? 'Выбрать папку' : 'Browse folders'}" title="${isRussian() ? 'Выбрать папку' : 'Browse folders'}">${ic('folder-search', 16)}</button>`}</nav>

<div class="knowledge-content-head"><div><h1 id="knowledge-view-title" tabindex="-1" aria-label="${esc(activeFolder ? activeFolder.name : t(folderLabel(folderFilter, folders)))}" ${activeFolder ? 'translate="no"' : ''}><span class="knowledge-folder-title-label">${esc(folderLabel(folderFilter, folders))}</span><button class="knowledge-mobile-folder-button knowledge-folder-title-button" data-a="toggleKnowledgeMobileFolders" aria-expanded="${!!S.ui.knowledgeMobileFolders}" aria-label="${esc(t('Folders'))}: ${esc(activeFolder ? activeFolder.name : t(folderLabel(folderFilter, folders)))}">${ic('folder', 16)}<span>${esc(activeFolder ? activeFolder.name : t(folderLabel(folderFilter, folders)))}</span>${ic('chevron-down', 12)}</button></h1><p><span translate="no">${resultSummary}${pageSummary}</span></p><div class="knowledge-results-actions">${knowledgeSelectionStart(visible)}</div></div><div class="knowledge-content-actions">${readOnly ? '' : `<button class="btn btn-secondary btn-sm knowledge-import-trigger" data-a="chooseKnowledgeFiles" aria-label="Import notes" title="Import notes" ${S.ui.knowledgeImportReading ? 'disabled' : ''}>${ic('file-up', 14)}<span class="hide-m">Import notes</span></button><input id="knowledge-import-files" type="file" accept="${KNOWLEDGE_FILE_ACCEPT}" multiple hidden data-in="importKnowledgeMarkdown">${knowledgeCreateMenu()}`}<button class="btn btn-secondary btn-sm knowledge-library-tools-trigger" data-a="knowledgeLibraryTools" aria-label="${isRussian() ? 'Инструменты базы знаний' : 'Library tools'}" title="${isRussian() ? 'Инструменты базы знаний' : 'Library tools'}">${ic('ellipsis', 14)}</button>${knowledgeViewOptions({ readOnly, folderContext: folderFilter === 'all' || !!activeFolder })}</div></div>
        ${readOnly ? '' : `<p class="knowledge-import-hint" data-reading="${Boolean(S.ui.knowledgeImportReading)}" role="status"><span data-knowledge-import-progress>${S.ui.knowledgeImportReading ? 'Reading note files…' : 'Drop TXT or Markdown files here, or choose Import notes.'}</span>${S.ui.knowledgeImportReading ? '<button class="btn btn-ghost btn-sm" data-a="cancelKnowledgeImport">Cancel</button>' : ''}</p>`}
        ${indexed?.localOnly ? `<p class="hint" role="status">${t(searchStatus)}</p>` : ''}${collectionToolbar(
          `<div class="inwrap knowledge-main-search">${ic('search', 14)}<input class="input" id="knowledge-search" data-in="knowledgeQuery" value="${esc(S.ui.knowledgeQuery || '')}" placeholder="${folderFilter === 'all' ? 'Search knowledge base' : 'Search in this folder'}" aria-label="Search knowledge base">${S.ui.knowledgeQuery ? `<button class="ibtn knowledge-search-clear" data-a="clearKnowledgeQuery" aria-label="Clear search" title="Clear search">${ic('x', 14)}</button>` : ''}</div><details class="ui-menu knowledge-filter-options" ${knowledgeDisclosure('catalog', 'filters')}><summary class="btn btn-secondary" aria-label="${filterSummaryLabel('Filters', criteria.length)}">${ic('filter', 14)}<span>Filters</span>${criteria.length ? `<span class="cnt">${criteria.length}</span>` : ''}</summary><div><div class="knowledge-tag-filter"><label class="sr" for="knowledge-tag-filter">Tags</label><select class="select" id="knowledge-tag-filter" data-in="knowledgeTag"><option value="">All tags</option>${[
            ...new Set(notes.flatMap(note => note.tags || [])),
          ]
            .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
            .map(tag => `<option value="${esc(tag)}" ${S.ui.knowledgeTag === tag ? 'selected' : ''} translate="no">${esc(tag)}</option>`)
            .join(
              '',
            )}</select></div><label class="knowledge-sort-filter"><span class="sr">Sort notes</span><select class="select" data-in="knowledgeSort"><option value="updated" ${S.ui.knowledgeSort !== 'title' ? 'selected' : ''}>Recently updated</option><option value="title" ${S.ui.knowledgeSort === 'title' ? 'selected' : ''}>Note title</option></select></label>${catalogFilterFooter('resetKnowledgePanelFilters', criteria.length)}</div></details>`,
          'Knowledge search and filters',
          'knowledge-content-toolbar',
        )}${knowledgeQueryContext(folderFilter, activeFolder?.name || t(folderLabel(folderFilter, folders)))}${filterCriteria(criteria, 'clearKnowledgeCriterion')}
        ${metadataOnly ? `<div class="row" translate="no"><span class="hint" role="status">${indexed.retrying ? t(searchStatus) : !visible.length ? t('No matching note titles or tags.') : isRussian() ? 'Поиск по тексту недоступен' : 'Full text search unavailable'}</span><button class="btn btn-secondary btn-sm" data-a="retryKnowledgeSearch" ${indexed.retrying ? 'disabled' : ''} aria-label="${t('Retry full search')}">${isRussian() ? 'Повторить' : 'Retry'}</button></div>` : ''}
        ${inlineFolders && S.ui.knowledgeNoteLayout !== 'table' ? '' : folderCards}
        ${folderCards && !inlineFolders ? `<div class="knowledge-notes-section-head"><h2>Notes</h2>${folderIndex.children.get(folderFilter)?.length ? '<span>Includes notes from subfolders</span>' : ''}</div>` : ''}
        ${knowledgeBulkToolbar(visible)}
        ${
          S.ui.knowledgeNoteLayout === 'table' && visible.length
            ? knowledgeCollectionTable(visible, readOnly)
            : visible.length || inlineFolders
              ? `<div class="knowledge-preview-grid${S.ui.knowledgeNoteLayout === 'list' ? ' knowledge-note-list' : ''}${inlineFolders ? ' knowledge-mixed-grid' : ''}">${inlineFolders ? folderCards : ''}${visible
                  .map(note =>
                    notePreviewCard(
                      note,
                      folders.find(folder => folder.id === note.folderId),
                      readOnly,
                      folderIndex,
                      indexed?.snippets?.[note.id],
                      titleCounts.get(note.title) > 1,
                      metadataOnly,
                    ),
                  )
                  .join('')}</div>`
              : ''
        }
        ${
          (indexed?.pending && !indexed.retrying) || indexed?.syntaxError
            ? `<p class="${indexed.syntaxError ? 'err' : 'hint'}" role="${indexed.syntaxError ? 'alert' : 'status'}">${t(searchStatus)}</p>`
            : visible.length || metadataOnly
              ? ''
              : S.ui.knowledgeQuery || S.ui.knowledgeTag
                ? `<section class="knowledge-no-matches" role="status" translate="no"><strong>${isRussian() ? 'Нет совпадений' : 'No matches'}</strong><p>${esc(activeFolder?.name || t(folderLabel(folderFilter, folders)))}</p><button class="btn btn-secondary" data-a="resetKnowledgeSearchHere">${isRussian() ? 'Сбросить поиск' : 'Reset search'}</button></section>`
                : folderFilter === 'recent'
                  ? empty('history', 'No recently opened notes', 'Open a note to find it here later.')
                  : folderFilter === 'favorites'
                    ? empty('star', 'No favorites yet', 'Star useful notes to keep them close at hand.')
                    : empty(
                        'file-text',
                        'No notes yet',
                        readOnly ? '' : 'Create a note or import TXT and Markdown files.',
                        readOnly
                          ? ''
                          : `<div class="knowledge-starter" translate="no"><button class="btn btn-primary" data-a="newKnowledgeNote">${isRussian() ? 'Создать заметку' : 'Create note'}</button>
                      <button class="btn btn-secondary" data-a="chooseKnowledgeFiles">${isRussian() ? 'Импортировать' : 'Import notes'}</button></div>`,
                      )
        }
        ${total > 60 ? `<nav class="knowledge-pagination" aria-label="Note pages"><button class="btn btn-secondary" data-a="knowledgePage" data-offset="${Math.max(0, start - 60)}" ${!start ? 'disabled' : ''}>Previous</button><span class="num">${start + 1}–${start + visible.length} / ${total}</span><button class="btn btn-secondary" data-a="knowledgePage" data-offset="${start + 60}" ${!hasMore ? 'disabled' : ''}>Next</button></nav>` : ''}
      </section>
    </div>
  </div>`;
}
