import { isFavorite } from '../core/favorites.js';
/* ---------------- CONTEXT MENUS ---------------- */
import { ic } from '../core/icons.js';
import { ST } from '../core/constants.js';
import { D, S, mem, proj, task, visibleProjects } from '../core/store.js';
import { canEditFile, canRemoveFile } from '../shared/file-access.js';
import { canEditProject } from '../shared/project-access.js';
import { isRussian } from '../core/i18n.js';

export function ctxMenu(p) {
  const I = (act, icon, label, extra = '', r = '') =>
    `<button class="mi ${extra}" data-a="${act}" data-id="${p.id}" data-key="${p.key || ''}">${ic(icon, 15)}${label}${r ? `<span class="r">${r}</span>` : ''}</button>`;
  const sep = '<div class="msep"></div>';
  if (p.ctx === 'task') {
    const t = task(p.id);
    if (!t) return '';
    if (!canEditProject(proj(t.project), D().me, S.ui.currentUser?.role || 'viewer'))
      return (
        I('openTask', 'panel-right-open', 'Open') +
        I('toggleFavTask', 'star', isFavorite('task', t) ? 'Remove from favorites' : 'Add to favorites') +
        I('copyLink', 'link', 'Copy link')
      );
    return (
      I('openTask', 'panel-right-open', 'Open') +
      I('editTask', 'pencil', 'Edit', '', 'E') +
      I('toggleDone', t.status === 'done' ? 'rotate-ccw' : 'circle-check', t.status === 'done' ? 'Reopen' : 'Mark complete') +
      sep +
      I('ctxStatus', 'circle-dot', isRussian() ? 'Переместить в статус…' : 'Move to status…') +
      I('ctxAssign', 'user', 'Assign to…') +
      I('ctxPrio', 'signal-high', 'Priority…') +
      I('ctxMove', 'folder-input', 'Move to project…') +
      sep +
      I('toggleFavTask', 'star', isFavorite('task', t) ? 'Remove from favorites' : 'Add to favorites') +
      I('copyLink', 'link', 'Copy link') +
      I('dupTask', 'copy', 'Duplicate') +
      I('archiveTask', 'archive', 'Archive') +
      sep +
      I('delTask', 'trash-2', 'Delete', 'danger', 'Del')
    );
  }
  if (p.ctx === 'project') {
    const pr = proj(p.id);
    if (!pr) return '';
    return (
      I('openProject', 'arrow-up-right', 'Open') +
      I('toggleFavProj', 'star', isFavorite('project', pr) ? 'Remove from favorites' : 'Add to favorites') +
      I('editProject', 'pencil', 'Rename & edit') +
      I('openProjectWorkflow', 'workflow', 'Project process') +
      I('openProjectAutomations', 'zap', isRussian() ? 'Правила проекта' : 'Project rules') +
      I('share', 'share-2', 'Share') +
      I('copyLink', 'link', 'Copy link') +
      I('dupProject', 'copy', 'Duplicate') +
      sep +
      (visibleProjects().indexOf(pr) > 0 ? I('projUp', 'arrow-up', 'Move up in sidebar') : '') +
      (visibleProjects().indexOf(pr) < visibleProjects().length - 1 ? I('projDown', 'arrow-down', 'Move down in sidebar') : '') +
      sep +
      I('archiveProject', 'archive', pr.status === 'complete' ? 'Archive' : 'Archive project') +
      I('delProject', 'trash-2', 'Delete project', 'danger')
    );
  }
  if (p.ctx === 'column') {
    return (
      `<div class="mh">${ST[p.id].name}</div>` +
      I('colAdd', 'plus', 'Add task') +
      I('colCollapse', 'fold-horizontal', 'Collapse column') +
      (p.id !== 'done' ? I('colDoneAll', 'check-check', 'Mark all as done') : I('colArchive', 'archive', 'Archive completed')) +
      I('colSortPrio', 'arrow-down-wide-narrow', 'Sort by priority')
    );
  }
  if (p.ctx === 'member') {
    const m = mem(p.id);
    if (!m) return '';
    const canRm = S.ui.currentUser?.role === 'admin' && m.role !== 'Owner' && m.id !== D().me;
    return (
      I('viewProfile', 'user', 'View profile') +
      (S.ui.currentUser?.role === 'admin' ? I('editMemberProfile', 'pencil', 'Edit member profile') : '') +
      I('assignToMember', 'plus', 'Assign a task') +
      I('copyEmail', 'mail', 'Copy email') +
      (canRm
        ? I('ctxRole', 'shield', 'Change role…') +
          (m.status === 'invited' ? I('resendInvite', 'link', 'Copy sign-in link') : '') +
          sep +
          I(
            'toggleMemberAccess',
            m.status === 'deactivated' ? 'user-check' : 'user-x',
            m.status === 'deactivated' ? 'Reactivate access' : 'Deactivate access',
            m.status === 'deactivated' ? '' : 'danger',
          ) +
          (m.status === 'deactivated' || m.status === 'invited' ? I('removeMember', 'user-minus', 'Remove from workspace', 'danger') : '')
        : '')
    );
  }
  if (p.ctx === 'file') {
    const file = D().files.find(item => item.id === p.id);
    if (!file) return '';
    const writable = canEditFile(file, D(), S.ui.currentUser?.role);
    return (
      I('previewFile', 'eye', 'Preview') +
      (writable ? I('renameFile', 'pencil', 'Rename') : '') +
      (writable ? I('moveFileToFolder', 'folder-input', 'Move to folder') : '') +
      (writable && file.storageName ? I('publicFileLink', 'globe', isRussian() ? 'Публичная ссылка' : 'Public link') : '') +
      I('copyLink', 'link', 'Copy link') +
      (file.storageName ? I('downloadStoredFile', 'download', 'Download') : writable ? I('dupFile', 'copy', 'Duplicate') : '') +
      (canRemoveFile(file, D(), S.ui.currentUser?.role) ? sep + I('delFile', 'trash-2', 'Delete', 'danger') : '')
    );
  }
  if (p.ctx === 'savedview') {
    const view = D().savedViews.find(view => view.id === p.vid);
    if (!view || !canEditProject(proj(view.project), D().me, S.ui.currentUser?.role || 'viewer'))
      return `<button class="mi" disabled>${ic('lock', 15)}View only</button>`;
    return `<button class="mi" data-a="renameView" data-id="${p.vid}">${ic('pencil', 15)}Rename view</button><button class="mi danger" data-a="delView" data-id="${p.vid}">${ic('trash-2', 15)}Delete view</button>`;
  }
  return '';
}
