import '../actions/material-actions.js';
import { inlineArchiveSearch } from '../features/bookmark-pages.js';
import { bookmarkDrafts } from '../core/device-drafts.js';
import '../features/bookmark-batch.js';
import '../styles/pages/bookmark-thumbnails.css';
import '../styles/pages/bookmark-library.css';
import { bookmarkThumbnail } from '../ui/bookmark-thumbnail.js';
import { folderNavigation } from '../ui/folder-navigation.js';
import { folderTrail } from '../shared/knowledge-tools.js';
import { readLayoutPreference, writeLayoutPreference } from '../core/view-layout-preferences.js';
import { A } from '../actions/actions.js';
import { openModal, workspaceModalRenderers } from '../overlays/modals.js';
import { render } from '../shell/render.js';
import { materialFavorite } from '../ui/material-favorite.js';
import { receiveWebCapture } from '../ui/web-capture.js';
import { isRussian } from '../core/i18n.js';
import { actionLabel } from '../ui/action-label.js';
import { pageIntroduction } from '../ui/page-introduction.js';
import { ago, esc } from '../core/utils.js';
import { ic } from '../core/icons.js';
import { D, S } from '../core/store.js';
import { empty, prIcon } from '../ui/helpers.js';
import { relationsPanel } from '../ui/relations.js';
import { bookmarkContextPage, bookmarkView } from '../shared/bookmark-view.js';
import { paginationHtml } from '../ui/pagination.js';
import { collectionHeader, collectionToolbar, collectionOptions } from '../ui/collection-layout.js';
import { disclosureAttributes } from '../ui/disclosure.js';
import { segmentedControl } from '../ui/segmented-control.js';
import { uiCount, t } from '../core/i18n.js';

const IMPORTANCE = {
  low: { label: 'Low', priority: 'low', tone: 'muted' },
  medium: { label: 'Medium', priority: 'medium', tone: 'info' },
  high: { label: 'High', priority: 'high', tone: 'warning' },
  critical: { label: 'Critical', priority: 'urgent', tone: 'danger' },
};

const kc = (en, ru) => (isRussian() ? ru : en);
const bookmarksData = () => ({
  links: Array.isArray(D().links) ? D().links : [],
  folders: Array.isArray(D().linkFolders) ? D().linkFolders : [],
});

function safeUrl(value) {
  try {
    const parsed = new URL(value);
    return ['http:', 'https:'].includes(parsed.protocol) ? parsed : null;
  } catch {
    return null;
  }
}

workspaceModalRenderers.bookmarkForm = (_, H) => {
  const folders = D().linkFolders || [];
  const draft = S.ui.bookmarkDraft;
  const editing = !!S.ui.bookmarkEditing;
  return `${H(editing ? 'Edit bookmark' : 'New bookmark')}<div class="modal-b" data-keep="bookmark-editor"><div class="bookmark-form-grid">
      <div class="field bookmark-url-field"><label class="label" for="bookmark-url">URL</label><input class="input" id="bookmark-url" autofocus aria-describedby="bookmark-url-error" type="url" inputmode="url" value="${esc(draft.url)}" data-in="bookmarkDraft" data-field="url" placeholder="https://example.com" autocomplete="url"><span id="bookmark-url-error" class="err" role="alert"></span><div class="bookmark-metadata-row" translate="no"><span class="hint" role="status" data-bookmark-metadata-status>${kc('Title and description are filled in automatically when available.', 'Заголовок и описание заполнятся автоматически, если доступны.')}</span><button class="btn btn-ghost btn-sm" data-a="bookmarkMetadata">${kc('Get details', 'Заполнить по ссылке')}</button></div></div>
      <div class="field"><label class="label" for="bookmark-title">Bookmark title</label><input class="input" id="bookmark-title" value="${esc(draft.title)}" data-in="bookmarkDraft" data-field="title" placeholder="Resource title"></div>
      <div class="field"><label class="label" for="bookmark-folder">Folder</label><select class="select" id="bookmark-folder" data-in="bookmarkDraft" data-field="folder"><option value="">No folder</option>${folders.map(folder => `<option value="${folder.id}" ${draft.folder === folder.id ? 'selected' : ''} translate="no">${esc(folder.name)}</option>`).join('')}</select></div>
</div><details class="bookmark-extra" ${editing || draft.excerpt ? 'open' : ''}><summary translate="no">${kc('Description, tags and more', 'Описание, теги и другое')}</summary><div class="bookmark-form-grid">
      <label class="field bookmark-description-field" translate="no">${kc('Saved excerpt', 'Сохранённый фрагмент')}<textarea class="textarea" data-in="bookmarkDraft" data-field="excerpt" maxlength="8000">${esc(draft.excerpt || '')}</textarea></label><label class="field" translate="no">${kc('Shared processing status', 'Общий статус обработки')}<select class="select" data-in="bookmarkDraft" data-field="readingStatus">${[
        ['unread', kc('To read', 'Прочитать')],
        ['reading', kc('In progress', 'В работе')],
        ['done', kc('Processed', 'Разобрано')],
      ]
        .map(([v, n]) => `<option value="${v}" ${draft.readingStatus === v ? 'selected' : ''}>${n}</option>`)
        .join(
          '',
        )}</select></label><div class="field bookmark-description-field"><label class="label" for="bookmark-description">Description</label><textarea class="textarea" id="bookmark-description" data-in="bookmarkDraft" data-field="description" placeholder="Why this resource is useful">${esc(draft.description)}</textarea></div>

      <div class="field"><label class="label" for="bookmark-importance">Importance</label><select class="select" id="bookmark-importance" data-in="bookmarkDraft" data-field="importance">${Object.entries(
        IMPORTANCE,
      )
        .map(([value, meta]) => `<option value="${value}" ${draft.importance === value ? 'selected' : ''}>${meta.label}</option>`)
        .join('')}</select></div>
      <div class="field bookmark-tags-field"><label class="label" for="bookmark-tags">Tags</label><input class="input" id="bookmark-tags" value="${esc(draft.tags)}" data-in="bookmarkDraft" data-field="tags" placeholder="design, research, tools"><span class="hint">Separate tags with commas.</span></div>
    </div></details></div>
    <div class="modal-f bookmark-form-actions"><button class="btn btn-secondary" data-a="closeBookmarkForm">Close</button><button class="btn btn-primary" data-a="saveBookmark">${ic('check', 14)}${editing ? 'Save changes' : 'Add bookmark'}</button></div>
  `;
};

function bookmarkCard(link, folders, readOnly) {
  const parsed = safeUrl(link.url);
  if (!parsed) return '';
  const folder = folders.find(item => item.id === link.folder);
  const importance = IMPORTANCE[link.importance] || IMPORTANCE.medium;
  const latest = Math.max(0, ...(link.pageSnapshots || []).map(s => Date.parse(s.capturedAt) || 0));
  const copyDate = latest ? new Date(latest).toLocaleDateString(kc('en-GB', 'ru-RU'), { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  const host = link.site_name || parsed.hostname.replace(/^www\./, '');
  const actionName = action => actionLabel(action, link.title || host, [folder?.name, parsed.hostname].filter(Boolean).join(' / '));
  return `<article aria-labelledby="bookmark-title-${esc(link.id)}" class="bookmark-card ${link.is_read ? 'is-read' : 'is-unread'} ${!readOnly && S.ui.bookmarkSelecting ? 'is-selectable' : ''}">${readOnly || !S.ui.bookmarkSelecting ? '' : `<label class="bookmark-select"><input type="checkbox" data-in="bookmarkSelect" data-id="${esc(link.id)}" aria-label="${esc(kc('Select bookmark', 'Выбрать закладку') + ': ' + (link.title || host))}" ${S.ui.bookmarkSelection?.includes(link.id) ? 'checked' : ''}></label>`}
    ${bookmarkThumbnail(link, host)}<div class="bookmark-card-top">
      
      <div class="grow min0"><button id="bookmark-title-${esc(link.id)}" class="bookmark-title" ${!readOnly && S.ui.bookmarkSelecting ? `data-a="toggleSelectedBookmark" aria-pressed="${!!S.ui.bookmarkSelection?.includes(link.id)}"` : 'data-a="viewBookmarkPage"'} data-id="${esc(link.id)}" translate="no" title="${esc(link.title || host)}">${esc(link.title || host)}</button><span class="bookmark-host trunc" translate="no">${esc(host)}</span></div>
      ${['high', 'critical'].includes(link.importance) ? `<span class="bookmark-importance tone-${importance.tone}" title="${esc(t(importance.label))}">${prIcon(importance.priority, 13)}<span class="sr">${esc(t(importance.label))}</span></span>` : ''}
    </div>
    ${link.description ? `<p class="bookmark-description" translate="no">${esc(link.description)}</p>` : ''}
    <div class="bookmark-tags" translate="no">${(link.tags || [])
      .slice(0, 2)
      .map(tag => `<span class="chip">#${esc(tag)}</span>`)
      .join(
        '',
      )}${link.tags?.length > 2 ? `<span class="hint" title="${esc(link.tags.slice(2).join(', '))}">+${link.tags.length - 2}</span>` : ''}${folder ? `<span class="chip bookmark-folder-chip" title="${esc(folder.name)}">${ic('folder', 11)}<span class="trunc">${esc(folder.name)}</span></span>` : ''}</div>
    <div class="bookmark-preview-row" translate="no">${link.pageSnapshots?.length || !readOnly ? `<button class="bookmark-save-state" data-a="viewBookmarkPage" data-id="${esc(link.id)}" ${link.pageSnapshots?.length ? '' : 'data-capture="true"'}>${ic(link.pageSnapshots?.length ? 'archive' : 'archive-restore', 14)}${link.pageSnapshots?.length ? (copyDate ? kc('Saved · ', 'Копия от ') + copyDate : kc('Open copy', 'Открыть копию')) : kc('Save copy', 'Сохранить копию')}</button>` : `<span class="bookmark-save-state">${kc('Link only', 'Только ссылка')}</span>`}<a class="bookmark-original" href="${esc(parsed.toString())}" target="_blank" rel="noopener noreferrer" aria-label="${esc(kc('Open original: ', 'Открыть оригинал: ') + (link.title || host))}">${kc('Original', 'Оригинал')}${ic('arrow-up-right', 13)}</a></div>
    <div class="bookmark-card-foot"><div class="bookmark-card-meta"><span id="bookmark-reading-${esc(link.id)}" class="bookmark-read-state" translate="no" title="${kc('Shared across workspace members; favorites are personal.', 'Общий для участников пространства; избранное — личное.')}">${link.readingStatus === 'reading' ? kc('In progress', 'В работе') : link.is_read ? kc('Processed', 'Разобрано') : kc('To read', 'Прочитать')}</span><span>${ic('clock-3', 12)}${ago(new Date(link.updated_at || link.created_at).getTime())}</span></div><div class="bookmark-card-actions">${materialFavorite('bookmark', link)}${
      readOnly
        ? `<details class="bookmark-action-menu ui-menu"><summary aria-label="${actionName('More actions')}">${ic('ellipsis', 16)}</summary><div><a class="btn btn-ghost btn-sm" href="${esc(parsed.toString())}" target="_blank" rel="noopener noreferrer" translate="no">${ic('arrow-up-right', 14)}${kc('Original', 'Оригинал')}</a><button class="btn btn-ghost btn-sm" data-a="bookmarkConnections" data-id="${esc(link.id)}">${ic('network', 14)}Connections</button><button class="btn btn-ghost btn-sm" data-a="copyBookmark" data-id="${esc(link.id)}">${ic('copy', 14)}Copy link</button></div></details>`
        : `<button class="ibtn ibtn-xs" data-a="toggleBookmarkRead" data-id="${esc(link.id)}" aria-describedby="bookmark-reading-${esc(link.id)}" data-tip="${link.is_read ? 'Mark bookmark as unread' : 'Mark bookmark as read'}" aria-label="${actionName(link.is_read ? 'Mark bookmark as unread' : 'Mark bookmark as read')}">${ic(link.is_read ? 'circle' : 'circle-check', 14)}</button><details class="bookmark-action-menu ui-menu"><summary aria-label="${actionName('More actions')}" title="${actionName('More actions')}">${ic('ellipsis', 16)}</summary><div><a class="btn btn-ghost btn-sm" href="${esc(parsed.toString())}" target="_blank" rel="noopener noreferrer" translate="no">${ic('arrow-up-right', 14)}${kc('Original', 'Оригинал')}</a><button class="btn btn-ghost btn-sm" data-a="bookmarkConnections" data-id="${esc(link.id)}">${ic('network', 14)}Connections</button><button class="btn btn-ghost btn-sm" data-a="copyBookmark" data-id="${esc(link.id)}">${ic('copy', 14)}Copy link</button><button class="btn btn-ghost btn-sm" data-a="addRelationPicker" data-key="bookmark:${esc(link.id)}">${ic('plus', 14)}Add connection</button><button class="btn btn-ghost btn-sm" data-a="keepBookmarkOffline" data-id="${esc(link.id)}" translate="no">${kc('Keep link details offline', 'Ссылка и описание офлайн')}</button><button class="btn btn-ghost btn-sm" data-a="editBookmark" data-id="${link.id}">${ic('pencil', 14)}Edit bookmark</button><button class="btn btn-ghost btn-sm" data-a="toggleBookmarkArchive" data-id="${link.id}">${ic(link.is_archived ? 'archive-restore' : 'archive', 14)}<span translate="no">${link.is_archived ? kc('Return to active', 'Вернуть в активные') : kc('Move to archive', 'В архив')}</span></button><button class="btn btn-ghost btn-sm danger" data-a="deleteBookmark" data-id="${link.id}">${ic('trash-2', 14)}<span translate="no">${kc('Move to trash', 'В корзину')}</span></button></div></details>`
    }</div></div>
    ${link.excerpt ? `<details translate="no"><summary>${kc('Saved excerpt', 'Сохранённый фрагмент')}</summary><blockquote class="bookmark-excerpt">${esc(link.excerpt)}</blockquote></details>` : ''}
  </article>`;
}

A.bookmarkConnections = el => {
  const id = el.dataset.id;
  openModal({
    type: 'bookmarkConnections',
    render: (_modal, H) => {
      const link = bookmarksData().links.find(item => item.id === id);
      return `${H('Connections')}<div class="modal-b"><p translate="no">${esc(link?.title || '')}</p>${link ? relationsPanel(`bookmark:${id}`) : '<p role="status">Material unavailable</p>'}</div><div class="modal-f"><button class="btn btn-secondary" data-a="closeModal">Close</button></div>`;
    },
  });
};

A.setBookmarkLayout = el => {
  writeLayoutPreference('bookmarkLayout:' + (S.ui.bookmarkFolder || 'all'), ['grid', 'list', 'compact'].includes(el.dataset.value) ? el.dataset.value : 'grid');
  render();
};
A.resetBookmarkFilters = () => {
  Object.assign(S.ui, {
    bookmarkQuery: '',
    bookmarkFolder: 'all',
    bookmarkScope: 'active',
    bookmarkArchiveFilter: 'all',
    bookmarkCapturedAfter: '',
    bookmarkArchiveSort: 'updated',
  });
  render();
  document.getElementById('bookmark-search')?.focus();
};
export function pageBookmarks() {
  const archive = inlineArchiveSearch();
  if (archive) return `<div class="bookmarks-page bookmark-library layout-catalog bookmark-inline-search"><h1>Bookmarks</h1>${archive}</div>`;
  if (location.hash.startsWith('#capture=')) queueMicrotask(receiveWebCapture);
  const layout = readLayoutPreference('bookmarkLayout:' + (S.ui.bookmarkFolder || 'all'), readLayoutPreference('bookmarkLayout', 'grid'));
  const { links, folders } = bookmarksData();
  const query = String(S.ui.bookmarkQuery || '')
    .trim()
    .toLowerCase();
  const folderFilter = S.ui.bookmarkFolder || 'all';
  const folderIndex = new Map(folders.map(folder => [folder.id, { ...folder, parentId: folder.parent_id }]));
  const crumbs = folderTrail(folderFilter, folderIndex);
  const folderPath = folder =>
    folderTrail(folder.id, folderIndex)
      .map(item => item.name)
      .join(' / ');
  const bookmarkCrumbs = crumbs.length
    ? crumbs
        .map(
          (item, index) =>
            `${index ? '<span aria-hidden="true">/</span>' : ''}${index === crumbs.length - 1 ? `<strong class="trunc">${esc(item.name)}</strong>` : `<button class="btn btn-ghost btn-sm" data-a="collectionFolderUp" data-kind="bookmarks" data-folder="${esc(item.id)}">${esc(item.name)}</button>`}`,
        )
        .join('')
    : `<strong class="trunc">${esc(folderFilter === 'root' ? kc('No folder', 'Без папки') : kc('Folder unavailable', 'Папка недоступна'))}</strong>`;
  const scope = S.ui.bookmarkScope || 'active';
  const readOnly = S.ui.currentUser?.role === 'viewer';
  const archiveFilters = {
    archive: S.ui.bookmarkArchiveFilter || 'all',
    capturedAfter: S.ui.bookmarkCapturedAfter || '',
    sort: S.ui.bookmarkArchiveSort || 'updated',
  };
  const filtersApplied =
    folderFilter !== 'all' || scope !== 'active' || archiveFilters.archive !== 'all' || !!archiveFilters.capturedAfter || archiveFilters.sort !== 'updated';
  const filteredEmpty = !!query || folderFilter !== 'all' || archiveFilters.archive !== 'all' || !!archiveFilters.capturedAfter;
  const page = bookmarkView(links, {
    query,
    folder: folderFilter,
    scope,
    ...archiveFilters,
    timeZone: S.prefs.tz,
    page: bookmarkContextPage(S.ui, { query, folder: folderFilter, scope, ...archiveFilters }),
  });
  S.ui.listPages.bookmarks = page.page;
  const selectionKey = JSON.stringify([D().me, D().ws.id || D().ws.url, query, folderFilter, scope, archiveFilters, page.page]);
  if (S.ui.bookmarkSelectionKey !== selectionKey) {
    S.ui.bookmarkSelectionNotice = !!S.ui.bookmarkSelection?.length;
    S.ui.bookmarkSelection = [];
    S.ui.bookmarkSelectionKey = selectionKey;
    S.ui.bookmarkSelecting = false;
  }
  const filtered = page.items;
  S.ui.bookmarkPageIds = filtered.map(item => item.id);
  const unread = links.filter(link => !link.is_archived && !link.is_read).length;

  const folderControl = id =>
    `<div class="bookmark-folder-control"><label class="sr" for="${id}">Filter by folder</label><select class="select" id="${id}" data-in="bookmarkFolder" data-searchable data-browse-first><option value="all" ${folderFilter === 'all' ? 'selected' : ''}>All folders</option><option value="root" ${folderFilter === 'root' ? 'selected' : ''}>No folder</option>${folders.map(folder => `<option value="${folder.id}" ${folderFilter === folder.id ? 'selected' : ''} translate="no">${esc(folderPath(folder))}</option>`).join('')}</select></div>`;
  const sortControl = `<label class="field" translate="no">${kc('Sort', 'Сортировка')}<select class="select" data-in="bookmarkArchiveSort"><option value="updated" ${archiveFilters.sort === 'updated' ? 'selected' : ''}>${kc('Recently updated', 'Недавно обновлённые')}</option><option value="captured" ${archiveFilters.sort === 'captured' ? 'selected' : ''}>${kc('Recently captured', 'Недавно архивированные')}</option></select></label>`;
  const viewControls = `<p class="hint" translate="no">${kc('Saved for this folder on this device.', 'Вид папки сохраняется на этом устройстве.')}</p>${[
    ['grid', 'layout-grid', kc('Cards', 'Карточки')],
    ['list', 'list', kc('List', 'Список')],
    ['compact', 'align-justify', kc('Compact', 'Компактный')],
  ]
    .map(
      ([value, icon, label]) =>
        `<button class="btn btn-ghost" data-a="setBookmarkLayout" data-value="${value}" aria-pressed="${layout === value}" translate="no">${ic(icon, 16)}${label}${layout === value ? ic('check', 14) : ''}</button>`,
    )
    .join('')}`;
  return `<div class="bookmarks-page bookmark-library layout-catalog" data-selecting="${Boolean(S.ui.bookmarkSelecting)}">
${collectionHeader(`<div><h1>Bookmarks</h1><p class="page-description">Shared links, references, and useful resources for the team.</p></div><div class="row acts">${pageIntroduction('Shared links, references, and useful resources for the team.')}${readOnly ? '' : `<details class="ui-menu bookmark-head-more" ${disclosureAttributes('bookmark-head:more')}><summary class="ibtn" aria-label="${kc('More actions', 'Другие действия')}">${ic('ellipsis', 16)}</summary><div><button data-a="webCaptureHelp">${kc('Web capture', 'Сбор из браузера')}</button></div></details><button class="btn btn-secondary bookmark-capture-wide" data-a="webCaptureHelp" aria-label="${kc('Web capture', 'Сбор из браузера')}" translate="no">${ic('globe', 14)}<span class="hide-m">${kc('Web capture', 'Сбор из браузера')}</span></button><button class="btn btn-primary" data-a="newBookmark" aria-label="Add bookmark" title="Add bookmark">${ic('bookmark-plus', 16)}<span class="hide-m">Add bookmark</span></button>`}</div>`, 'bookmarks-head compact-page-head')}
    ${links.length ? `<section class="bookmark-summary" aria-label="Bookmark summary"><span>${links.filter(link => !link.is_archived).length} active</span><span>${unread} unread</span><span translate="no">${uiCount(folders.length, 'folder')}</span></section>` : ''}
    ${
      readOnly
        ? ''
        : bookmarkDrafts()
            .filter(({ id }) => !id || links.some(link => link.id === id))
            .map(
              ({ id, draft }) =>
                `<div class="bookmark-draft-row" translate="no"><small hidden>${kc('Draft saved', 'Черновик сохранён')}</small><button class="btn btn-ghost" data-a="resumeBookmarkDraft" data-id="${esc(id)}"><span class="trunc">${kc('Resume draft', 'Продолжить черновик')} · ${esc(safeUrl(draft.url)?.hostname || draft.title || kc('New bookmark', 'Новая закладка'))}</span></button><details class="ui-menu"><summary class="ibtn" aria-label="${kc('Draft actions', 'Действия с черновиком')}">${ic('more-horizontal', 16)}</summary><div><button class="btn btn-ghost" data-a="discardBookmarkDraft" data-id="${esc(id)}">${kc('Delete draft', 'Удалить черновик')}</button></div></details></div>`,
            )
            .join('')
    }

    ${
      links.length || filtersApplied || query || folders.length
        ? `<div class="bookmark-scope-row"><div class="seg bookmark-search-scope" role="group" aria-label="${kc('Search in', 'Область поиска')}" translate="no">
      <button type="button" class="on" data-a="searchBookmarkCatalog" aria-pressed="true">${kc('Bookmarks', 'Закладки')}</button>
      <button type="button" data-a="searchBookmarkArchives" id="bookmark-search-saved" ${globalThis.SmenaSession ? 'aria-pressed="false"' : 'aria-haspopup="dialog"'} >${kc('Saved copies', 'Сохранённые копии')}</button>
    </div>${!readOnly && filtered.length && !S.ui.bookmarkSelecting ? `<button class="btn btn-secondary btn-sm bookmark-select-trigger" data-a="startBookmarkSelection" aria-label="${kc('Select', 'Выбрать')}" title="${kc('Select', 'Выбрать')}" translate="no">${ic('list-checks', 16)}<span>${kc('Select', 'Выбрать')}</span></button>` : ''}</div>
    ${collectionToolbar(
      `
      <div class="inwrap bookmark-search">${ic('search', 14)}<input class="input" id="bookmark-search" data-in="bookmarkQuery" value="${esc(S.ui.bookmarkQuery || '')}" placeholder="Search bookmarks, tags, and URLs" aria-label="Search bookmarks" style="padding-right:44px">${query ? `<button class="ibtn search-clear" data-a="clearSearchInput" data-input="bookmark-search" aria-label="Clear search">${ic('x', 16)}</button>` : ''}</div>
      <div class="bookmark-wide-control">${folderControl('bookmark-folder-filter')}</div>
      <details class="ui-menu bookmark-view-menu" data-anchor-end ${disclosureAttributes('bookmark:view')}><summary class="btn btn-secondary" aria-label="${kc('Bookmark view', 'Вид закладок')}" title="${kc('Bookmark view', 'Вид закладок')}">${ic('layout-grid', 15)}<span class="bookmark-view-label" translate="no">${kc('View', 'Вид')}</span></summary><div>${viewControls}${sortControl}</div></details>
      ${collectionOptions(
        `
      <div class="bookmark-compact-controls">${folderControl('bookmark-folder-filter-compact')}</div>
      <label class="field" translate="no">${kc('Saved page', 'Сохранённая страница')}<select class="select" data-in="bookmarkArchiveFilter">${[
        ['all', kc('All', 'Все')],
        ['none', kc('No saved copy', 'Нет копии')],
        ['html', kc('HTML archive', 'HTML-архив')],
        ['text', kc('Text copy', 'Текстовая копия')],
        ['incomplete', kc('Missing resources', 'Неполное оформление')],
      ]
        .map(([v, label]) => `<option value="${v}" ${archiveFilters.archive === v ? 'selected' : ''}>${label}</option>`)
        .join(
          '',
        )}</select></label><label class="field" translate="no">${kc('Captured since', 'Архивировано с даты')}<input class="input" type="date" data-in="bookmarkCapturedAfter" value="${esc(archiveFilters.capturedAfter)}"></label>
      ${segmentedControl({
        label: 'Bookmark status',
        key: 'bookmarkScope',
        value: scope,
        items: [
          ['active', 'Active'],
          ['archived', 'Archived'],
        ],
      })}${readOnly ? '' : `<button class="btn btn-secondary" data-a="newBookmarkFolder">${ic('folder-plus', 14)}New folder</button>`}`,
        {
          key: 'bookmarks',
          label: 'Filters',
          active: filtersApplied,
        },
      )}
    `,
      'Bookmark filters and view',
      'bookmark-toolbar',
    )}
    <div class="collection-results-row bookmark-results-row${folderFilter === 'all' && !filtersApplied && !S.ui.bookmarkSelecting && page.total <= 60 ? ' root-only' : ''}">
    <nav class="bookmark-location" aria-label="${kc('Bookmark location', 'Расположение закладок')}" translate="no">${folderNavigation('bookmarks', folderFilter === 'all' ? null : { folder: folderIndex.get(folderFilter)?.parentId || 'all' })}${folderFilter === 'all' ? `<strong>${kc('All bookmarks', 'Все закладки')}</strong>` : `<button class="btn btn-ghost btn-sm" data-a="collectionFolderUp" data-kind="bookmarks" data-folder="all">${kc('All bookmarks', 'Все закладки')}</button><span aria-hidden="true">/</span>${bookmarkCrumbs}`}</nav>
    ${!readOnly && filtered.length ? (S.ui.bookmarkSelecting ? `<div class="bookmark-bulk row" style="flex-wrap:wrap;gap:8px"><label class="row"><input type="checkbox" data-in="bookmarkSelectPage" ${filtered.every(item => S.ui.bookmarkSelection?.includes(item.id)) ? 'checked' : ''}>${kc('Select page', 'Выбрать страницу')}</label><span role="status">${kc('Selected: ', 'Выбрано: ')}${S.ui.bookmarkSelection?.length || 0}</span><button class="btn btn-secondary" data-a="bookmarkBatch" ${!S.ui.bookmarkSelection?.length ? 'disabled' : ''}>${kc('Actions', 'Действия')}</button><button class="btn btn-ghost" data-a="clearBookmarkSelection">${kc('Done', 'Готово')}</button></div>` : '') : ''}
    ${filtered.length && page.total > 60 ? `<span class="hint num bookmark-result-count" role="status">${page.page * 60 + 1}–${page.page * 60 + filtered.length} / ${page.total}</span>` : ''}
    ${filtersApplied && (filtered.length || !filteredEmpty) ? `<button class="btn btn-ghost btn-sm" data-a="resetBookmarkFilters" translate="no">${kc('Reset filters', 'Сбросить фильтры')}</button>` : ''}
    </div>
    ${S.ui.bookmarkSelectionNotice ? `<p class="hint" role="status">${kc('Selection cleared because the view changed.', 'Выбор снят после изменения представления.')}</p>` : ''}`
        : ''
    }
    ${
      filtered.length
        ? `<div class="bookmark-grid ${layout === 'list' ? 'is-list' : layout === 'compact' ? 'is-compact' : ''}">${filtered.map(link => bookmarkCard(link, folders, readOnly)).join('')}</div>${paginationHtml(page, 'bookmarks')}`
        : empty(
            'bookmark-x',
            filteredEmpty
              ? kc('No matching bookmarks', 'Закладки не найдены')
              : scope === 'archived'
                ? 'No archived bookmarks'
                : readOnly
                  ? 'No bookmarks found'
                  : kc('Save your first link', 'Сохраните первую ссылку'),
            filteredEmpty
              ? query
                ? kc(`No results for “${query}”.`, `По запросу «${query}» ничего не найдено.`)
                : kc('Change the search or reset the filters.', 'Измените запрос или сбросьте фильтры.')
              : scope === 'archived'
                ? kc('Archived bookmarks will appear here.', 'Здесь появятся закладки, перенесённые в архив.')
                : readOnly
                  ? 'An editor can add the first shared bookmark.'
                  : kc('Paste a URL to preview it before saving.', 'Вставьте адрес страницы и проверьте описание перед сохранением.'),
            (filteredEmpty
              ? `<button class="btn btn-secondary" data-a="resetBookmarkFilters" translate="no">${kc('Reset filters', 'Сбросить фильтры')}</button>`
              : readOnly || scope === 'archived'
                ? ''
                : `<button class="btn btn-primary" data-a="newBookmark" translate="no">${kc('Paste a link', 'Вставить ссылку')}</button>`) +
              (query
                ? `<button class="btn btn-secondary" data-a="searchBookmarkArchives" translate="no">${ic('search', 16)}${kc('Search saved pages', 'Поиск по сохранённым страницам')}</button>`
                : ''),
          )
    }
  </div>`;
}
