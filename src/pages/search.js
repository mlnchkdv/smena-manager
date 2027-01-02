import { knowledgePreferences, saveKnowledgePreferences } from '../core/knowledge-preferences.js';
import { researchSearchSummary } from '../ui/research-copy.js';
import { sourceSearchStatus, sourceSearchIncomplete } from '../ui/search-source-status.js';
/* ---------- SEARCH RESULTS ---------- */
import { ago, esc } from '../core/utils.js';
import { ic } from '../core/icons.js';
import { D, S, mem, proj, task } from '../core/store.js';
import { searchAll, clearWhiteboardSearch } from '../core/search.js';
import { FT, av, empty, pIcon, pStatus, stIcon } from '../ui/helpers.js';
import { knowledgeExcerpt } from '../shared/knowledge-search.js';
import { highlightKnowledge } from '../ui/knowledge-highlight.js';
import { searchCoverage } from '../shared/search-coverage.js';
import { fileCatalogInfo } from '../core/file-catalog-state.js';
import { folderTrail } from '../shared/knowledge-tools.js';
import { t, uiCount, isRussian } from '../core/i18n.js';
import { disclosureAttributes } from '../ui/disclosure.js';
import { materialLocation } from '../ui/material-location.js';
import { recentSearches, rememberSearch, clearSearchHistory } from '../core/search-history.js';
import { A, KEY } from '../actions/actions.js';
import { go, render } from '../shell/render.js';
A.openResearchSearchResult = el => go('project', { id: el.dataset.project, tab: 'research', researchId: el.dataset.id }, { materialSource: 'search' });
A.retryWhiteboardSearch = () => {
  clearWhiteboardSearch();
  render();
};
A.clearSearchHistory = () => {
  clearSearchHistory();
  render();
  document.getElementById('search-page-q')?.focus();
};
KEY.rememberSearch = () => {
  rememberSearch(S.ui.searchQ);
  render();
  document.getElementById('search-page-q')?.focus();
};
const hl = highlightKnowledge;

A.clearRecentNotes = () => {
  knowledgePreferences();
  S.ui.knowledgeRecent = [];
  saveKnowledgePreferences();
  render();
};
function recentNotes() {
  knowledgePreferences();
  const ids = new Set((S.ui.knowledgeRecent || []).slice(0, 50));
  const notes = new Map(
    D()
      .knowledgeNotes.filter(note => ids.has(note.id) && !note.is_archived && !note.archived)
      .map(note => [note.id, note]),
  );
  const shown = [...ids]
    .map(id => notes.get(id))
    .filter(Boolean)
    .slice(0, 3);
  return `<section class="search-recents"><button class="btn btn-ghost" data-a="go" data-r="favorites">${ic('star', 15)}Favorites</button>${shown.length ? `<h2 class="hint" translate="no">${isRussian() ? 'Недавние заметки' : 'Recent notes'}</h2>${shown.map(note => `<button class="btn btn-ghost" data-a="goKnowledgeNote" data-id="${esc(note.id)}"><span class="trunc" translate="no">${esc(note.title)}</span></button>`).join('')}<button class="btn btn-ghost" data-a="clearRecentNotes" translate="no">${isRussian() ? 'Очистить список заметок' : 'Clear recent notes'}</button>` : ''}</section>`;
}
export function pageSearch() {
  const inputQuery = String(S.ui.searchQ || '');
  const q = inputQuery.trim();
  const context = JSON.stringify([q.toLocaleLowerCase(), S.ui.workspaceRevision]);
  if (S.ui.searchPageContext !== context) S.ui.searchOffsets = {};
  S.ui.searchPageContext = context;
  const offsets = (S.ui.searchOffsets ||= {}),
    totals = {};
  const cat = S.ui.searchCat || 'all';
  const r = searchAll(q, { totals, offsets, category: cat });
  const demandFiles = fileCatalogInfo()?.mode === 'demand' && !r.filesComplete;
  const folderMap = new Map(D().knowledgeFolders.map(folder => [folder.id, folder]));

  const cats = [
    ['all', 'All'],
    ['tasks', 'Tasks'],
    ['projects', 'Projects'],
    ['people', 'People'],
    ['files', 'Files'],
    ['comments', 'Comments'],
    ['knowledge', 'Knowledge base'],
    ['bookmarks', 'Bookmarks'],
    ['whiteboards', 'Whiteboards'],
    ['research', 'Research records'],
  ];
  const coverage = searchCoverage({
    category: cat,
    totals,
    demandFiles,
    whiteboardStatus: r.whiteboardStatus,
    knowledgeStatus: r.knowledgeStatus,
    researchStatus: r.researchStatus,
    locale: isRussian() ? 'ru' : 'en',
  });
  const categoryCount = key => (cat !== 'all' && cat !== key ? '…' : coverage.categoryLabel(key));
  const visibleTotal = coverage.count;
  const fileScopePending = isRussian() ? 'Полный каталог файлов ещё не проверен.' : 'The complete file catalog has not been searched yet.';
  const pager = k =>
    totals[k] > 30
      ? `<nav class="row" aria-label="Pagination"><button class="btn btn-secondary btn-sm" data-a="searchPage" data-key="${k}" data-offset="${offsets[k] - 30}" ${!offsets[k] ? 'disabled' : ''}>Previous</button><span class="hint num">${offsets[k] + 1}–${offsets[k] + r[k].length} / ${totals[k]}</span><button class="btn btn-secondary btn-sm" data-a="searchPage" data-key="${k}" data-offset="${offsets[k] + 30}" ${offsets[k] + 30 >= totals[k] ? 'disabled' : ''}>Next</button></nav>`
      : '';
  const sec = (k, title, html) =>
    (cat === 'all' || cat === k) && r[k].length
      ? `<section style="margin-bottom:22px" data-search-category="${k}"><div class="eyebrow" style="margin-bottom:6px"><span>${title}</span> · ${k === 'files' && demandFiles ? esc(categoryCount(k)) : totals[k]}</div><div class="panel" style="overflow:hidden">${html}</div>${pager(k)}</section>`
      : '';
  return `<div class="page search-page" style="max-width:860px">
    <h1 class="search-page-title">Search</h1>
    ${q ? `<p class="hint search-result-status" role="status" translate="no">${esc(coverage.partial ? coverage.countLabel : uiCount(visibleTotal, 'result'))}${coverage.filesIncomplete ? ' · ' + fileScopePending : ''}</p>` : ''}
    <div class="inwrap search-input-wrap" style="margin-bottom:14px">${ic('search', 16)}<input class="input input-lg" id="search-page-q" data-in="searchQ" data-key-enter="rememberSearch" placeholder="${isRussian() ? 'Что найти?' : 'What are you looking for?'}" value="${esc(inputQuery)}" style="padding-left:34px;padding-right:44px;font-size:16px" aria-label="Search">${inputQuery ? `<button class="ibtn search-clear" data-a="clearSearchInput" data-input="search-page-q" aria-label="Clear search">${ic('x', 16)}</button>` : ''}</div>
    <div class="search-navigation"><div class="tabs search-category-tabs" role="group" aria-label="Search categories">${cats.map(([k, n]) => `<button class="tab ${cat === k ? 'on' : ''}" aria-pressed="${cat === k}" data-a="set" data-k="searchCat" data-v="${k}">${n}${q ? `<span class="cnt">${categoryCount(k)}</span>` : ''}</button>`).join('')}</div>
    <div class="search-category-picker"><label class="sr" for="search-category">Search categories</label><select class="select" id="search-category" data-in="searchCategory" aria-label="Search categories">${cats.map(([k, n]) => `<option value="${k}" ${cat === k ? 'selected' : ''} translate="no">${esc(t(n))}${q ? ' · ' + categoryCount(k) : ''}</option>`).join('')}</select></div>
    ${q ? `<details class="ui-menu search-tools" ${disclosureAttributes('search:tools')}><summary id="search-tools-summary" aria-label="Search tools" title="Search tools">${ic('ellipsis', 18)}</summary><div class="ui-menu-content"><button class="btn btn-ghost btn-sm" data-a="searchInGraph">Search in graph</button><p class="hint">Search results are paged. File results continue in Files.</p></div></details>` : ''}</div>
    ${q ? sourceSearchStatus(r, cat) : recentNotes()}
${q && (cat === 'all' || cat === 'bookmarks') ? `<button class="btn btn-ghost btn-sm" data-a="searchBookmarkArchives" data-from-search="true" translate="no">${ic('archive', 16)}${isRussian() ? 'Искать также в архивах страниц' : 'Include saved page archives'}</button>` : ''}
    ${
      !q && !recentSearches().length
        ? `<p class="hint" translate="no">${isRussian() ? 'Например, введите название проекта или имя файла.' : 'Try a project name or a filename.'}</p>`
        : !q
          ? `<div class="row" style="gap:6px;flex-wrap:wrap"><span class="faint" style="font-size:12.5px">Recent:</span>${recentSearches()
              .map(s => `<button class="badge" data-a="setSearch" data-q="${esc(s)}" translate="no">${ic('history', 11)}${esc(s)}</button>`)
              .join(
                '',
              )}${recentSearches().length ? '<button class="btn btn-ghost btn-sm" data-a="clearSearchHistory">Clear search history</button>' : ''}</div><p class="hint">Search history is private to your account on this device.</p>`
          : visibleTotal
            ? sec(
                'tasks',
                'Tasks',
                r.tasks
                  .map(
                    t =>
                      `<button class="mini search-material-row" data-a="openTask" data-id="${esc(t.id)}">${stIcon(t.status)}<span class="col min0 grow" translate="no"><span class="tt">${hl(t.title, q)}</span><small class="faint">${esc(t.key)} · ${esc(proj(t.project)?.name || '')}</small></span>${av(t.assignee, 'sm', false)}</button>`,
                  )
                  .join(''),
              ) +
              sec(
                'projects',
                'Projects',
                r.projects
                  .map(
                    p =>
                      `<div class="mini" data-a="go" data-r="project" data-id="${p.id}">${pIcon(p, '', 13)}<span class="tt" translate="no">${hl(p.name, q)} <span class="faint" style="font-size:12px">${p.desc ? `— ${esc(p.desc.slice(0, 70))}${p.desc.length > 70 ? '…' : ''}` : ''}</span></span>${pStatus(p.status)}</div>`,
                  )
                  .join(''),
              ) +
              sec(
                'people',
                'People',
                r.people
                  .map(
                    m =>
                      `<div class="mini" data-a="go" data-r="member" data-id="${m.id}">${av(m.id, 'md', false)}<span class="tt" translate="no">${hl(m.name, q)} <span class="faint" style="font-size:12px">${esc(m.title)}</span></span><span class="faint" style="font-size:12px" translate="no">${esc(m.email)}</span></div>`,
                  )
                  .join(''),
              ) +
              sec(
                'files',
                'Files',
                r.files
                  .map(f => {
                    const meta = FT[f.type] || FT.other;
                    const project = proj(f.project);
                    return `<button class="mini search-material-row" data-a="previewFile" data-id="${esc(f.id)}"><span class="ftype" style="--c:${meta.c}">${ic(meta.i, 14)}</span><span class="col min0 grow"><span class="tt" translate="no">${hl(f.name, q)}</span><small class="faint"><span>${t(meta.n)}</span>${project ? ` · <span translate="no">${esc(project.name)}</span>` : ''}${f.size ? ` · ${esc(f.size)}` : ''}</small></span></button>`;
                  })
                  .join(''),
              ) +
              sec(
                'comments',
                'Comments',
                r.comments
                  .map(
                    c =>
                      `<div class="mini" style="align-items:flex-start;padding-top:10px;padding-bottom:10px" data-a="openTask" data-id="${c.task}">${av(c.by, 'sm')}<div class="grow" style="min-width:0"><div style="font-size:12px" class="muted"><b style="color:var(--text);font-weight:500" ${mem(c.by) ? 'translate="no"' : ''}>${esc(mem(c.by)?.name || 'Unknown member')}</b> · <span translate="no">${esc(task(c.task)?.title || '')}</span> · ${ago(c.at)}</div><div style="font-size:13px" translate="no">${hl(c.text, q)}</div></div></div>`,
                  )
                  .join(''),
              ) +
              sec(
                'knowledge',
                'Knowledge base',
                r.knowledge
                  .map(
                    note =>
                      `<div class="mini search-note-result"><button class="search-note-open" data-a="goKnowledgeNote" data-id="${note.id}">${ic('file-text', 15)}<span class="tt"><span ${note.title ? 'translate="no"' : ''}>${highlightKnowledge(note.title || 'Untitled note', q)}</span> <span class="faint" style="font-size:12px" translate="no">— ${highlightKnowledge(knowledgeExcerpt(note, q, 120), q)}</span></span></button><div class="search-result-location">${
                        note.folderId && folderMap.has(note.folderId)
                          ? materialLocation(
                              folderTrail(note.folderId, folderMap)
                                .map(folder => folder.name)
                                .join(' / '),
                              `search:${note.id}`,
                            )
                          : `<span>${t('No folder')}</span>`
                      }</div></div>`,
                  )
                  .join(''),
              ) +
              sec(
                'whiteboards',
                'Whiteboards',
                (r.whiteboards || [])
                  .map(
                    board =>
                      `<button class="mini" data-a="openRelatedEntity" data-key="whiteboard:${esc(board.id)}">${ic('panels-top-left', 15)}<span class="tt" translate="no">${hl(board.name, q)} <span class="faint">${esc(t('Whiteboards'))} · ${esc(D().projects.find(p => p.id === board.project)?.name || t('Workspace'))}</span><span class="faint">${hl(board.desc.slice(0, 90), q)}</span></span></button>`,
                  )
                  .join(''),
              ) +
              sec(
                'research',
                'Research records',
                r.research
                  .map(
                    record =>
                      `<button class="mini" data-a="openResearchSearchResult" data-project="${esc(record.projectId)}" data-id="${esc(record.id)}">${ic('flask-conical', 15)}<span class="tt" translate="no">${hl(record.title, q)}</span><span class="faint" translate="no">${esc(researchSearchSummary(record))}</span></button>`,
                  )
                  .join(''),
              ) +
              sec(
                'bookmarks',
                'Bookmarks',
                r.bookmarks
                  .map(link => {
                    let host = link.site_name || '';
                    try {
                      host ||= new URL(link.url).hostname.replace(/^www\./, '');
                    } catch {
                      host ||= link.url;
                    }
                    return `<div class="mini" data-a="goBookmark" data-id="${link.id}">${ic('bookmark', 15)}<span class="tt" translate="no">${hl(link.title || host, q)} <span class="faint" style="font-size:12px">— ${hl((link.description || link.url || '').slice(0, 90), q)}</span></span><span class="faint" style="font-size:12px" translate="no">${esc(host)}</span></div>`;
                  })
                  .join(''),
              )
            : sourceSearchIncomplete(r, cat) && r.fileStatus && ['all', 'files'].includes(cat)
              ? `<div class="panel">${empty('search-x', isRussian() ? 'Поиск файлов не завершён' : 'File search is incomplete', isRussian() ? 'Проверьте статус источника выше.' : 'Check the source status above.')}</div>`
              : r.whiteboardStatus && ['all', 'whiteboards'].includes(cat)
                ? ''
                : sourceSearchIncomplete(r, cat)
                  ? ''
                  : `<div class="panel">${empty('search-x', demandFiles && cat === 'files' ? 'Search file catalog' : demandFiles && cat === 'all' ? 'No matches in loaded results' : 'No results found', demandFiles && ['all', 'files'].includes(cat) ? 'No matches in loaded results' : 'Try another category or a broader search term.', `<button class="btn btn-secondary btn-sm" data-a="setSearch" data-q="">Clear search</button>`)}</div>`
    }
  </div>`;
}
