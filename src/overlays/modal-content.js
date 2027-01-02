import { pdfFindBar } from '../ui/pdf-find.js';
import { compactReaderTitle } from '../ui/compact-title.js';
import { isHtmlFile } from '../shared/file-preview-policy.js';
/* ---------------- MODALS ---------------- */
import { MOD, TODAY, ago, diffD, esc, fmtDate, parse } from '../core/utils.js';
import { ic } from '../core/icons.js';
import { LB, PR, ST } from '../core/constants.js';
import { D, S, mem, pColor, proj, task, teamsList } from '../core/store.js';
import { FT, av, fsize, lbl, pIcon, prPill, stPill } from '../ui/helpers.js';
import { projectAppearance } from '../ui/project-appearance.js';
import { memberProfileModal } from '../ui/member-profile.js';
import { ensureFilePreview } from '../core/file-preview.js';
import { render } from '../shell/render.js';
import { teamModal } from '../features/teams.js';
import { t as tr, templateText, isRussian, projectRuleConflictLabel } from '../core/i18n.js';
import { relationPicker, relationsPanel } from '../ui/relations.js';
import { countLabel } from '../shared/count-label.js';
import { knowledgeImportReview } from '../ui/knowledge-import-review.js';
import { knowledgeMovePicker } from '../ui/knowledge-move-picker.js';
// Registered by the lazy file feature before a file dialog can be opened.
import { fileModalRenderers, workspaceModalRenderers } from './modals.js';
import { disclosureAttributes } from '../ui/disclosure.js';
import { shortcut } from '../ui/shortcut.js';
import { TEMPLATES, SHORTCUTS } from './modal-data.js';
import { fileFolderPath } from '../shared/file-organization.js';
import { taskCycleControl } from '../ui/task-cycle.js';
import { canEditFile } from '../shared/file-access.js';
import { modalHeading } from '../shared/modal-heading.js';

export function modalHtml(m) {
  const H = (title, subtitle) => modalHeading({ title, subtitle, titleId: 'mt-' + m.type, closeIcon: ic('x', 16) });
  const wrap = (cls, inner) => `<div class="modal ${cls}" role="dialog" aria-modal="true" aria-labelledby="mt-${m.type}">${inner}</div>`;
  switch (m.type) {
    case 'researchForm':
    case 'researchCompare':
    case 'researchHistory':
    case 'researchLaunchInput':
      return wrap('md research-form-dialog', m.render(m, H));
    case 'publicLink':
      return wrap('md public-link-dialog', m.render(m, H));
    case 'projectWorkflow':
      return wrap('md project-workflow-dialog', m.render(m, H));
    case 'projectAutomations':
      return wrap('md project-automations-dialog', m.render(m, H));
    case 'uploadQueue':
      return wrap('md', fileModalRenderers.uploadQueue(m, H));
    case 'uploadReview':
      return wrap('md', fileModalRenderers.uploadReview(m, H));
    case 'sidebarCustomize':
      return wrap('md sidebar-customize-dialog', m.render(m, H));
    case 'whiteboardTool':
      return wrap('md whiteboard-tool-dialog', m.render(m, H));
    case 'bookmarkForm':
      return wrap('md bookmark-editor', workspaceModalRenderers.bookmarkForm(m, H));
    case 'bookmarkConnections':
      return wrap('md bookmark-connections-dialog', m.render(m, H));
    case 'bookmarkViewer':
    case 'bookmarkArchiveSearch':
      return wrap('lg bookmark-viewer-dialog', m.render(m, H));
    case 'accessEvents':
      return wrap('md', m.render(m, H));
    case 'activityPreset':
      return wrap('sm', m.render(m, H));
    case 'whiteboardReader':
      return wrap('md whiteboard-tool-dialog', m.render(m, H));
    case 'knowledgeTool':
      return wrap('md knowledge-tool-dialog', m.render(m, H));
    case 'workspaceCreate':
      return wrap('sm workspace-create-dialog', workspaceModalRenderers.create(m, H));
    case 'workspaceLeave':
      return wrap('sm workspace-leave-dialog', workspaceModalRenderers.leave(m, H));
    case 'workspaceOpening':
      return wrap('sm', workspaceModalRenderers.opening(m));
    case 'fileFolderForm':
      return wrap('sm', fileModalRenderers.fileFolderForm(m, H));
    case 'fileMove':
      return wrap('file-move-dialog', fileModalRenderers.fileMove(m, H));
    case 'knowledgeMove':
      return wrap('knowledge-move-dialog', H('Move notes', 'Choose a destination, then confirm the move.') + knowledgeMovePicker(m));
    case 'relations':
      return wrap('md', relationPicker(m).replace('<h2>', '<h2 id="mt-relations">'));
    case 'syncRecovery': {
      const recovery = S.ui.syncRecovery;
      if (!recovery || recovery.owner !== S.ui.currentUser?.id) return '';
      const preview = value => esc(JSON.stringify(value || {}, null, 2).slice(0, 12000));
      return wrap(
        '',
        `${H('Review synchronization conflict', 'Download your local copy before choosing the server version.')}
        <div class="modal-b">${recovery.reason === 'workflow' ? `<p class="alert warn">${esc(projectRuleConflictLabel(recovery.rejectedCode))}</p>` : `<p>${esc(recovery.scope)} · ${tr('Conflicting fields')}: ${esc((recovery.conflicts || []).slice(0, 20).join(', '))}</p>`}
        <details ${recovery.reason === 'workflow' ? '' : 'open'}><summary>Local version</summary><pre translate="no" style="max-height:200px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere">${preview(recovery.data)}</pre></details>
        <details><summary>Server version</summary><pre translate="no" style="max-height:200px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere">${recovery.remote ? preview(recovery.remote) : tr('The latest server version will be fetched before applying.')}</pre></details>
        <p class="hint">The preview is limited. The download contains the complete recovery copy.</p></div>
        <div class="modal-f"><button class="btn btn-secondary" data-a="downloadSyncRecovery">Download local copy</button><span class="sp"></span><button class="btn btn-secondary" data-a="closeModal">Cancel</button><button class="btn btn-primary" data-a="reloadWorkspaceVersion">Load server version</button></div>`,
      );
    }
    case 'portableImport': {
      const preview = S.ui.importPreview;
      const { counts, report } = preview.result;
      const invalidFiles = preview.entries?.filter(entry => entry.error).length || 0;
      const noteCount = countLabel(counts.notes, 'note', isRussian() ? 'ru' : 'en');
      const importNotes = isRussian() ? 'Импортировать ' + noteCount.replace(/заметка$/, 'заметку') : 'Import ' + noteCount;
      const canImport = ['notes', 'links', 'knowledgeFolders', 'linkFolders'].some(key => counts[key] > 0);
      return wrap(
        'knowledge-import-dialog',
        `${H('Import preview', 'Existing content is never replaced. A backup is created before importing.')}
        <div class="modal-b" aria-busy="${preview.busy}"><div class="grid2 knowledge-import-counts"><div>Notes: <b>${counts.notes}</b></div><div>Bookmarks: <b>${counts.links}</b></div><div>Skipped: <b>${counts.skipped}</b></div><div>Invalid: <b>${counts.invalid + invalidFiles}</b></div></div>
        ${knowledgeImportReview(preview, D().knowledgeFolders || [])}
        ${report.conflicts.some(item => item.kind === 'note') ? `<label class="field"><span class="label">Conflicting notes</span><select class="select" data-in="importConflictPolicy" ${preview.busy ? 'disabled' : ''}><option value="copy" ${preview.policy === 'copy' ? 'selected' : ''}>Keep both copies</option><option value="skip" ${preview.policy === 'skip' ? 'selected' : ''}>Keep existing only</option></select></label>` : ''}
        ${
          report.conflicts.length
            ? `<div class="panel" style="padding:12px;max-height:180px;overflow:auto">${report.conflicts
                .slice(0, 20)
                .map(item => `<div class="trunc" translate="no">${esc(item.title || item.sourceId || '')}</div>`)
                .join('')}</div>`
            : ''
        }
        </div><div class="modal-f"><button class="btn btn-secondary" data-a="downloadImportReport">Download report</button><span class="sp"></span><button class="btn btn-secondary" data-a="closeModal" ${preview.busy ? 'disabled' : ''}>Cancel</button><button class="btn btn-primary" data-a="confirmPortableImport" ${preview.busy || !canImport ? 'disabled' : ''}>${preview.busy ? 'Importing notes…' : preview.entries ? importNotes : 'Import'}</button></div>`,
      );
    }
    case 'task':
      return wrap('', taskModal(m, H));
    case 'project':
      return wrap('', projectModal(m, H));
    case 'milestones':
      return wrap('', milestonesModal(m, H));
    case 'milestone':
      return wrap('sm', milestoneModal(m, H));
    case 'share':
      return wrap('project-share-dialog', shareModal(m, H));
    case 'invite':
      return wrap('', inviteModal(m, H));
    case 'memberProfile':
      return wrap('sm', memberProfileModal(m, H));
    case 'confirm':
      return wrap('sm', confirmModal(m, H));
    case 'prompt':
      return wrap(
        'sm',
        `${H(m.title)}<form class="modal-b" data-submit="promptSubmit"><div class="field"><label class="label" for="prompt-in">${esc(m.label)}</label><input class="input" id="prompt-in" value="${esc(m.value || '')}" autofocus></div></form><div class="modal-f"><span class="sp"></span><button class="btn btn-secondary" data-a="closeModal">Cancel</button><button class="btn btn-primary" data-a="promptSubmit">${esc(m.ok || 'Save')}</button></div>`,
      );
    case 'shortcuts':
      return wrap('lg', shortcutsModal(H));
    case 'team':
      return wrap('', teamModal(m, H));
    case 'filePreview': {
      const body = filePreviewModal(m, H);
      return wrap(
        m.preview?.kind === 'html'
          ? 'html-reader'
          : m.preview?.kind === 'pdf'
            ? 'pdf-document file-reader'
            : ['image', 'video', 'text'].includes(m.preview?.kind)
              ? 'lg file-reader'
              : 'lg',
        body,
      );
    }
    case 'saveView':
      return wrap(
        'sm',
        `${H('Save view', 'Save the current filters as a tab on this project.')}<form class="modal-b" data-submit="saveViewSubmit"><div class="field"><label class="label" for="sv-name">View name</label><input class="input" id="sv-name" placeholder="e.g. Design review queue" autofocus></div><div class="field"><label class="label" for="sv-type">Layout</label><select class="select" id="sv-type"><option value="list">List</option><option value="board">Board</option><option value="table">Table</option></select></div>${m.nf ? `<div class="hint">${m.nf} filter${m.nf > 1 ? 's' : ''} will be saved with this view.</div>` : '<div class="alert info">' + ic('info', 14) + '<span>No filters are active — the view will show all tasks. You can add filters after saving.</span></div>'}</form><div class="modal-f"><span class="sp"></span><button class="btn btn-secondary" data-a="closeModal">Cancel</button><button class="btn btn-primary" data-a="saveViewSubmit">Save view</button></div>`,
      );
  }
  return '';
}
export function formChip(pop, html, label, selectedLabel = label) {
  const accessibleName = selectedLabel == null ? '' : ` aria-label="${esc(tr(label))}: ${esc(selectedLabel)}"`;
  return `<button class="pillbtn bordered" data-a="pop" data-pop="${pop}" data-id="__form" ${pop === 'date' ? `data-field="${label}"` : ''}${accessibleName}>${html}</button>`;
}
export function taskModal(m, H) {
  const f = S.ui.form;
  const p = proj(f.project);
  const err = S.ui.errors.title;
  if (m.closing)
    return (
      H(isRussian() ? 'Сохранить черновик задачи?' : 'Keep this task draft?') +
      '<div class="modal-b" translate="no"><p>' +
      (isRussian() ? 'Черновик можно продолжить на этом устройстве.' : 'You can resume this draft on this device.') +
      '</p><button class="btn btn-primary" data-a="taskDraftContinue">' +
      (isRussian() ? 'Продолжить редактирование' : 'Continue editing') +
      '</button><button class="btn btn-secondary" data-a="taskDraftExit" data-choice="keep">' +
      (isRussian() ? 'Сохранить черновик' : 'Keep draft') +
      '</button><button class="btn btn-ghost danger" data-a="taskDraftExit" data-choice="discard">' +
      (isRussian() ? 'Удалить черновик' : 'Discard draft') +
      '</button></div>'
    );
  const cycleControl = taskCycleControl(f, true);
  return `${H(m.edit ? 'Edit task' : 'New task', m.edit ? `<span class="mono">${task(m.edit)?.key}</span>` : '')}
  <form class="modal-b" data-submit="submitTask" style="gap:12px">
    ${m.resume ? '<div role="status" class="hint" translate="no">' + (isRussian() ? 'Черновик восстановлен' : 'Draft restored') + '</div>' : ''}
    <div class="field"><label class="sr" for="f-title">Task name</label><input class="input input-lg ${err ? 'is-error' : ''}" id="f-title" data-in="form" data-f="title" value="${esc(f.title)}" placeholder="Task name" autofocus aria-invalid="${!!err}" ${err ? 'aria-describedby="f-title-err"' : ''} style="font-size:15px;font-weight:500">${err ? `<span class="err" id="f-title-err">${ic('circle-alert', 12)}${err}</span>` : ''}</div>
    ${f.whiteboardSource ? `<p class="hint" translate="no">${isRussian() ? 'Копия текста с обратной ссылкой на холст' : 'Text copy with a backlink to the canvas'}: ${esc(f.whiteboardSource.title)}</p>` : ''}
    <div class="field"><label class="sr" for="f-desc">Description</label><textarea class="textarea" id="f-desc" data-in="form" data-f="desc" placeholder="Add a description… (optional)" rows="3">${esc(f.desc)}</textarea></div>
    <div class="row" style="flex-wrap:wrap;gap:6px">
      ${formChip('project', `<span class="pdot" style="--c:${pColor(p)}"></span>${esc(p?.name || 'Project')}`, 'Project', p?.name || 'Project')}
      ${formChip('status', stPill(f.status), 'Status', tr(ST[f.status]?.name || f.status))}
      ${formChip('assignee', `<span class="sr">${esc(tr('Assignee'))}: </span><span aria-hidden="true">${av(f.assignee, 'sm', false)}</span>${esc(mem(f.assignee)?.name || 'Assignee')}`, 'Assignee', null)}
      ${formChip('priority', prPill(f.priority), 'Priority', tr(PR[f.priority]?.name || f.priority))}
      ${formChip('date', `${ic('calendar', 13)}${f.due ? 'Due ' + fmtDate(f.due) : 'Due date'}`, 'due', null)}
      ${formChip('date', `${ic('calendar-arrow-up', 13)}${f.start ? 'Starts ' + fmtDate(f.start) : 'Start date'}`, 'start', null)}
      ${formChip('labels', f.labels.length ? f.labels.map(lbl).join('') : `${ic('tag', 13)}Labels`, 'Labels', f.labels.length ? f.labels.map(id => LB[id]?.name || id).join(', ') : tr('No labels selected'))}
      ${formChip('recur', `${ic('repeat', 13)}${f.recur || 'Repeat'}`, 'Repeat', tr(f.recur || 'Does not repeat'))}
    </div>
    ${cycleControl ? `<label class="field"><span class="label">${tr('Cycle')}</span>${cycleControl}</label>` : ''}
    <div class="field"><span class="label">Subtasks</span>
      ${f.subtasks.map((s, i) => `<div class="subt" style="padding:0 4px">${ic('circle', 13)}<span class="s" translate="no">${esc(s.title)}</span><button type="button" class="ibtn ibtn-xs x" style="opacity:1" data-a="formRmSub" data-i="${i}" aria-label="Remove">${ic('x', 12)}</button></div>`).join('')}
      <div class="inwrap">${ic('plus', 14)}<input class="input" id="f-sub" data-in="form" data-f="pendingSub" value="${esc(f.pendingSub || '')}" data-key-enter="formAddSub" aria-label="Add subtask" placeholder="Add a subtask and press Enter"></div></div>
    <div class="field"><span class="label">Attachments</span>
      ${f.files.length ? `<div class="col" style="gap:4px">${f.files.map((x, i) => `<div class="upl" style="padding:6px 10px"><span class="ftype" style="--c:${FT[x.type].c};width:22px;height:22px">${ic(FT[x.type].i, 12)}</span><span class="grow trunc" translate="no">${esc(x.name)}</span><span class="faint" style="font-size:11.5px">${x.size}</span><button type="button" class="ibtn ibtn-xs" data-a="formRmFile" data-i="${i}" aria-label="Remove">${ic('x', 12)}</button></div>`).join('')}</div>` : ''}
      <label class="dropzone" style="padding:10px">${ic('paperclip', 14)}<span>Attach files</span><input type="file" multiple hidden data-in="formFiles"></label></div>
  </form>
  <div class="modal-f task-form-footer">${m.edit ? '' : `<label class="row task-create-more" style="gap:8px;font-size:12.5px;color:var(--text-2);cursor:pointer"><input type="checkbox" class="toggle" id="f-more" data-in="formMore" ${f.more ? 'checked' : ''}><span>Create more</span></label>`}<span class="sp"></span>
    <span class="faint hide-m" style="font-size:11.5px"><kbd>${MOD}</kbd> <kbd>↵</kbd></span>
    <button class="btn btn-secondary" data-a="closeModal">Cancel</button><button class="btn btn-primary" data-a="submitTask" id="f-submit" aria-label="${m.edit ? 'Save changes' : 'Create task'}"><span class="task-submit-full">${m.edit ? 'Save changes' : 'Create task'}</span><span class="task-submit-short" aria-hidden="true">${m.edit ? 'Save' : 'Create'}</span></button></div>`;
}
export function projectModal(m, H) {
  const f = S.ui.pform;
  const err = S.ui.errors.pname;
  return `${H(m.edit ? 'Project settings' : 'New project', m.edit ? '' : 'Projects hold tasks, files, and conversations for one body of work.')}
  <form class="modal-b" data-submit="submitProject">
    <div class="row" style="gap:10px;align-items:flex-start">
      <span class="project-appearance-preview" aria-hidden="true">${pIcon(f, 'lg', 18)}</span>
      <div class="field grow"><label class="label" for="p-name">Project name</label><input class="input ${err ? 'is-error' : ''}" id="p-name" data-in="pform" data-f="name" value="${esc(f.name)}" placeholder="e.g. Website Redesign" autofocus aria-invalid="${!!err}" ${err ? 'aria-describedby="project-name-error"' : ''}>${err ? `<span class="err" id="project-name-error">${ic('circle-alert', 12)}${err}</span>` : ''}</div>
    </div>
    <div class="field"><label class="label" for="p-desc">Description</label><textarea class="textarea" id="p-desc" data-in="pform" data-f="desc" rows="2" placeholder="What is this project about?">${esc(f.desc)}</textarea></div>
    <div class="row" style="gap:12px;flex-wrap:wrap">
      <div class="field" style="flex:1;min-width:150px"><label class="label" for="p-team">Team</label><select class="select" id="p-team" data-in="pform" data-f="team">${teamsList()
        .map(t => `<option value="${t.id}" ${f.team === t.id ? 'selected' : ''}>${t.name}</option>`)
        .join('')}</select></div>
      <div class="field" style="flex:1;min-width:150px"><label class="label" for="p-lead">Lead</label><select class="select" id="p-lead" data-in="pform" data-f="lead">${D()
        .members.filter(x => x.status === 'active')
        .map(x => `<option value="${x.id}" ${f.lead === x.id ? 'selected' : ''} translate="no">${esc(x.name)}</option>`)
        .join('')}</select></div>
      <div class="field" style="flex:1;min-width:150px"><label class="label" for="p-due">Target date</label><input type="date" class="input" id="p-due" data-in="pform" data-f="due" value="${f.due || ''}"></div>
    </div>
    ${projectAppearance(f)}
    ${m.edit ? '' : `<div class="field"><span class="label">Template</span><div class="tmpls" role="radiogroup">${TEMPLATES.map(t => `<button type="button" role="radio" aria-checked="${f.tmpl === t.id}" class="opt ${f.tmpl === t.id ? 'on' : ''}" data-a="pformSet" data-f="tmpl" data-v="${t.id}" style="padding:10px">${ic(t.icon, 16)}<b style="font-size:12.5px">${templateText(t.name)}</b><span>${t.tasks.length ? t.tasks.length + ' starter tasks' : templateText(t.desc)}</span></button>`).join('')}</div></div>`}
  </form>
  <div class="modal-f"><span class="sp"></span><button class="btn btn-secondary" data-a="closeModal">Cancel</button><button class="btn btn-primary" data-a="submitProject" ${f.imagePending ? 'disabled' : ''}>${m.edit ? 'Save changes' : 'Create project'}</button></div>`;
}

function milestoneState(milestone) {
  if (milestone.completed) return ['done', 'Completed'];
  if (milestone.date && diffD(parse(milestone.date), TODAY) < 0) return ['overdue', 'Overdue'];
  return ['planned', 'Planned'];
}

export function milestonesModal(m, H) {
  const project = proj(m.id);
  if (!project) return '';
  const milestones = project.milestones || [];
  const editable = S.ui.currentUser?.role !== 'viewer';
  return `${H('Project milestones', `Plan key dates and outcomes for “${esc(project.name)}”.`)}
    <div class="modal-b milestone-manager">
      <div class="milestone-manager-summary"><span>${ic('diamond', 15)}</span><div><b>${milestones.length} milestones</b><p>Keep the project plan visible in the overview and timeline.</p></div></div>
      <div class="milestone-manager-list">
        ${
          milestones.length
            ? milestones
                .map((milestone, index) => {
                  const [state, label] = milestoneState(milestone);
                  return `<article class="milestone-manage-row ${milestone.completed ? 'is-complete' : ''}">
                    <input type="checkbox" class="check round" ${milestone.completed ? 'checked' : ''} ${editable ? `data-a="toggleMilestone" data-project="${project.id}" data-mid="${esc(milestone.id)}"` : 'disabled'} aria-label="${milestone.completed ? 'Reopen' : 'Mark'} ${esc(milestone.name)}${milestone.completed ? '' : ' complete'}">
                    <button type="button" class="milestone-manage-main" ${editable ? `data-a="editMilestone" data-project="${project.id}" data-mid="${esc(milestone.id)}"` : 'disabled'}>
                      <span class="milestone-manage-title">${esc(milestone.name)}</span>
                      ${milestone.description ? `<span class="milestone-manage-description trunc">${esc(milestone.description)}</span>` : ''}
                      <span class="milestone-manage-meta"><time>${fmtDate(milestone.date, true)}</time><span class="milestone-state ${state}">${label}</span></span>
                    </button>
                    ${
                      editable
                        ? `<div class="milestone-manage-actions"><button class="ibtn ibtn-xs" data-a="moveMilestone" data-project="${project.id}" data-mid="${esc(milestone.id)}" data-direction="-1" aria-label="Move milestone up" ${index === 0 ? 'disabled' : ''}>${ic('arrow-up', 13)}</button><button class="ibtn ibtn-xs" data-a="moveMilestone" data-project="${project.id}" data-mid="${esc(milestone.id)}" data-direction="1" aria-label="Move milestone down" ${index === milestones.length - 1 ? 'disabled' : ''}>${ic('arrow-down', 13)}</button><button class="ibtn ibtn-xs" data-a="editMilestone" data-project="${project.id}" data-mid="${esc(milestone.id)}" aria-label="Edit milestone">${ic('pencil', 13)}</button><button class="ibtn ibtn-xs danger" data-a="deleteMilestone" data-project="${project.id}" data-mid="${esc(milestone.id)}" aria-label="Delete milestone">${ic('trash-2', 13)}</button></div>`
                        : ''
                    }
                  </article>`;
                })
                .join('')
            : `<div class="milestone-manager-empty">${ic('diamond', 21)}<b>No milestones yet</b><span>Add the first key date for this project.</span></div>`
        }
      </div>
    </div>
    <div class="modal-f"><span class="sp"></span><button class="btn btn-secondary" data-a="closeModal">Close</button>${editable ? `<button class="btn btn-primary" data-a="newMilestone" data-project="${project.id}">${ic('plus', 14)}Add milestone</button>` : ''}</div>`;
}

export function milestoneModal(m, H) {
  const project = proj(m.project);
  const form = S.ui.milestoneForm;
  const nameError = S.ui.errors.milestoneName;
  const dateError = S.ui.errors.milestoneDate;
  return `${H(!m.milestoneId ? 'New milestone' : 'Edit milestone', project ? `Project “${esc(project.name)}”` : '')}
    <form class="modal-b" data-submit="submitMilestone">
      <div class="field"><label class="label" for="milestone-name">Milestone name</label><input class="input ${nameError ? 'is-error' : ''}" id="milestone-name" data-in="milestoneForm" data-f="name" value="${esc(form.name)}" placeholder="e.g. Public launch" autofocus aria-invalid="${!!nameError}">${nameError ? `<span class="err">${ic('circle-alert', 12)}${nameError}</span>` : ''}</div>
      <div class="field"><label class="label" for="milestone-description">Description</label><textarea class="textarea" id="milestone-description" data-in="milestoneForm" data-f="description" rows="3" placeholder="What should be achieved by this date?">${esc(form.description || '')}</textarea></div>
      <div class="field"><label class="label" for="milestone-date">Milestone date</label><input type="date" class="input ${dateError ? 'is-error' : ''}" id="milestone-date" data-in="milestoneForm" data-f="date" value="${esc(form.date || '')}" aria-invalid="${!!dateError}">${dateError ? `<span class="err">${ic('circle-alert', 12)}${dateError}</span>` : ''}</div>
      <label class="milestone-complete-toggle"><input type="checkbox" class="check round" id="milestone-completed" data-in="milestoneForm" data-f="completed" ${form.completed ? 'checked' : ''}><span><b>Completed</b><small>Mark this milestone as achieved.</small></span></label>
    </form>
    <div class="modal-f"><span class="sp"></span><button class="btn btn-secondary" data-a="closeModal">Cancel</button><button class="btn btn-primary" data-a="submitMilestone">${!m.milestoneId ? 'Add milestone' : 'Save changes'}</button></div>`;
}
export const PERMS = ['Can view', 'Can comment', 'Can edit', 'Full access'];
export function shareModal(m, H) {
  const p = proj(m.id);
  p.perms = p.perms || {};
  p.access = p.access || 'workspace';
  return `${H(`Share “${esc(p.name)}”`)}
  <div class="modal-b">
    <form class="share-invite" data-submit="shareInvite"><div class="share-invite-query"><label class="sr" for="share-in">Invite by email</label><input class="input" id="share-in" placeholder="Add people by name or email" value="${esc(S.ui.shareQ || '')}" data-in="shareQ" autofocus></div>
      <div class="share-invite-permission"><select class="select" id="share-perm" aria-label="Permission">${PERMS.map(x => `<option value="${esc(x)}" ${x === 'Can edit' ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
      <button class="btn btn-primary" data-a="shareInvite" type="button">Invite</button></form>
    ${
      S.ui.shareQ
        ? `<div class="panel share-suggestions" style="padding:4px">${
            D()
              .members.filter(
                x => !p.members.includes(x.id) && (x.name.toLowerCase().includes(S.ui.shareQ.toLowerCase()) || x.email.includes(S.ui.shareQ.toLowerCase())),
              )
              .map(
                x =>
                  `<button class="mi share-suggestion" data-a="shareAdd" data-id="${p.id}" data-mid="${x.id}">${av(x.id, 'sm', false)}<span class="share-suggestion-copy" translate="no"><span>${esc(x.name)}</span><small class="faint">${esc(x.email)}</small></span></button>`,
              )
              .join('') ||
            `<div class="mi faint" style="cursor:default">${S.ui.shareQ.includes('@') ? `Press Invite to send an invitation to ${esc(S.ui.shareQ)}` : 'No matching members — enter an email to invite someone new'}</div>`
          }</div>`
        : ''
    }
    <div class="share-members"><div class="eyebrow" style="margin-bottom:4px">People with access</div>
      ${p.members
        .map(id => {
          const x = mem(id);
          if (!x) return '';
          const perm = id === p.lead ? 'Full access' : p.perms[id] || (x.role === 'Guest' ? 'Can comment' : 'Can edit');
          return `<div class="row share-member">${av(id, 'md', false)}<div class="grow share-member-copy"><div class="share-member-name"><span translate="no">${esc(x.name)}</span>${id === D().me ? ' <span class="faint" style="font-weight:400">(you)</span>' : ''}</div><div class="faint share-member-email">${esc(x.email)}${id === p.lead ? ' · Project lead' : ''}</div></div>
          <div class="share-member-permission">${id === p.lead ? `<span class="muted share-member-full">Full access</span>` : `<select class="select" data-in="sharePerm" data-id="${p.id}" data-mid="${id}" aria-label="Permission for ${esc(x.name)}">${PERMS.map(q => `<option value="${esc(q)}" ${q === perm ? 'selected' : ''}>${q}</option>`).join('')}<option value="__remove">Remove access</option></select>`}</div></div>`;
        })
        .join('')}
    </div>
    <div style="border-top:1px solid var(--divider);padding-top:12px"><div class="eyebrow" style="margin-bottom:8px">General access</div>
      <div class="row share-general-access" style="gap:10px"><span class="ftype" style="--c:var(--text-2)">${ic(p.access === 'private' ? 'lock' : 'building-2', 14)}</span><div class="grow"><select class="select" style="height:28px;width:auto;border-color:transparent;padding-left:4px;font-weight:500" data-in="shareAccess" data-id="${p.id}" aria-label="General access"><option value="private" ${p.access === 'private' ? 'selected' : ''}>Only people invited</option><option value="workspace" ${p.access === 'workspace' ? 'selected' : ''}>Everyone at ${esc(D().ws.name)}</option></select><div class="faint" style="font-size:11.5px;padding-left:4px">${p.access === 'private' ? 'Only people listed above can open this project.' : 'Anyone in the workspace can view and comment.'}</div></div></div></div>
  </div>
  <div class="modal-f"><button class="btn btn-secondary" data-a="copyLink" data-pid="${p.id}">${ic('link', 14)}Copy link</button><span class="sp"></span><button class="btn btn-primary" data-a="closeModal">Done</button></div>`;
}
export function inviteModal(m, H) {
  const err = S.ui.errors.invite;
  return `${H('Add access to ' + esc(D().ws.name), "Enter team members' Google accounts. After saving, send them the sign-in link manually.")}
  <form class="modal-b" data-submit="submitInvite">
    <div class="field"><label class="label" for="inv-emails">Google account addresses</label><textarea class="textarea ${err ? 'is-error' : ''}" id="inv-emails" placeholder="name@company.com, another@company.com" rows="3" autofocus>${esc(S.ui.inviteDraft || '')}</textarea>${err ? `<span class="err">${ic('circle-alert', 12)}${err}</span>` : '<span class="hint">Separate multiple addresses with commas.</span>'}</div>
    <div class="row" style="gap:12px;flex-wrap:wrap;align-items:stretch"><div class="field grow" style="flex-basis:180px"><label class="label" for="inv-name">Full name</label><input class="input" id="inv-name" maxlength="120" autocomplete="off" value="${esc(S.ui.inviteName || '')}"></div><div class="field grow" style="flex-basis:180px"><label class="label" for="inv-title">Job title</label><input class="input" id="inv-title" maxlength="160" autocomplete="off" value="${esc(S.ui.inviteTitle || '')}"></div></div><span class="hint">Optional profile details for one person. Leave blank when adding multiple addresses.</span>
    <div class="row" style="gap:12px"><div class="field grow"><label class="label" for="inv-role">Role</label><select class="select" id="inv-role">${['Member', 'Admin', 'Guest'].map(r => `<option value="${r}">${r}</option>`).join('')}</select></div>
    <div class="field grow"><label class="label" for="inv-team">Team</label><select class="select" id="inv-team">${teamsList()
      .map(t => `<option value="${t.id}">${t.name}</option>`)
      .join('')}</select></div></div>
    <div class="alert info">${ic('info', 14)}<span>Access becomes active immediately. Automatic invitation emails are not connected yet.</span></div>
  </form>
  <div class="modal-f"><span class="sp"></span><button class="btn btn-secondary" data-a="closeModal">Cancel</button><button class="btn btn-primary" data-a="submitInvite" id="inv-submit">Add access</button></div>`;
}
export function confirmModal(m) {
  const needs = m.typeName;
  const ok = !m.busy && (!needs || (S.ui.confirmText || '') === needs);
  return `<div class="modal-b" aria-busy="${!!m.busy}" style="padding-top:18px;gap:10px">
    <div class="row" style="gap:12px;align-items:flex-start"><span class="ftype" style="--c:${m.danger ? 'var(--red)' : 'var(--amber)'};width:34px;height:34px;border-radius:9px">${ic(m.icon || (m.danger ? 'trash-2' : 'archive'), 17)}</span>
    <div class="grow"><h2 id="mt-confirm" style="font-size:15px;font-weight:600;margin:4px 0 6px">${esc(m.title)}</h2><p class="muted" style="margin:0;font-size:13px;line-height:1.55">${m.body}</p></div></div>
    ${needs ? `<div class="field" style="margin-top:6px"><label class="label" for="confirm-in" translate="no" style="font-weight:400;color:var(--text-2)">${isRussian() ? 'Введите' : 'Type'} <b style="color:var(--text);font-weight:600">${esc(needs)}</b>${isRussian() ? ', чтобы подтвердить' : ' to confirm'}</label><input class="input" id="confirm-in" data-in="confirmText" autocomplete="off" autofocus value="${esc(S.ui.confirmText || '')}" ${m.busy ? 'disabled' : ''}></div>` : ''}
    ${m.busy ? `<p role="status" class="hint">${esc(m.busyLabel)}</p>` : ''}
    ${m.error ? `<p role="alert" class="bad">${esc(m.error)}</p>` : ''}
  </div>
  <div class="modal-f"><span class="sp"></span><button class="btn btn-secondary" data-a="closeModal" ${m.busy ? 'disabled' : needs ? '' : 'autofocus'}>Cancel</button><button class="btn ${m.danger ? 'btn-danger' : 'btn-primary'} ${m.busy ? 'is-loading' : ''}" data-a="confirmOk" ${ok ? '' : 'disabled'}>${esc(m.busy ? m.busyLabel : m.ok)}</button></div>`;
}
export function shortcutsModal(H) {
  return `${H('Keyboard shortcuts')}<div class="modal-b shortcuts-grid">${SHORTCUTS.map(([g, list]) => `<div><div class="eyebrow" style="margin-bottom:6px">${g}</div>${list.map(([n, k]) => `<div class="row shortcut-row"><span class="grow">${n}</span>${shortcut(k)}</div>`).join('')}</div>`).join('')}</div>`;
}
function fileReadingControls(modal) {
  const { kind, page, pages, loading } = modal.preview;
  if (!['image', 'pdf', 'text'].includes(kind)) return '';
  const ru = isRussian();
  const text = kind === 'text';
  const pressed = text ? !modal.unwrapped : Boolean(modal.actualSize);
  const label = text ? (ru ? 'Перенос строк' : 'Wrap lines') : ru ? 'Исходный размер' : 'Actual size';
  const toggle = `<button type="button" id="file-reading-mode" class="btn btn-secondary btn-sm" data-a="toggleFileReadingMode" aria-pressed="${pressed}" aria-label="${label}" title="${label}" translate="no">${text ? ic('wrap-text', 16) : ''}<span>${label}</span></button>`;
  if (kind !== 'pdf') return toggle;
  const zoomLabel = ru ? 'Масштаб' : 'Zoom';
  const levels = [
    ['page', ru ? 'Вписать' : 'Fit page'],
    ['width', ru ? 'По ширине' : 'Fit width'],
    ['height', ru ? 'По высоте' : 'Fit height'],
    ['75', '75%'],
  ];
  const level = pressed ? '100%' : modal.pdfScale === 'custom' ? modal.pdfPercent + '%' : levels.find(([key]) => key === modal.pdfScale)?.[1] || levels[0][1];
  const zoom = `<details class="ui-menu pdf-zoom" ${disclosureAttributes('pdf-zoom:' + modal.previewInstance)} translate="no"><summary class="btn btn-ghost" title="${zoomLabel}">${ic('maximize', 16)}<span class="sr">${zoomLabel}</span><span class="pdf-zoom-label">${level}</span>${ic('chevron-down', 14)}</summary><div class="pdf-scale" role="group" aria-label="${zoomLabel}"><div class="pdf-scale-steps" data-keep-menu><output aria-live="polite">${level}</output>${[-1, 1].map(step => `<button type="button" class="btn btn-ghost" data-a="pdfScale" data-step="${step}" aria-label="${step < 0 ? (ru ? 'Уменьшить' : 'Zoom out') : ru ? 'Увеличить' : 'Zoom in'}">${step < 0 ? '−' : '+'}</button>`).join('')}</div>${levels.map(([value, title]) => `<button type="button" class="btn btn-ghost btn-sm" data-a="pdfScale" data-scale="${value}" aria-pressed="${!pressed && (modal.pdfScale || 'page') === value}">${title}</button>`).join('')}${toggle}</div></details>`;
  if (pages === 1) return zoom;
  const step = (direction, name) =>
    `<button type="button" class="ibtn" data-a="pdfPreviewPage" data-pdf-direction="${direction}" data-page="${page + direction}" aria-label="${name}" title="${name}" ${loading || page + direction < 1 || page + direction > pages ? 'disabled' : ''}>${ic(direction < 0 ? 'chevron-left' : 'chevron-right', 16)}</button>`;
  return `<form class="file-reader-pages" novalidate data-submit="pdfPreviewPage" translate="no">
    ${step(-1, ru ? 'Предыдущая страница' : 'Previous page')}
    <span class="pdf-counter-word hint">${ru ? 'Страница' : 'Page'}</span>
    <input id="file-reader-page" data-in="pdfPageDraft" aria-invalid="${!!modal.pdfPageInvalid}" class="input" aria-describedby="pdf-page-error" name="page" type="number" inputmode="numeric" required min="1" max="${pages}" value="${esc(modal.pdfPageDraft ?? page)}" aria-label="${ru ? 'Номер страницы' : 'Page number'}" ${loading ? 'disabled' : ''}>
    <span class="hint num">${ru ? 'из' : 'of'} ${pages}</span>
    <button class="ibtn" aria-label="${ru ? 'Перейти' : 'Go'}" title="${ru ? 'Перейти' : 'Go'}" type="submit" ${loading ? 'disabled' : ''}>${ic('check', 16)}</button>
    ${step(1, ru ? 'Следующая страница' : 'Next page')}
  </form>${zoom}`;
}

export function filePreviewModal(m, H) {
  ensureFilePreview(m, render);
  if (m.preview.kind === 'unavailable')
    return H('Files') + '<div class="modal-b file-preview-message" role="status">This file is unavailable or access changed.</div>';
  const f = m.file;
  const context = m.previewContext,
    at = context?.ids.indexOf(f.id) ?? -1;
  const path = [proj(f.project)?.name, ...fileFolderPath(proj(f.project), f.folderId).map(folder => folder.name)].filter(Boolean).join(' / ');
  const t = isHtmlFile(f) ? FT.html : FT[f.type] || FT.other;
  const preview = m.preview;
  const metadata = `<p translate="no">${esc(path)}</p><p>${tr(t.n)} · ${esc(fsize(f.bytes, f.size))} · ${tr('Uploaded by')} <span translate="no">${esc(mem(f.by)?.name || tr('You'))}</span> ${ago(f.at)}</p>${context ? `<p>${isRussian() ? 'Страница каталога' : 'Catalog page'} ${Number(context.page || 0) + 1} / ${context.pages || 1}</p>${context.page > 0 && at === 0 ? `<button class="btn btn-secondary btn-sm" data-a="continueFilePreviewPage" data-page="${context.page - 1}">${isRussian() ? 'К предыдущей странице результатов' : 'Previous result page'}</button>` : ''}${at === context.ids.length - 1 && context.page + 1 < context.pages ? `<button class="btn btn-secondary btn-sm" data-a="continueFilePreviewPage" data-page="${context.page + 1}">${isRussian() ? 'К следующей странице результатов' : 'Next result page'}</button>` : ''}` : ''}`;
  const navigation =
    context?.ids.length > 1
      ? `<nav class="file-preview-navigation" aria-label="Files"><button class="ibtn" data-a="stepFilePreview" data-direction="-1" aria-label="Previous file" ${at <= 0 ? 'disabled' : ''}>${ic('chevron-left', 16)}</button><span class="hint num" translate="no"><span class="reader-file-word">${isRussian() ? 'Файл' : 'File'}</span> ${at + 1} / ${context.ids.length}</span><button class="ibtn" data-a="stepFilePreview" data-direction="1" aria-label="Next file" ${at < 0 || at >= context.ids.length - 1 ? 'disabled' : ''}>${ic('chevron-right', 16)}</button></nav>`
      : '';
  const reveal =
    m.previewContext?.pageKey && f.project
      ? `<button class="btn btn-ghost" data-a="showPreviewInFolder" translate="no">${ic('folder', 15)}${isRussian() ? 'Показать в папке' : 'Show in folder'}</button>`
      : '';
  const fileActions = `${reveal}${canEditFile(f, D(), S.ui.currentUser?.role) && f.storageName ? `<button class="btn btn-ghost" data-a="publicFileLink" data-id="${esc(f.id)}" translate="no">${ic('globe', 14)}${isRussian() ? 'Публичная ссылка' : 'Public link'}</button>` : ''}<button class="btn btn-ghost" data-a="copyLink" data-fid="${f.id}">${ic('link', 14)}Copy link</button>${f.storageName ? `<button class="btn btn-ghost" data-a="keepFileOffline" data-id="${esc(f.id)}" translate="no">${isRussian() ? 'Сохранить офлайн' : 'Keep offline'}</button>` : ''}`;
  const related = `${m.tid ? `<div class="row faint" style="font-size:12.5px">${ic('link', 13)}${tr('Attached to')} <button class="link" data-a="openTask" data-id="${m.tid}">${esc(task(m.tid)?.title)}</button></div>` : ''}<details class="file-preview-relations"><summary>Related materials</summary>${relationsPanel(`file:${f.id}`)}</details>`;
  if (preview.kind === 'html') {
    const action = m.interactiveHtml ? (isRussian() ? 'Выключить скрипты' : 'Disable scripts') : isRussian() ? 'Включить скрипты' : 'Enable scripts';
    const safeMode = isRussian() ? 'Безопасный режим' : 'Safe mode';
    const interactiveMode = isRussian() ? 'Интерактивный режим' : 'Interactive mode';
    const modeButton = `<button type="button" id="html-reader-mode" class="btn btn-ghost html-reader-mode" data-a="toggleHtmlInteraction" data-id="${esc(f.id)}" aria-label="${m.interactiveHtml ? interactiveMode : safeMode}. ${action}" aria-describedby="html-reader-mode-help" title="${action}" translate="no">${ic(m.interactiveHtml ? 'code' : 'shield-check', 15)}${action}${m.interactiveHtml ? '' : '…'}</button>`;
    const hint = isRussian()
      ? 'В безопасном режиме скрипты отключены. Интерактивный режим запускает встроенные скрипты файла. Включайте его только для файлов из доверенного источника.'
      : 'Safe mode keeps scripts off. Interactive mode runs scripts embedded in the file. Use it only for files from a trusted source.';
    return `<header class="html-reader-bar">
      <h2 id="mt-filePreview" tabindex="-1" title="${esc(f.name)}" translate="no">${m.interactiveHtml ? '' : `<span class="html-safe" title="${safeMode}">${ic('shield-check', 14)}${isRussian() ? 'Безопасно' : 'Safe'}</span>`}${compactReaderTitle(f.name)}</h2>
      ${navigation}
      ${m.interactiveHtml ? modeButton : ''}
      <button class="ibtn html-reader-fit" data-a="toggleHtmlWidth" aria-pressed="${!m.originalWidth}" title="${isRussian() ? 'По ширине' : 'Fit width'}" aria-label="${isRussian() ? 'По ширине' : 'Fit width'}" translate="no">${ic('maximize', 16)}<span>${isRussian() ? 'По ширине' : 'Fit width'}</span></button>
      <details class="ui-menu html-reader-menu" ${disclosureAttributes('html-reader:' + m.previewInstance)}><summary class="ibtn" aria-label="More actions" title="${tr('More actions')}">${ic('ellipsis', 18)}</summary><div>
      <p class="html-reader-name" translate="no">${esc(f.name)}</p>
      ${m.interactiveHtml ? '' : navigation + modeButton}
      <button class="btn btn-ghost" data-a="htmlReaderStart" translate="no">${isRussian() ? 'В начало' : 'Start over'}</button>
      <p data-html-width-status translate="no">${m.originalWidth ? (isRussian() ? 'Исходная ширина' : 'Original width') : isRussian() ? 'По ширине' : 'Fit width'}</p>
      <strong translate="no">${m.interactiveHtml ? interactiveMode : safeMode}</strong><p id="html-reader-mode-help" translate="no">${hint}</p>${metadata}
      ${f.storageName ? `<button class="btn btn-ghost" data-a="downloadStoredFile" data-id="${esc(f.id)}">${ic('download', 15)}Download</button>` : ''}
      ${fileActions}${related}</div></details>
      <button class="ibtn html-reader-close" data-a="closeModal" aria-label="Close" title="${tr('Close')}">${ic('x', 18)}</button>
    </header><span id="html-reader-keys" class="sr" translate="no">${isRussian() ? 'В документе Escape закрывает просмотр.' : 'Inside the document, Escape closes the preview.'}</span><iframe aria-describedby="html-reader-keys" class="document-preview-frame" data-html-preview-frame="${esc(m.previewInstance)}-${m.interactiveHtml ? 'interactive' : 'safe'}" title="${esc(f.name)}" src="${esc(preview.url + '&reader=1' + (m.interactiveHtml ? '&mode=interactive' : ''))}" sandbox="allow-scripts" referrerpolicy="no-referrer"></iframe>`;
  }
  const content = ['video', 'audio'].includes(preview.kind)
    ? `<${preview.kind} controls playsinline preload="metadata" data-file-player="${esc(f.id)}" data-file-preview-key="${esc(m.previewInstance)}" ${m.initialTime != null ? `data-media-start="${m.initialTime}"` : ''} src="${esc(preview.url)}" aria-label="${esc(f.name)}" class="file-preview-player"></${preview.kind}>${m.initialTime != null ? `<p class="hint" data-media-start-status role="status">${isRussian() ? 'Начальная позиция' : 'Start position'}: ${m.initialTime} ${isRussian() ? 'с. Если она выходит за длительность, откроется конец файла.' : 's. Positions beyond the duration open near the end.'}</p>` : ''}<p class="hint" data-media-fallback hidden>${isRussian() ? 'Браузер не может воспроизвести этот формат. Скачайте файл.' : 'This browser cannot play this format. Download the file.'}</p>`
    : preview.kind === 'pdf'
      ? `<div data-pdf-canvas="${esc(m.previewInstance)}"></div>`
      : preview.kind === 'image'
        ? `<img src="${esc(preview.url)}" alt="${esc(f.name)}" class="file-preview-image" translate="no">`
        : preview.kind === 'text'
          ? `<pre class="file-preview-text" translate="no">${esc(preview.text)}</pre>`
          : `<div class="file-preview-message" role="status">${preview.kind === 'loading' ? 'Loading preview…' : preview.kind === 'error' ? esc(preview.message) : 'Preview is unavailable for this format or size. Download the file to open it.'}</div>`;
  if (preview.kind === 'pdf') {
    return `<header class="html-reader-bar pdf-bar">
      <h2 id="mt-filePreview" tabindex="0" title="${esc(f.name)}" translate="no">${compactReaderTitle(f.name)}</h2>
      <div class="pdf-controls">${fileReadingControls(m)}</div>
<button type="button" class="ibtn pdf-quick" data-a="pdfScale" data-quick aria-label="${isRussian() ? 'Увеличить или вписать страницу' : 'Zoom or fit page'}" title="${isRussian() ? 'Увеличить или вписать страницу' : 'Zoom or fit page'}" aria-pressed="${!!m.actualSize || (m.pdfScale || 'page') !== 'page'}">${ic('zoom-in', 18)}${ic('zoom-out', 18)}</button>
      <details class="ui-menu html-reader-menu" ${disclosureAttributes('pdf-reader:' + m.previewInstance)}><summary class="ibtn" aria-label="More actions" title="${tr('More actions')}">${ic('ellipsis', 18)}</summary><div>
      <p class="html-reader-name" translate="no">${esc(f.name)}</p>${navigation}
      ${f.storageName ? `<button class="btn btn-secondary" data-a="downloadStoredFile" data-id="${f.id}">${ic('download', 14)}Download</button>` : ''}
      <details translate="no"><summary>${isRussian() ? 'Текст страницы и выделение' : 'Page text and highlights'}</summary><p data-pdf-page-text>${esc(preview.text || '')}</p>${S.ui.currentUser?.role !== 'viewer' ? `<button class="btn btn-secondary btn-sm" data-a="capturePdfExcerpt">${isRussian() ? 'Выделенное в заметку' : 'Save selection as note'}</button>` : ''}</details>
      ${metadata}${fileActions}${related}</div></details>
      <button class="ibtn html-reader-close" data-a="closeModal" aria-label="Close" title="${tr('Close')}">${ic('x', 18)}</button>
      </header>
      <span role="alert" id="pdf-page-error" class="bad" translate="no" ${m.pdfPageInvalid ? '' : 'hidden'}>${isRussian() ? `Введите страницу от 1 до ${preview.pages}` : `Enter a page from 1 to ${preview.pages}`}</span>
      ${pdfFindBar(m)}<div class="pdf-reader">
      <div class="pdf-progress" role="status" translate="no">${preview.loading ? (isRussian() ? `Открываем ${preview.pendingPage} из ${preview.pages}…` : `Opening ${preview.pendingPage} of ${preview.pages}…`) : preview.pageFailed ? (isRussian() ? 'Страница не загрузилась. Повторите переход.' : 'Page could not load. Try again.') : ''}</div>
      <div class="file-preview-content" data-kind="pdf" style="--pdf-width:${m.pdfWidth || 0}px" data-scale="${m.pdfScale || 'page'}" data-actual-size="${!!m.actualSize}" data-keep="file-reading:${esc(m.previewInstance)}:${preview.page}" tabindex="0" role="region" aria-label="${isRussian() ? 'Предпросмотр файла' : 'File preview'}" aria-busy="${Boolean(preview.loading)}">${content}</div>
      </div>`;
  }
  return `${H(`<span translate="no">${esc(f.name)}</span>`)}
  <div class="modal-b" data-keep="file-preview:${esc(f.id)}"><div class="file-preview-tools"><details class="ui-menu file-preview-info"><summary class="ibtn" aria-label="Details" title="${esc(path)}">${ic('info', 16)}</summary><div>${metadata}</div></details>${context && ['image', 'video', 'audio'].includes(preview.kind) ? `<button class="btn btn-ghost btn-sm" data-a="toggleMediaGallery" aria-pressed="${!!context.mediaOnly}" translate="no">${ic('images', 14)}${isRussian() ? 'Медиа на этой странице' : 'Media on this page'}</button>` : ''}${fileReadingControls(m)}${navigation}</div><div class="file-preview-content" data-kind="${preview.kind}" data-actual-size="${!!m.actualSize}" data-unwrapped="${!!m.unwrapped}" data-keep="file-reading:${esc(m.previewInstance)}:${preview.page || 0}" tabindex="0" role="region" aria-label="${isRussian() ? 'Предпросмотр файла' : 'File preview'}" aria-busy="${Boolean(preview.loading)}">${content}</div>
  ${related}</div>
  <div class="modal-f file-preview-footer">${f.storageName ? `<button class="btn btn-primary" data-a="downloadStoredFile" data-id="${f.id}">${ic('download', 14)}Download</button>` : ''}<details class="ui-menu file-preview-more"><summary class="ibtn" aria-label="More actions">${ic('ellipsis', 16)}</summary><div>${fileActions}</div></details></div>`;
}
