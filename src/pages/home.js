import { resumeBlock } from '../ui/resume-work.js';
import { disclosureAttributes } from '../ui/disclosure.js';
import { appLocationPath } from '../shared/app-location.js';
import { TODAY, diffD, esc, fmtFullDate, iso, parse } from '../core/utils.js';
import { completedWithin } from '../shared/work-list-intent.js';
import { portfolioWork } from '../shared/portfolio-work.js';
import { ic } from '../core/icons.js';
import { D, S, allTasks, canSee, isOver, pColor, proj, visibleProjects } from '../core/store.js';
import { av, avStack, empty, pIcon, pStatus, prIcon, progBar, projectDueHtml } from '../ui/helpers.js';
import { sortTasks } from '../shell/view-engine.js';
import { activityFeed, activityGroupingControl } from '../ui/activity-feed.js';
import { miniRow } from '../components/task-list.js';
import { readLayoutPreference, writeLayoutPreference } from '../core/view-layout-preferences.js';
import { A } from '../actions/actions.js';
import { render } from '../shell/render.js';
import { isRussian, uiCount } from '../core/i18n.js';

A.setHomeView = el => {
  if (!['personal', 'team'].includes(el.dataset.view)) return;
  writeLayoutPreference('homeView', el.dataset.view);
  render();
};

export function pageHome() {
  const h = new Date().getHours();
  const greet = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  const all = allTasks();
  const mineAll = all.filter(t => t.assignee === D().me);
  const activeP = visibleProjects().filter(p => canSee(p) && p.status !== 'complete');
  const open = all.filter(t => t.status !== 'done');
  const doneWk = all.filter(t => completedWithin(t, 7));
  const over = all.filter(isOver);
  const tab = S.ui.homeTab;
  const personal = readLayoutPreference('homeView', 'personal') !== 'team';
  const work = personal ? mineAll : all;
  const projectRows = portfolioWork(activeP, all, iso(TODAY)).rows.slice(0, 5);
  const lists = {
    upcoming: sortTasks(
      work.filter(t => t.status !== 'done' && !isOver(t)),
      { f: 'due', dir: 1 },
    ),
    overdue: work.filter(isOver),
    completed: sortTasks(
      work.filter(t => t.status === 'done'),
      { f: 'updated', dir: 1 },
    ),
  };
  const emptyPersonal = personal && Object.values(lists).every(items => !items.length);
  const late = sortTasks(lists.overdue, { f: 'due', dir: 1 })[0];
  const nextTask =
    personal &&
    sortTasks(
      mineAll.filter(t => t.id !== late?.id && t.status !== 'done' && t.due && !isOver(t)),
      { f: 'due', dir: 1 },
    )[0];
  const featured = tab === 'upcoming' ? nextTask : tab === 'overdue' ? late : null;
  const cur = lists[tab].filter(task => task.id !== featured?.id).slice(0, featured ? 6 : 7);
  const dl = (lab, a, b) => {
    const ts = sortTasks(
      open.filter(t => t.id !== nextTask?.id && t.due && diffD(parse(t.due), TODAY) >= a && diffD(parse(t.due), TODAY) <= b),
      { f: 'priority', dir: 1 },
    );
    return { lab, ts };
  };
  const deadlineRow = t =>
    `<button type="button" class="row home-deadline-task" data-a="openTask" data-id="${t.id}" title="${esc(t.title)}">${t.key ? `<small class="mono" translate="no">${esc(t.key)}</small>` : ''}<span class="pdot" style="--c:${pColor(proj(t.project))}"></span><span class="trunc grow" translate="no">${esc(t.title)}</span>${prIcon(t.priority, 13)}${av(t.assignee, 'sm', false)}</button>`;
  const lateCard = late
    ? `<section class="card home-next-task"><h2><button class="btn btn-ghost" data-a="goTasks" data-f="overdue" ${personal ? `data-assignee="${esc(D().me)}"` : ''} translate="no">${isRussian() ? 'Все просроченные' : 'All overdue tasks'} · ${lists.overdue.length}${ic('arrow-right', 14)}</button></h2>${deadlineRow(late)}<small translate="no">${isRussian() ? 'Дней просрочки' : 'Days overdue'} · ${diffD(TODAY, parse(late.due))}</small></section>`
    : '';
  const nextCard = nextTask
    ? `<section class="card home-next-task"><h2>${isRussian() ? 'Ближайшая личная задача' : 'Your next task'}</h2>${deadlineRow(nextTask)}<small><span translate="no">${esc(proj(nextTask.project)?.name || '')}</span> · ${esc(fmtFullDate(parse(nextTask.due)))}</small></section>`
    : '';
  const dls = [dl('Today', 0, 0), dl('Tomorrow', 1, 1), dl('This week', 2, 7)];
  return `<div class="page home-page layout-dashboard${!cur.length ? ' home-work-empty' : ''}">
    <div class="ph"><div><h1>${greet}, ${esc(S.prefs.name.split(' ')[0])}</h1><p><span class="num">${fmtFullDate(TODAY)}</span><span class="home-greeting-context"> · Here's what's happening across your workspace.</span></p></div>
      ${S.ui.currentUser?.role === 'viewer' ? '' : `<div class="acts"><button class="btn btn-secondary hide-m" data-a="invite">${ic('user-plus', 14)}Invite member</button><button class="btn btn-secondary hide-m" data-a="newProject">${ic('folder-plus', 14)}New project</button><button class="btn btn-primary" data-a="newTask" aria-label="New task">${ic('circle-check', 16)}<span class="hide-m">New task</span></button></div>`}</div>
    <div class="seg home-view-switch" role="group" aria-label="Home view"><button data-a="setHomeView" data-view="personal" aria-pressed="${personal}" class="${personal ? 'on' : ''}">My work</button><button data-a="setHomeView" data-view="team" aria-pressed="${!personal}" class="${!personal ? 'on' : ''}">Team overview</button></div>
    ${personal ? resumeBlock() : ''}
    ${tab === 'overdue' ? '' : lateCard}
    ${tab === 'upcoming' ? '' : nextCard}
    <details class="home-team-summary" ${disclosureAttributes('home:workspace-summary')}><summary>Workspace summary</summary><div class="stats" style="margin-bottom:16px">
      <button class="stat" data-a="go" data-r="projects"><span class="k">${ic('folder-kanban', 14)}Active projects</span><span class="v">${activeP.length}</span><span class="d">${activeP.filter(p => p.status === 'risk').length} at risk</span></button>
      <button class="stat" data-a="goTasks" data-f="open"><span class="k">${ic('circle-dashed', 14)}Open tasks</span><span class="v">${open.length}</span><span class="d">${open.filter(t => t.assignee === D().me).length} assigned to you</span></button>
      <button class="stat" data-a="goTasks" data-f="done"><span class="k">${ic('circle-check', 14)}Completed</span><span class="v">${doneWk.length}</span><span class="d up">Last 7 days</span></button>
      <button class="stat" data-a="goTasks" data-f="overdue"><span class="k">${ic('clock-alert', 14)}Overdue</span><span class="v" style="${over.length ? 'color:var(--red)' : ''}">${over.length}</span><span class="d ${over.length ? 'bad' : ''}">${over.length ? 'need attention' : 'all on track'}</span></button>
    </div></details>
    <div class="grid2 home-work-grid">
      <div class="stack">
        <section class="panel home-task-panel" aria-labelledby="h-mytasks">
          <div class="panel-h"><h2 id="h-mytasks">${personal ? 'My Tasks' : 'Team tasks'}</h2>
            <div class="acts"><div ${emptyPersonal ? 'hidden style="display:none"' : ''} class="seg home-task-tabs" role="tablist" aria-labelledby="h-mytasks">${[
              ['upcoming', 'Upcoming'],
              ['overdue', 'Overdue'],
              ['completed', 'Completed'],
            ]
              .map(
                ([k, n]) =>
                  `<button role="tab" aria-selected="${tab === k}" class="${tab === k ? 'on' : ''}" data-a="set" data-k="homeTab" data-v="${k}" ${k === 'upcoming' ? `aria-label="${isRussian() ? 'Предстоящие' : 'Upcoming'} · ${lists[k].length}"` : ''}><span class="home-task-tab-label">${k === 'upcoming' ? `<span class="home-tab-long">${n}</span><span class="home-tab-short" translate="no">${isRussian() ? 'Скоро' : 'Soon'}</span>` : n}</span><span class="faint num">${lists[k].length}</span></button>`,
              )
              .join('')}</div>
            <button class="ibtn ibtn-sm hide-m" data-a="go" data-r="${personal ? 'mytasks' : 'tasks'}" data-tip="${personal ? 'Open My Tasks' : 'Tasks'}" aria-label="${personal ? 'Open My Tasks' : 'Tasks'}">${ic('arrow-up-right', 15)}</button></div></div>
${tab === 'overdue' ? lateCard : tab === 'upcoming' ? nextCard : ''}
${emptyPersonal ? `<div class="home-personal-empty"><span>${isRussian() ? 'Нет личных задач' : 'No personal tasks'}</span><button class="btn btn-secondary btn-sm" data-a="go" data-r="tasks">${isRussian() ? 'Посмотреть задачи команды' : 'View team tasks'}</button></div>` : cur.length ? cur.map(t => miniRow(t, { av: false })).join('') : featured ? '' : empty(tab === 'overdue' ? 'circle-check' : 'list-checks', tab === 'overdue' ? 'Nothing overdue' : tab === 'completed' ? 'No completed tasks' : 'No upcoming tasks', tab === 'overdue' ? (personal ? 'Every task assigned to you is on schedule.' : 'No overdue team tasks.') : tab === 'completed' ? 'Completed tasks will appear here.' : personal && open.length ? (isRussian() ? `В пространстве ${uiCount(open.length, 'task')} в работе. Посмотрите задачи команды.` : `${uiCount(open.length, 'task')} open in your workspace. Explore the team's work.`) : 'Open tasks without overdue deadlines will appear here.', `${tab !== 'overdue' && lists.overdue.length ? `<button class="btn btn-secondary" data-a="set" data-k="homeTab" data-v="overdue"><span>View overdue tasks</span> (${lists.overdue.length})</button>` : personal && open.length ? '<button class="btn btn-secondary" data-a="setHomeView" data-view="team">Team overview</button>' : '<button class="btn btn-secondary" data-a="go" data-r="tasks">Browse workspace tasks</button>'}`, 'sm')}
          ${lists[tab].length > 7 ? `<button class="addrow" style="padding-left:14px;border-top:1px solid var(--divider);border-bottom:0" data-a="go" data-r="${personal ? 'mytasks' : 'tasks'}">View all ${lists[tab].length} tasks ${ic('arrow-right', 13)}</button>` : ''}
        </section>
        <section class="panel">
          <div class="panel-h"><h2>Project progress</h2><div class="acts"><button class="btn btn-sm btn-ghost" data-a="go" data-r="projects">All projects</button></div></div>
          <div class="home-projects-wrap"><table class="perm-t home-projects-table"><thead><tr><th style="padding-left:14px">Project</th><th style="text-align:left">Status</th><th style="text-align:left;width:26%">Progress</th><th style="text-align:left">Due</th><th style="text-align:right;padding-right:14px">Team</th></tr></thead><tbody>
          ${projectRows
            .map(row => {
              const p = row.project,
                pr = row.progress;
              return `<tr data-a="go" data-r="project" data-id="${p.id}" data-tab="overview"><td class="home-project-name"><a class="row home-project-link" href="${esc(appLocationPath(D(), { route: 'project', params: { id: p.id, tab: 'overview' } }))}" data-a="go" data-r="project" data-id="${esc(p.id)}" data-tab="overview" translate="no">${pIcon(p, '', 14)}<span>${esc(p.name)}</span></a></td><td class="home-project-status">${pStatus(p.status)}</td><td class="home-project-progress"><span class="row">${progBar(pr, p.status === 'risk' ? 'red' : '')}<span class="num faint" style="font-size:11.5px;width:30px">${pr}%</span></span></td><td class="home-project-due num muted">${projectDueHtml(p, { icon: true })}</td><td class="home-project-team">${avStack(p.members, 3)}</td></tr>`;
            })
            .join('')}
          </tbody></table></div>
        </section>
      </div>
      <div class="stack">
        ${
          (emptyPersonal || nextTask) && !dls.some(g => g.ts.length)
            ? ''
            : `<section class="panel home-deadlines-panel">
          <div class="panel-h"><h2>Upcoming deadlines</h2><div class="acts"><button class="btn btn-sm btn-ghost" data-a="go" data-r="calendar">${ic('calendar', 13)}Calendar</button></div></div>
          <div class="panel-b" style="padding-bottom:6px">
          ${
            dls
              .filter(g => g.ts.length)
              .map(
                g => `<div style="margin-bottom:10px"><div class="row" style="font-size:11.5px;font-weight:600;color:var(--text-2);margin-bottom:4px">${g.lab}<span class="faint" style="font-weight:500">${g.ts.length}</span></div>
            ${g.ts.slice(0, 4).map(deadlineRow).join('')}${g.ts.length > 4 ? `<details class="home-deadline-more" ${disclosureAttributes('home:deadlines:' + g.lab)}><summary class="btn btn-ghost btn-sm" translate="no"><span class="when-closed">${isRussian() ? 'Показать ещё ' + (g.ts.length - 4) : 'Show ' + (g.ts.length - 4) + ' more'}</span><span class="when-open">${isRussian() ? 'Свернуть' : 'Show less'}</span></summary>${g.ts.slice(4).map(deadlineRow).join('')}</details>` : ''}</div>`,
              )
              .join('') || '<p class="hint">Nothing due</p>'
          }
          </div>
        </section>`
        }
        <section class="panel home-activity-panel">
          <div class="panel-h"><h2>Recent activity</h2><div class="acts">${activityGroupingControl('home-activity-grouping')}<button class="btn btn-sm btn-ghost" data-a="go" data-r="activity">View all</button></div></div>
          <div class="panel-b feed lined">${activityFeed(D().activity.slice(0, 7), { proj: true })}</div>
        </section>
      </div>
    </div>
  </div>`;
}
