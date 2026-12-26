import { memberMatches } from '../shared/member-search.js';
import { teamTaskView } from '../shared/team-task-view.js';
import { segmentedControl } from '../ui/segmented-control.js';
import { knowledgeHub } from '../ui/knowledge-hub.js';
import { actionLabel } from '../ui/action-label.js';
/* ---------- MEMBERS / PROFILE / TEAMS ---------- */
import { ago, esc } from '../core/utils.js';
import { recordedActivityIndex } from '../shared/recorded-activity.js';
import { ic } from '../core/icons.js';
import { ROLES } from '../core/constants.js';
import { D, S, TM, allTasks, canSee, isOver, mem, progressOf, team, teamsList, visibleProjects } from '../core/store.js';
import { av, avStack, empty, pIcon, pStatus, progBar } from '../ui/helpers.js';
import { sortTasks } from '../shell/view-engine.js';
import { actHtml, miniRow } from '../components/task-list.js';
import { page404 } from './errors.js';
import { isRussian, t as tr, uiCount, workspaceRoleLabel } from '../core/i18n.js';
import { canManageTeams } from '../shared/workspace-permissions.js';
import { pageIntroduction } from '../ui/page-introduction.js';

const teamDescription = value => (!value || value === 'No description yet.' ? tr('No description yet.') : value);
const recordedMemberLabel = (member, times) =>
  member.id === D().me && S.ui.currentUser ? tr('Current session') : times.get(member.id) ? ago(times.get(member.id)) : tr('Activity unavailable');

const memberAccessBadge = m =>
  m.status === 'invited'
    ? '<span class="badge amber">Invited</span>'
    : m.status === 'deactivated'
      ? '<span class="badge gray">Access deactivated</span>'
      : '<span class="badge green">Access active</span>';
const memberRoleControl = (m, isAdmin) =>
  isAdmin && m.role !== 'Owner' && m.id !== D().me
    ? `<button class="pillbtn bordered" data-a="pop" data-pop="role" data-id="${esc(m.id)}" aria-label="${actionLabel('Role', m.name, workspaceRoleLabel(m.role))}">${esc(workspaceRoleLabel(m.role))}${ic('chevron-down', 12)}</button>`
    : `<span class="badge">${esc(workspaceRoleLabel(m.role))}</span>`;

function mobileMembers(members, isAdmin, activity) {
  if (!members.length)
    return `<div class="only-m member-mobile-list member-mobile-empty">${empty('search-x', 'No results found', 'No members match that search.', '', 'sm')}</div>`;
  return `<div class="only-m member-mobile-list">${members.map(m => `<article class="panel member-mobile-card" aria-labelledby="member-card-name-${esc(m.id)}"><div class="member-mobile-heading"><button class="member-mobile-open" data-a="go" data-r="member" data-id="${esc(m.id)}">${av(m.id, 'md', false, true)}<span><b id="member-card-name-${esc(m.id)}" translate="no">${esc(m.name)}</b>${m.id === D().me ? '<span class="faint" style="margin-inline-start:4px">(you)</span>' : ''}${m.title ? `<small class="member-job-title" translate="no">${isRussian() ? 'Должность' : 'Job title'} · ${esc(m.title)}</small>` : ''}<small translate="no">${esc(m.email)}</small></span></button><button class="ibtn" data-a="ctxBtn" data-ctx="member" data-id="${esc(m.id)}" aria-label="${actionLabel('Member options', m.name, m.email)}" title="${actionLabel('Member options', m.name, m.email)}">${ic('ellipsis', 15)}</button></div><div class="member-mobile-meta"><small class="muted" translate="no">${isRussian() ? 'Права' : 'Access'}</small>${memberRoleControl(m, isAdmin)}${memberAccessBadge(m)}</div><div class="row muted">${ic(TM[m.team].icon, 13)}<span ${team(m.team) ? 'translate="no"' : ''}>${esc(TM[m.team].name)}</span></div><details class="member-mobile-details"><summary>Details</summary><dl><div><dt>Active projects</dt><dd>${visibleProjects().filter(p => p.members.includes(m.id) && p.status !== 'complete').length}</dd></div><div><dt>Open tasks</dt><dd>${allTasks().filter(t => t.assignee === m.id && t.status !== 'done').length}</dd></div><div><dt>Recorded activity</dt><dd>${recordedMemberLabel(m, activity)}</dd></div></dl></details></article>`).join('')}</div>`;
}

export function pageMembers() {
  const u = S.ui;
  const q = (u.memQ || '').toLowerCase();
  const role = u.memRole || 'all';
  const ms = D().members.filter(m => (role === 'all' || m.role === role) && memberMatches(m, q, team(m.team)?.name || TM[m.team]?.name));
  const isAdmin = S.ui.currentUser?.role === 'admin';
  const tab = ['members', 'teams', 'roles'].includes(u.membersTab) ? u.membersTab : 'members';
  const activity = recordedActivityIndex(D(), visibleProjects().filter(canSee)).members;
  return `<div class="page wide" style="max-width:1200px">
    <div class="ph compact-page-head"><div><h1>Members</h1><p>${D().members.length} people in ${esc(D().ws.name)}</p></div>${isAdmin ? `<div class="acts"><button class="btn btn-primary" data-a="invite" aria-label="Add access" title="Add access">${ic('user-plus', 14)}<span class="hide-m">Add access</span></button></div>` : ''}</div>
    ${isAdmin && tab === 'roles' ? `<button class="btn btn-secondary" data-a="go" data-r="settings" data-sec="permissions" translate="no">${isRussian() ? 'Настроить права ролей' : 'Manage role permissions'}</button>` : ''}
    <div class="tabs" role="tablist" aria-label="Members" style="margin-bottom:14px">${[
      ['members', 'Members'],
      ['teams', 'Teams'],
      ['roles', isRussian() ? 'Роли и права' : 'Roles & access'],
    ]
      .map(
        ([k, n]) =>
          `<button id="members-tab-${k}" class="tab ${tab === k ? 'on' : ''}" role="tab" aria-selected="${tab === k}" aria-controls="members-panel" data-a="set" data-k="membersTab" data-v="${k}">${n}</button>`,
      )
      .join('')}</div>
    <div id="members-panel" role="tabpanel" aria-labelledby="members-tab-${tab}" tabindex="0">${
      tab === 'teams'
        ? teamsWithActions()
        : tab === 'roles'
          ? permsTable()
          : `
    <div class="member-filter-toolbar"><div class="inwrap">${ic('search', 13)}<input class="input search-sm" id="mem-q" data-in="memQ" placeholder="${isRussian() ? 'Найти участника' : 'Find a member'}" aria-describedby="member-search-help" title="${isRussian() ? 'Имя, почта, должность или команда' : 'Name, email, job title or team'}" value="${esc(u.memQ || '')}" aria-label="Search members"><span id="member-search-help" class="sr" translate="no">${isRussian() ? 'Поиск по имени, почте, должности или команде' : 'Search by name, email, job title or team'}</span></div>
      <label class="member-role-filter"><span class="sr">Filter by role</span><select class="select" data-in="memberRoleFilter" aria-label="Filter by role">${['all', ...ROLES].map(r => `<option value="${r}" ${role === r ? 'selected' : ''}>${r === 'all' ? 'All roles' : esc(workspaceRoleLabel(r))}</option>`).join('')}</select></label><span class="hint num" role="status">${ms.length} / ${D().members.length}</span>${q || role !== 'all' ? '<button class="btn btn-ghost btn-sm" data-a="clearMemberFilters">Clear filters</button>' : ''}</div>
    ${mobileMembers(ms, isAdmin, activity)}<div class="panel hide-m member-catalog-table" style="overflow-x:auto">${
      ms.length
        ? `<table class="perm-t" style="min-width:880px"><thead><tr><th style="padding-left:14px">Member</th><th style="text-align:left">Role</th><th style="text-align:left">Team</th><th>Active projects</th><th>Tasks</th><th style="text-align:left">Recorded activity</th><th style="text-align:left">Status</th><th></th></tr></thead><tbody>
    ${ms
      .map(m => {
        const ap = visibleProjects().filter(p => p.members.includes(m.id) && p.status !== 'complete').length;
        const ot = allTasks().filter(t => t.assignee === m.id && t.status !== 'done').length;
        return `<tr data-ctx="member" data-id="${m.id}"><td style="padding-left:14px"><button class="row" data-a="go" data-r="member" data-id="${m.id}" style="gap:10px;text-align:left">${av(m.id, 'md', false, true)}<span class="col"><b style="font-weight:500"><span translate="no">${esc(m.name)}</span>${m.id === D().me ? ' <span class="faint" style="font-weight:400">(you)</span>' : ''}</b>${m.title ? `<span class="member-job-title faint" translate="no">${esc(m.title)}</span>` : ''}<span class="faint" style="font-size:12px" translate="no">${esc(m.email)}</span></span></button></td>
      <td style="text-align:left">${isAdmin && m.role !== 'Owner' && m.id !== D().me ? `<button class="pillbtn bordered" data-a="pop" data-pop="role" data-id="${m.id}">${esc(workspaceRoleLabel(m.role))}${ic('chevron-down', 12)}</button>` : `<span class="pillbtn">${m.role === 'Owner' ? ic('crown', 13) : ''}${esc(workspaceRoleLabel(m.role))}</span>`}</td>
      <td style="text-align:left"><span class="row">${ic(TM[m.team].icon, 13)}<span ${team(m.team) ? 'translate="no"' : ''}>${esc(TM[m.team].name)}</span></span></td><td class="num">${ap}</td><td class="num">${ot}</td>
      <td style="text-align:left" class="muted">${recordedMemberLabel(m, activity)}</td>
      <td style="text-align:left">${m.status === 'invited' ? '<span class="badge amber"><span class="dot"></span>Invited</span>' : m.status === 'deactivated' ? '<span class="badge gray">Access deactivated</span>' : '<span class="badge green"><span class="dot"></span>Access active</span>'}</td>
      <td><button class="ibtn ibtn-sm" data-a="ctxBtn" data-ctx="member" data-id="${m.id}" aria-label="${actionLabel('Member options', m.name, m.email)}" title="${actionLabel('Member options', m.name, m.email)}">${ic('ellipsis', 14)}</button></td></tr>`;
      })
      .join('')}
    </tbody></table>`
        : empty('search-x', 'No results found', 'No members match that search.', '', 'sm')
    }</div>`
    }</div>
  </div>`;
}
export function permsTable() {
  const archivable = (S.ui.activeWorkspace || 'default') !== 'default';
  const rows = [
    ['View projects & tasks', 1, 1, 1, 1],
    ['Comment on tasks', 1, 1, 1, 0],
    ['Create and edit tasks', 1, 1, 1, 0],
    ['Create projects', 1, 1, D().ws.permissions?.createProjects !== false, 0],
    ['Create workspace', 1, 1, 1, 0],
    ['Manage sign-in access', 1, 1, 0, 0],
    ['Manage roles', 1, 1, 0, 0],
    ['Workspace settings', 1, 1, 0, 0],
    ['Archive this workspace', archivable, archivable, 0, 0],
    ['Clear workspace content', 1, 1, 0, 0],
  ];
  const selectedRole = ROLES.includes(S.ui.permissionsRole) ? S.ui.permissionsRole : 'Member';
  return `<label class="permission-role-picker"><span>${isRussian() ? 'Роль' : 'Role'}</span><select class="select" data-in="permissionsRole">${ROLES.map(role => `<option value="${role}" ${role === selectedRole ? 'selected' : ''}>${esc(workspaceRoleLabel(role))}</option>`).join('')}</select></label><div class="panel permission-matrix" style="overflow-x:auto" role="region" aria-label="Role permissions" tabindex="0"><table class="perm-t" style="min-width:560px"><caption class="sr">Roles in the current workspace</caption><thead><tr><th scope="col" style="padding-left:14px">Permission</th>${ROLES.map(r => `<th scope="col" class="${r === selectedRole ? '' : 'other-role'}">${esc(workspaceRoleLabel(r))}</th>`).join('')}</tr></thead><tbody>${rows
    .map(
      r =>
        `<tr><th scope="row" style="padding-left:14px;text-align:left;font-weight:400">${r[0]}</th>${r
          .slice(1)
          .map(
            (v, i) =>
              `<td class="${ROLES[i] === selectedRole ? '' : 'other-role'}">${v ? `<span role="img" style="color:var(--green);display:inline-flex" aria-label="Allowed">${ic('check', 15)}</span>` : `<span role="img" class="faint" style="display:inline-flex" aria-label="Not allowed">${ic('minus', 15)}</span>`}</td>`,
          )
          .join('')}</tr>`,
    )
    .join(
      '',
    )}</tbody></table></div><p class="muted">Permissions apply to the current workspace. Project visibility, commenting and editing also depend on project access.</p><details class="permission-notes"><summary>About workspace roles</summary><p class="hint">Creating a workspace makes you its owner; it does not change your role here. Guests have read-only project access.</p>${!archivable ? '<p class="hint">The original workspace cannot be archived.</p>' : ''}<p class="hint">Clearing content retains the workspace identity and member access. Archiving retains its content.</p></details>`;
}
export function teamsWithActions() {
  if (!teamsList().length || !canManageTeams(S.ui.currentUser?.role)) return teamsGrid();
  return `<div class="row" style="margin-bottom:12px"><span class="muted" style="font-size:13px">${uiCount(teamsList().length, 'team')}</span><span class="sp"></span><button class="btn btn-secondary btn-sm" data-a="newTeam">${ic('plus', 13)}New team</button></div>${teamsGrid()}`;
}

function teamsGrid() {
  const canManage = canManageTeams(S.ui.currentUser?.role);
  if (!teamsList().length)
    return `<div class="panel">${empty('users', 'No teams yet', 'An administrator can create a team to group people and projects.', canManage ? `<button class="btn btn-primary btn-sm" data-a="newTeam">${ic('plus', 14)}New team</button>` : '')}</div>`;
  return `<div class="pgrid">${teamsList()
    .map(t => {
      const ms = D().members.filter(m => m.team === t.id);
      const ps = visibleProjects().filter(p => p.team === t.id);
      return `<div class="pcard" data-a="go" data-r="team" data-id="${t.id}" role="link" tabindex="0"><div class="row"><span class="picon" style="--c:${t.c}">${ic(t.icon, 15)}</span><b style="font-weight:600;font-size:14px" translate="no">${esc(t.name)}</b></div>${t.desc && !['No description yet.', 'Описания пока нет.'].includes(t.desc) ? `<div class="desc" translate="no">${esc(t.desc)}</div>` : ''}<div class="foot"><span class="row" style="gap:4px">${ic('users', 12)}${uiCount(ms.length, 'member')}</span><span class="row" style="gap:4px">${ic('folder', 12)}${uiCount(ps.length, 'project')}</span><span class="sp"></span>${avStack(
        ms.map(m => m.id),
        4,
      )}</div></div>`;
    })
    .join('')}</div>`;
}
export function pageTeams() {
  const canManage = canManageTeams(S.ui.currentUser?.role);
  return `<div class="page teams-page"><div class="ph compact-page-head"><div><div class="row" style="gap:8px"><h1>Teams</h1>${pageIntroduction('Groups of people who work on projects together.')}</div><p class="page-description">Groups of people who work on projects together.</p></div>${canManage ? `<div class="acts"><button class="btn btn-primary" data-a="newTeam" aria-label="New team">${ic('plus', 14)}<span class="hide-m">New team</span></button></div>` : ''}</div>${teamsGrid()}</div>`;
}
export function pageTeam() {
  const t = team(S.ui.params.id);
  if (!t) return page404();
  const ms = D().members.filter(m => m.team === t.id);
  const ps = visibleProjects().filter(p => p.team === t.id);
  const key = (S.ui.activeWorkspace || 'default') + ':' + t.id;
  const view = S.ui.teamTaskView?.key === key ? S.ui.teamTaskView : {};
  const scope = view.scope === 'projects' ? 'projects' : 'assigned';
  const ts = teamTaskView(
    sortTasks(allTasks(), { f: 'due', dir: 1 }),
    ms.map(m => m.id),
    ps.filter(canSee).map(p => p.id),
    scope,
    view.page,
  );
  return `<div class="page team-page">
    <div class="ph"><div class="row team-identity" style="gap:12px"><span class="picon lg" style="--c:${t.c}">${ic(t.icon, 18)}</span><div><h1 translate="no">${esc(t.name)}</h1><p style="margin:2px 0 0" translate="no">${esc(teamDescription(t.desc))}</p></div></div>${canManageTeams(S.ui.currentUser?.role) ? `<div class="acts"><button class="btn btn-secondary" data-a="editTeam" data-id="${t.id}" aria-label="Edit team" title="Edit team">${ic('pencil', 14)}<span class="hide-m">Edit team</span></button><button class="btn btn-secondary" data-a="invite" aria-label="Add access" title="Add access">${ic('user-plus', 14)}<span class="hide-m">Add access</span></button></div>` : ''}</div>
    <div class="grid2"><div class="stack">
      <section class="panel"><div class="panel-h"><h2>Projects</h2><span class="faint">${ps.length}</span></div>${ps.map(p => `<div class="mini team-project-row" data-a="go" data-r="project" data-id="${p.id}">${pIcon(p, '', 14)}<span class="tt" translate="no">${esc(p.name)}</span>${pStatus(p.status)}<span class="row team-project-progress">${progBar(progressOf(p.id))}</span></div>`).join('') || '<div class="panel-b faint">No projects</div>'}</section>
      <section class="panel"><div class="panel-h"><h2>Open tasks</h2><span class="faint">${ts.total}</span></div><div class="panel-b team-task-scope">${segmentedControl(
        {
          label: tr('Task scope'),
          action: 'teamTaskScope',
          value: scope,
          items: [
            ['assigned', tr('Assigned to team')],
            ['projects', tr('In team projects')],
          ],
        },
      )}<p class="hint">${tr(scope === 'projects' ? 'Open tasks in this team’s visible projects, regardless of assignee.' : 'Open tasks assigned to team members, across visible projects.')}</p></div>${ts.rows.map(x => miniRow(x)).join('') || '<div class="panel-b faint">No tasks here</div>'}${ts.pages > 1 ? `<nav class="panel-b team-task-pagination" aria-label="${tr('Team task pages')}"><span class="hint" role="status">${ts.start}–${ts.end} / ${ts.total}</span><button class="btn btn-secondary btn-sm" data-a="teamTaskPage" data-page="${ts.page - 1}" ${ts.page === 0 ? 'disabled' : ''}>Previous</button><button class="btn btn-secondary btn-sm" data-a="teamTaskPage" data-page="${ts.page + 1}" ${ts.page + 1 === ts.pages ? 'disabled' : ''}>Next</button></nav>` : ''}</section>
    </div>
    <section class="panel" style="align-self:start"><div class="panel-h"><h2>Members</h2><span class="faint">${ms.length}</span></div>${ms.map(m => `<div class="mini" style="min-height:48px" data-a="go" data-r="member" data-id="${m.id}">${av(m.id, 'md', false, true)}<div class="grow"><div style="font-weight:500" translate="no">${esc(m.name)}</div><div class="faint" style="font-size:12px" translate="no">${esc(m.title)}</div></div><span class="badge">${esc(workspaceRoleLabel(m.role))}</span>${m.status === 'invited' ? '<span class="badge amber">Invited</span>' : ''}</div>`).join('')}</section></div>
  </div>`;
}
export function pageMember() {
  const m = mem(S.ui.params.id);
  if (!m) return page404();
  const activity = recordedActivityIndex(D(), visibleProjects().filter(canSee)).members;
  const ts = allTasks().filter(t => t.assignee === m.id);
  const open = ts.filter(t => t.status !== 'done');
  const done = ts.filter(t => t.status === 'done');
  const ps = visibleProjects().filter(p => p.members.includes(m.id) && p.status !== 'complete' && canSee(p));
  const acts = D()
    .activity.filter(a => a.by === m.id)
    .slice(0, 8);
  const tab = S.ui.memTab === 'completed' ? 'completed' : 'assigned';
  return `<div class="page member-profile">
    <div class="row member-profile-head" style="gap:18px;margin-bottom:22px;flex-wrap:wrap;align-items:flex-start">
      ${av(m.id, 'xl ' + (m.last != null && m.last < 5 ? 'presence' : ''), false)}
      <div class="grow member-profile-identity"><div class="row" style="gap:10px;flex-wrap:wrap"><h1 style="font-size:var(--fs-2xl);margin:0;font-weight:600;letter-spacing:-.02em" translate="no">${esc(m.name)}</h1><span class="badge">${m.role === 'Owner' ? ic('crown', 11) : ''}${esc(workspaceRoleLabel(m.role))}</span>${m.status === 'invited' ? '<span class="badge amber">Invite pending</span>' : ''}</div>
        <div class="muted" style="margin-top:3px"><span translate="no">${esc(m.title)}</span> · <span ${team(m.team) ? 'translate="no"' : ''}>${esc(TM[m.team].name)}</span></div>
        <div class="row faint" style="margin-top:8px;gap:14px;font-size:12.5px;flex-wrap:wrap"><span class="row member-profile-email" style="gap:5px">${ic('mail', 13)}<span style="user-select:all" translate="no">${esc(m.email)}</span></span>${m.tz?.trim() ? `<span class="row" style="gap:5px">${ic('map-pin', 13)}<span translate="no">${esc(m.tz)}</span></span>` : ''}<span class="row" style="gap:5px">${ic('clock', 13)}${tr('Recorded activity')}: ${recordedMemberLabel(m, activity)}</span></div></div>
      <div class="member-profile-actions"><button class="btn btn-secondary" data-a="copyText" data-text="${esc(m.email)}" aria-label="Copy email" title="Copy email">${ic('copy', 14)}<span class="hide-m">Copy email</span><span class="only-m">Copy</span></button><button class="btn btn-primary" data-a="newTask" data-assignee="${m.id}">${ic('plus', 14)}Assign task</button><button class="ibtn" data-a="ctxBtn" data-ctx="member" data-id="${m.id}" aria-label="${actionLabel('Member options', m.name, m.email)}">${ic('ellipsis', 16)}</button></div>
    </div>
    <div class="stats" style="margin-bottom:18px">
      <div class="stat"><span class="k">Active projects</span><span class="v">${ps.length}</span></div>
      <div class="stat"><span class="k">Assigned tasks</span><span class="v">${open.length}</span></div>
      <div class="stat"><span class="k">Completed tasks</span><span class="v">${done.length}</span></div>
      <div class="stat"><span class="k">Overdue</span><span class="v" style="${open.filter(isOver).length ? 'color:var(--red)' : ''}">${open.filter(isOver).length}</span></div>
    </div>
    <div class="grid2"><section class="panel"><div class="tabs" role="tablist" aria-label="Assigned tasks" style="padding:0 8px">${[
      ['assigned', `Assigned · ${open.length}`],
      ['completed', `Completed · ${done.length}`],
    ]
      .map(
        ([k, n]) =>
          `<button id="member-tasks-tab-${k}" class="tab ${tab === k ? 'on' : ''}" role="tab" aria-selected="${tab === k}" aria-controls="member-tasks-panel" data-a="set" data-k="memTab" data-v="${k}">${n}</button>`,
      )
      .join('')}</div>
      <div id="member-tasks-panel" role="tabpanel" aria-labelledby="member-tasks-tab-${tab}" tabindex="0">${(tab === 'assigned' ? sortTasks(open, { f: 'due', dir: 1 }) : done).map(t => miniRow(t, { av: false })).join('') || empty('list-checks', 'No tasks here', 'Nothing to show in this list.', '', 'sm')}</div></section>
      <div class="stack"><section class="panel"><div class="panel-h"><h2>Active projects</h2></div>${ps.map(p => `<div class="mini" data-a="go" data-r="project" data-id="${p.id}">${pIcon(p, '', 14)}<span class="tt" translate="no">${esc(p.name)}</span><span class="faint" style="font-size:12px">${p.lead === m.id ? 'Lead' : 'Member'}</span></div>`).join('') || '<div class="panel-b faint">No active projects</div>'}</section>
      ${knowledgeHub('member', m.id)}<section class="panel"><div class="panel-h"><h2>Recent activity</h2></div><div class="panel-b feed">${acts.map(a => actHtml(a)).join('') || '<span class="faint">No recent activity</span>'}</div></section></div></div>
  </div>`;
}
