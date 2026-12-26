import { knowledgeHub } from '../ui/knowledge-hub.js';
/* ---------- OVERVIEW ---------- */
import { ago, fmtTimestamp, TODAY, dayBucket, diffD, esc, fmtDate, parse } from '../core/utils.js';
import { ic } from '../core/icons.js';
import { STATUSES } from '../core/constants.js';
import { D, S, TM, isOver, mem, progressOf, task, tasksOf } from '../core/store.js';
import { av, avStack, empty, pStatus, projectDueHtml, stIcon } from '../ui/helpers.js';
import { sortTasks } from '../shell/view-engine.js';
import { actHtml, miniRow } from '../components/task-list.js';
import { projectCycleSummary } from '../ui/project-cycle-summary.js';
import { isRussian, t as tr } from '../core/i18n.js';
import { projectMaterialActivity } from '../shared/project-material-activity.js';
import { demandFilePage } from '../features/file-catalog-demand.js';

const materialKey = Symbol('project material');

function projectEvents(p) {
  // A cold workspace can hold just the catalog manifest. Reuse the paged
  // loader with the project's permissions rather than hydrating every file.
  const page = demandFilePage({ context: p.id, project: p.id, sort: 'date', limit: 25, offset: 0 }, 'activity:' + p.id);
  const recent = page ? new Set(page.files?.map(file => file.id)) : null;
  const events = D().activity.filter(a => a.project === p.id);
  for (const material of projectMaterialActivity(D(), p, S.ui.currentUser?.role)) {
    if (material.kind === 'file' && recent && !recent.has(material.id)) continue;
    events.push({ at: material.at, [materialKey]: material });
  }
  return events;
}

function projectEventHtml(entry) {
  if (!entry[materialKey]) return actHtml(entry);
  const { kind, id, name, by, at } = entry[materialKey];
  const file = kind === 'file';
  const self = by === D().me;
  const who = self ? tr('You') : mem(by)?.name || tr('Someone');
  const label = isRussian()
    ? file
      ? self
        ? 'загрузили файл'
        : 'загрузил(а) файл'
      : self
        ? 'создали холст'
        : 'создал(а) холст'
    : file
      ? 'uploaded a file'
      : 'created a whiteboard';
  return `<div class="fitem">${av(by, 'sm')}<div class="grow min0" translate="no"><b>${esc(who)}</b> <span class="muted">${label}</span> <button type="button" class="obj" data-a="${file ? 'previewFile' : 'go'}" ${file ? '' : 'data-r="whiteboard"'} data-id="${esc(id)}">${esc(name)}</button></div><time title="${esc(fmtTimestamp(at))}">${ago(at)}</time></div>`;
}

export function projOverview(p) {
  const ts = tasksOf(p.id);
  const pr = progressOf(p.id);
  const cnt = STATUSES.map(s => ({ s, n: ts.filter(t => t.status === s.id).length }));
  const over = ts.filter(isOver);
  const statusButton = c =>
    `<button class="row project-status-link" style="gap:5px" data-a="goFilteredList" data-id="${p.id}" data-st="${c.s.id}">${stIcon(c.s.id, 12)}<span class="muted">${c.s.name}</span><b class="num" style="font-weight:600">${c.n}</b></button>`;
  const soon = sortTasks(
    ts.filter(t => t.status !== 'done' && t.due),
    { f: 'due', dir: 1 },
  ).slice(0, 6);
  const acts = projectEvents(p)
    .sort((a, b) => b.at - a.at)
    .slice(0, 3);
  const milestones = p.milestones || [];
  const canManageMilestones = S.ui.currentUser?.role !== 'viewer';
  const next = milestones.filter(m => m.date && !m.completed).sort((a, b) => a.date.localeCompare(b.date))[0];
  const nearest = next && (!soon.length || next.date <= soon[0].due) ? next : null;
  const at = nearest?.date || soon[0]?.due || p.due;
  const note = at
    ? `<section class="panel"><div class="panel-h"><h2 translate="no">${diffD(parse(at), TODAY) < 0 ? (isRussian() ? 'Просрочено' : 'Overdue') : isRussian() ? 'Ближайший срок' : 'Next deadline'}</h2><span class="muted" translate="no">${esc(mem((!nearest && soon[0]?.assignee) || p.lead)?.name || '')}</span></div>${nearest ? `<button class="btn btn-ghost" style="max-width:100%;height:auto;white-space:normal;overflow-wrap:anywhere" data-a="openCalendarPlan" data-kind="milestone" data-project="${esc(p.id)}"><span translate="no">${esc(nearest.name)} · ${fmtDate(at)}</span></button>` : soon.length ? miniRow(soon[0], { noProj: true }) : projectDueHtml(p)}</section>`
    : '';

  return `<div class="page project-summary" style="max-width:1160px;padding-top:22px">
    <div class="grid2">
      <div class="stack">
        ${note}
        <section class="panel"><div class="panel-h"><h2>Progress</h2><div class="acts"><span class="faint" style="font-size:12px">${ts.filter(t => t.status === 'done').length} of ${ts.length} tasks done</span></div></div>
          <div class="panel-b">
            <div class="row" style="align-items:baseline;gap:10px;margin-bottom:10px"><span style="font-size:30px;font-weight:600;letter-spacing:-.03em" class="num">${pr}%</span><span class="muted">${projectDueHtml(p, { icon: true })}</span>${over.length ? `<button class="btn btn-ghost btn-sm bad" data-a="goTasks" data-f="overdue" data-project="${esc(p.id)}">${ic('clock-alert', 11)}<span translate="no">${isRussian() ? 'Все просроченные' : 'All overdue'} · ${over.length}</span></button>` : ''}</div>
            <div class="stackbar" style="height:8px;margin-bottom:12px">${cnt
              .filter(c => c.n)
              .map(c => `<i style="width:${(c.n / Math.max(ts.length, 1)) * 100}%;background:var(--st-${c.s.id})" title="${c.s.name}: ${c.n}"></i>`)
              .join('')}</div>
            <div class="row" style="flex-wrap:wrap;gap:14px;font-size:12.5px">${cnt
              .filter(c => c.n)
              .map(statusButton)
              .join('')}${
              cnt.some(c => !c.n)
                ? `<details class="project-empty-statuses"><summary translate="no">${isRussian() ? 'Пустые статусы' : 'Empty statuses'}</summary>${cnt
                    .filter(c => !c.n)
                    .map(statusButton)
                    .join('')}</details>`
                : ''
            }</div>
          </div></section>
        ${p.desc?.trim() ? `<section class="panel"><div class="panel-h"><h2 translate="no">${isRussian() ? 'О проекте' : 'About the project'}</h2><div class="acts"><button class="btn btn-sm btn-ghost" data-a="editProject" data-id="${p.id}">${ic('pencil', 13)}Edit</button></div></div><div class="panel-b" style="font-size:14px;line-height:1.6;color:var(--text)">${esc(p.desc)}</div></section>` : canManageMilestones ? `<button class="btn btn-ghost btn-sm" data-a="editProject" data-id="${p.id}" translate="no">${ic('pencil', 14)}${isRussian() ? 'Добавить описание' : 'Add description'}</button>` : ''}
        ${projectCycleSummary(p, ts)}${knowledgeHub('project', p.id)}<section class="panel"><div class="panel-h"><h2>Coming up</h2><div class="acts"><button class="btn btn-sm btn-ghost" data-a="go" data-r="project" data-id="${p.id}" data-tab="list">View list</button></div></div>${
          soon
            .slice(!nearest && soon.length > 1 ? 1 : 0, 4)
            .map(t => miniRow(t, { noProj: true }))
            .join('') || empty('circle-check', 'Nothing scheduled', 'Tasks with due dates will show up here.', '', 'sm')
        }</section>
      </div>
      <div class="stack">
        <section class="panel"><div class="panel-h"><h2>Details</h2></div><div class="panel-b"><dl class="kv">
          <dt>${ic('circle-dot', 14)}Status</dt><dd><button class="pillbtn" data-a="pop" data-pop="pstatus" data-id="${p.id}">${pStatus(p.status)}</button></dd>
          <dt>${ic('user', 14)}Lead</dt><dd><span class="pillbtn">${av(p.lead, 'sm', false)}${esc(mem(p.lead)?.name)}</span></dd>
          <dt>${ic('users', 14)}Team</dt><dd><button class="pillbtn" data-a="go" data-r="team" data-id="${p.team}">${ic(TM[p.team].icon, 13)}${TM[p.team].name}</button></dd>
          <dt>${ic('calendar', 14)}Start</dt><dd><span class="pillbtn num">${fmtDate(p.start, true)}</span></dd>
          <dt>${ic('flag', 14)}Due</dt><dd><span class="pillbtn num">${projectDueHtml(p)}</span></dd>
          <dt>${ic('user-plus', 14)}Members</dt><dd><button class="pillbtn" data-a="share" data-id="${p.id}">${avStack(p.members, 6)}<span class="faint">${p.members.length}</span></button></dd>
        </dl></div></section>
        <section class="panel"><div class="panel-h"><h2>Milestones</h2><div class="acts">${canManageMilestones ? `<button class="btn btn-sm btn-ghost" data-a="manageMilestones" data-id="${p.id}">${ic('settings-2', 13)}Manage</button>` : ''}</div></div><div class="panel-b project-milestones-list">${
          milestones.length
            ? milestones
                .map((milestone, index) => {
                  const overdue = !milestone.completed && milestone.date && diffD(parse(milestone.date), TODAY) < 0;
                  return `<div class="project-milestone-row ${milestone.completed ? 'is-complete' : ''}">
                    <input type="checkbox" class="check round" ${milestone.completed ? 'checked' : ''} ${canManageMilestones ? `data-a="toggleMilestone" data-project="${p.id}" data-index="${index}"` : 'disabled'} aria-label="${milestone.completed ? 'Reopen' : 'Mark'} ${esc(milestone.name)}${milestone.completed ? '' : ' complete'}">
                    <button class="project-milestone-main" ${canManageMilestones ? `data-a="editMilestone" data-project="${p.id}" data-index="${index}"` : 'disabled'}><span class="project-milestone-title trunc">${esc(milestone.name)}</span>${milestone.description ? `<span class="project-milestone-description trunc">${esc(milestone.description)}</span>` : ''}</button>
                    <time class="project-milestone-date ${overdue ? 'overdue' : ''}">${ic(milestone.completed ? 'circle-check' : overdue ? 'clock-alert' : 'calendar', 12)}${fmtDate(milestone.date)}</time>
                  </div>`;
                })
                .join('')
            : `<div class="milestone-manager-empty" style="padding:22px 12px">${ic('diamond', 19)}<b>No milestones yet</b><span>Plan the first key date for this project.</span>${canManageMilestones ? `<button class="btn btn-sm btn-secondary" data-a="newMilestone" data-project="${p.id}">${ic('plus', 13)}Add milestone</button>` : ''}</div>`
        }</div></section>
        <section class="panel"><div class="panel-h"><h2>Recent activity</h2><div class="acts"><button class="btn btn-sm btn-ghost" data-a="go" data-r="project" data-id="${p.id}" data-tab="activity">View all</button></div></div><div class="panel-b feed">${acts.map(projectEventHtml).join('') || '<span class="faint">No activity yet</span>'}</div></section>
      </div>
    </div>
  </div>`;
}
export function projActivity(p) {
  const as = projectEvents(p);
  const cs = D()
    .comments.filter(c => task(c.task)?.project === p.id)
    .map(c => ({ id: c.id, by: c.by, verb: 'commented on', task: c.task, project: p.id, at: c.at, extra: '' }));
  const all = [...as, ...cs].sort((a, b) => b.at - a.at);
  const b = {};
  all.forEach(a => (b[dayBucket(a.at)] ||= []).push(a));
  return `<div class="page" style="max-width:780px;padding-top:18px">${
    all.length
      ? Object.entries(b)
          .map(([k, list]) => `<div class="day-h">${k}</div><div class="feed lined">${list.map(projectEventHtml).join('')}</div>`)
          .join('')
      : empty('activity', 'No activity yet', 'Changes to this project will appear here.')
  }</div>`;
}
