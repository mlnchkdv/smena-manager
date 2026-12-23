import { trashLocation, trashRestorePlan } from '../shared/trash-recovery.js';
import { listWindow } from '../shared/list-window.js';
import { paginationHtml } from '../ui/pagination.js';
import { t, isRussian } from '../core/i18n.js';
import { readLayoutPreference, writeLayoutPreference } from '../core/view-layout-preferences.js';
import { A, IN } from '../actions/actions.js';
import { render } from '../shell/render.js';
const archiveCategories = ['overview', 'tasks', 'projects', 'trash'];
A.archiveCategory = el => {
  if (!archiveCategories.includes(el.dataset.category)) return;
  writeLayoutPreference('archive-category', el.dataset.category);
  render();
};
IN.archiveKind = el => A.archiveCategory({ dataset: { category: el.value } });
/* ---------- archive ---------- */
import { ago, esc } from '../core/utils.js';
import { ic } from '../core/icons.js';
import { projectStatus } from '../core/constants.js';
import { D, S, canSee, proj } from '../core/store.js';
import { empty, pIcon, stIcon } from '../ui/helpers.js';
import { actionLabel } from '../ui/action-label.js';
import { disclosureAttributes } from '../ui/disclosure.js';

export function pageArchive() {
  const stored = readLayoutPreference('archive-category', 'overview');
  const tab = archiveCategories.includes(stored) ? stored : 'overview';
  const ts = D()
    .tasks.filter(t => t.archived && canSee(proj(t.project)) && !proj(t.project)?.archived)
    .sort((a, b) => (b.archivedAt || 0) - (a.archivedAt || 0));
  const ps = D().projects.filter(p => p.archived);
  const trash = [...(D().trash || [])].sort((a, b) => Number(b.deletedAt || 0) - Number(a.deletedAt || 0));
  const query = String(S.ui.trashQuery || '').toLocaleLowerCase();
  const context = S.ui.trashContext || '';
  const filtered = trash.filter(
    item =>
      (!S.ui.trashKind || item.kind === S.ui.trashKind) &&
      (!context || trashLocation(item, D()) === context) &&
      (!S.ui.trashPeriod || Date.now() - Number(item.deletedAt || 0) <= Number(S.ui.trashPeriod) * 86400000) &&
      (!query || `${item.name} ${trashLocation(item, D())}`.toLocaleLowerCase().includes(query)),
  );
  const pageKey = `trash:${query}:${S.ui.trashKind || ''}:${context}:${S.ui.trashPeriod || ''}`;
  const page = listWindow(filtered, S.ui.listPages?.[pageKey], 50);
  const locations = [...new Set(trash.map(item => trashLocation(item, D())).filter(Boolean))].sort();
  const compactFilters = (document.querySelector('.main')?.clientWidth || innerWidth) <= 640;
  const filterCount = [S.ui.trashKind, context, S.ui.trashPeriod].filter(Boolean).length;
  const filters = `<div class="trash-filters"><input class="input" data-in="trashQuery" value="${esc(S.ui.trashQuery || '')}" placeholder="Search trash" aria-label="Search trash"><${compactFilters ? 'details' : 'div'} class="trash-filter-options${compactFilters ? ' ui-menu' : ' is-wide'}" ${compactFilters ? disclosureAttributes('trash-filters') : ''}>${compactFilters ? `<summary class="btn btn-secondary" aria-label="${isRussian() ? 'Фильтры корзины' : 'Trash filters'}" title="${isRussian() ? 'Фильтры корзины' : 'Trash filters'}">${ic('list-filter', 15)}${filterCount ? `<span class="badge accent">${filterCount}</span>` : ''}</summary>` : ''}<div><select class="select" data-in="trashFilter" data-field="trashKind" aria-label="Material type"><option value="">All types</option>${['task', 'project', 'note', 'bookmark', 'file'].map(kind => `<option value="${kind}" ${S.ui.trashKind === kind ? 'selected' : ''}>${t({ task: 'Task', project: 'Project', note: 'Note', bookmark: 'Bookmark', file: 'File' }[kind])}</option>`).join('')}</select><select class="select" data-in="trashFilter" data-field="trashContext" aria-label="Original location"><option value="">All locations</option>${locations.map(path => `<option value="${esc(path)}" ${context === path ? 'selected' : ''} translate="no">${esc(path)}</option>`).join('')}</select><select class="select" data-in="trashFilter" data-field="trashPeriod" aria-label="Deleted during"><option value="">Any date</option><option value="7" ${S.ui.trashPeriod === '7' ? 'selected' : ''}>Last 7 days</option><option value="30" ${S.ui.trashPeriod === '30' ? 'selected' : ''}>Last 30 days</option></select></div></${compactFilters ? 'details' : 'div'}></div><p class="hint num" role="status">${page.total} / ${trash.length}</p>`;
  const row = (lead, title, sub, when, restoreAct, delAct, id, canRestore = true) =>
    `<article class="mini archive-item" aria-label="${esc(title)}"><span class="archive-item-icon">${lead}</span><div class="grow archive-item-copy"><div class="trunc archive-item-title" translate="no">${esc(title)}</div><div class="faint trunc archive-item-context">${sub}</div></div><span class="faint archive-item-date">${when}</span><div class="archive-item-actions"><button class="btn btn-secondary btn-sm" data-a="${restoreAct}" data-id="${esc(id)}" ${canRestore ? '' : 'disabled'} aria-label="${actionLabel('Restore', title, id)}">${ic('rotate-ccw', 13)}Restore</button><button class="ibtn ibtn-sm" data-a="${delAct}" data-id="${esc(id)}" data-tip="Delete permanently" aria-label="${actionLabel('Delete permanently', title, id)}" style="color:var(--red)">${ic('trash-2', 15)}</button></div></article>`;
  const trashNames = { task: 'Task', project: 'Project', note: 'Note', bookmark: 'Bookmark', file: 'File' };
  const restorePlan = item => trashRestorePlan(item, D(), D().me, S.ui.currentUser?.role);
  const restoreTarget = plan => {
    if (plan.error) return `<span class="hint">${esc(t(plan.error))}</span>`;
    const target = plan.target || t('No folder');
    return `<span class="archive-restore-target" title="${esc(target)}">${t('Destination')} · <span translate="no">${esc(target)}</span></span>`;
  };
  const bookmarkBatch = tab === 'trash' ? page.items.filter(item => item.kind === 'bookmark' && !restorePlan(item).error) : [];
  const restoreBookmarks =
    bookmarkBatch.length > 1
      ? `<button class="btn btn-secondary archive-bookmark-batch" data-a="restoreTrashBookmarks" data-ids="${esc(JSON.stringify(bookmarkBatch.map(item => item.id)))}" translate="no">${ic('rotate-ccw', 15)}${isRussian() ? 'Восстановить закладки на странице' : 'Restore bookmarks on this page'} (${bookmarkBatch.length})</button>`
      : '';
  const archivedRows = category =>
    category === 'tasks'
      ? ts
          .map(task =>
            row(
              stIcon(task.status, 15),
              task.title,
              `<span class="mono">${esc(task.key)}</span> · ${esc(proj(task.project).name)}`,
              task.archivedAt ? ago(task.archivedAt) : t('Archived'),
              'restoreTask',
              'purgeTask',
              task.id,
            ),
          )
          .join('')
      : ps
          .map(p =>
            row(
              pIcon(p, '', 14),
              p.name,
              `${t('Tasks')} · ${D().tasks.filter(task => task.project === p.id).length} · ${esc(t(projectStatus(p.status).name))}`,
              p.archivedAt ? ago(p.archivedAt) : t('Archived'),
              'restoreProject',
              'delProject',
              p.id,
            ),
          )
          .join('');
  const body =
    tab === 'trash'
      ? page.total
        ? `<div class="panel" style="overflow:hidden">${page.items
            .map(item => {
              const plan = restorePlan(item);
              return row(
                ic(
                  item.kind === 'project'
                    ? 'folder-kanban'
                    : item.kind === 'file'
                      ? 'paperclip'
                      : item.kind === 'note'
                        ? 'file-text'
                        : item.kind === 'bookmark'
                          ? 'bookmark'
                          : 'circle-check',
                  15,
                ),
                item.name,
                `${t(trashNames[item.kind] || 'Item')} · ${restoreTarget(plan)}`,
                item.deletedAt ? 'Deleted ' + ago(item.deletedAt) : 'Deleted',
                'restoreTrash',
                'purgeTrash',
                item.id,
                !plan.error,
              );
            })
            .join('')}</div>`
        : `<div class="panel">${empty('trash-2', trash.length ? 'No matching items' : 'Trash is empty', trash.length ? 'Change the search or filters.' : isRussian() ? 'Здесь можно восстановить удалённые материалы до их окончательного удаления.' : 'Restore deleted items here before permanent deletion.', '')}</div>`
      : `<div class="panel">${
          ['tasks', 'projects']
            .filter(kind => tab === 'overview' || tab === kind)
            .map(archivedRows)
            .join('') ||
          empty(
            'archive',
            tab === 'tasks' ? 'No archived tasks' : tab === 'projects' ? 'No archived projects' : isRussian() ? 'Архив пуст' : 'Archive is empty',
            isRussian()
              ? 'Архив скрывает проекты и задачи из активных списков. Нажмите «Восстановить», чтобы вернуть их.'
              : 'Archived projects and tasks leave active lists. Choose Restore to return them.',
            '',
          )
        }</div>`;
  return `<div class="page archive-page" style="max-width:900px">
    <div class="ph"><div><h1>Archive</h1></div></div>
    <div class="tabs" style="margin-bottom:14px" role="tablist" aria-label="Archive">${[
      ['overview', 'Archive', ts.length + ps.length],
      ['trash', 'Trash', trash.length],
    ]
      .map(
        ([k, n, c]) =>
          `<button role="tab" aria-selected="${k === 'overview' ? tab !== 'trash' : tab === k}" class="tab ${(k === 'overview' ? tab !== 'trash' : tab === k) ? 'on' : ''}" data-a="archiveCategory" data-category="${k}">${n}<span class="cnt">${c}</span></button>`,
      )
      .join('')}</div>
    ${
      tab === 'trash'
        ? filters + restoreBookmarks
        : `<label class="archive-material-kind"><span>${t('Material type')}</span><select class="select" data-in="archiveKind">${[
            ['overview', 'All types'],
            ['tasks', 'Tasks'],
            ['projects', 'Projects'],
          ]
            .map(([key, name]) => `<option value="${key}" ${key === tab ? 'selected' : ''}>${t(name)}</option>`)
            .join('')}</select></label>`
    }${body}${tab === 'trash' ? paginationHtml(page, pageKey) : ''}
  </div>`;
}
