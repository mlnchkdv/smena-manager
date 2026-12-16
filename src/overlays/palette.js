import { sourceSearchStatus, sourceSearchIncomplete } from '../ui/search-source-status.js';
import { shortcut } from '../ui/shortcut.js';
import { isFavorite } from '../core/favorites.js';
import { NAVIGATION_ITEMS } from '../shared/sidebar-preferences.js';
import { folderTrail } from '../shared/knowledge-tools.js';
/* ---------------- COMMAND PALETTE ---------------- */
import { MOD, clamp, esc } from '../core/utils.js';
import { LOGO, ic, wsLogo } from '../core/icons.js';
import { projectStatus } from '../core/constants.js';
import { D, S, allTasks, canSee, pColor, proj, task, visibleProjects } from '../core/store.js';
import { recentSearches, rememberSearch } from '../core/search-history.js';
import { FT, av, hl, stIcon } from '../ui/helpers.js';
import { effectiveDark } from '../core/theme.js';
import { go, render } from '../shell/render.js';
import { sortTasks, viewOf } from '../shell/view-engine.js';
import { searchAll } from '../core/search.js';
import { isRussian, t as tr, workspaceRoleLabel } from '../core/i18n.js';
import { researchSearchSummary } from '../ui/research-copy.js';
import { A } from '../actions/actions.js';
import { knowledgeCategoryLabel } from '../ui/knowledge-category.js';
import { matchesLocalizedName } from '../shared/localized-search.js';
import { knowledgeExcerpt, knowledgeSearchContext } from '../shared/knowledge-search.js';
import { highlightKnowledge } from '../ui/knowledge-highlight.js';

export function commands() {
  return [
    { id: 'c-task', name: 'Create task', icon: 'plus', kbd: 'N', run: () => A.newTask(document.body) },
    { id: 'c-proj', name: 'Create project', icon: 'folder-plus', kbd: 'P', run: () => A.newProject() },
    { id: 'c-whiteboard', name: 'Create whiteboard', icon: 'panels-top-left', run: () => A.newWhiteboard() },
    {
      id: 'c-search',
      name: 'Search workspace',
      icon: 'search',
      kbd: '/',
      run: () => {
        S.ui.palette = { q: '', mode: 'search', scope: 'all', hl: 0 };
        render();
      },
    },
    ...NAVIGATION_ITEMS.map(([route, name, icon]) => ({
      id: 'c-go-' + route,
      name: 'Go to ' + name,
      aliases: [name, tr(name)],
      icon,
      kbd: { home: 'G H', inbox: 'G I', mytasks: 'G T', projects: 'G P', calendar: 'G C', settings: 'G S' }[route],
      run: () => go(route),
    })),
    { id: 'c-app', name: 'Appearance settings', icon: 'palette', run: () => go('settings', { sec: 'appearance' }) },
    {
      id: 'c-ws',
      name: 'Switch workspace…',
      icon: 'arrow-left-right',
      run: () => {
        S.ui.palette = { q: '', mode: 'ws', hl: 0 };
        render();
        void import('../ui/workspaces.js').then(module => module.refreshWorkspaces());
      },
    },
    {
      id: 'c-dark',
      name: effectiveDark() ? 'Switch to light mode' : 'Switch to dark mode',
      icon: effectiveDark() ? 'sun' : 'moon',
      kbd: MOD + ' ⇧ L',
      run: () => A.toggleDark(),
    },
    { id: 'c-inv', name: 'Invite member', icon: 'user-plus', run: () => A.invite() },
    { id: 'c-side', name: 'Toggle sidebar', icon: 'panel-left', kbd: '[', run: () => A.toggleSide() },
    { id: 'c-keys', name: 'Keyboard shortcuts', icon: 'keyboard', kbd: '?', run: () => A.shortcuts() },
    { id: 'c-out', name: 'Sign out', icon: 'log-out', run: () => A.signOut() },
  ];
}
export function paletteItems() {
  const pl = S.ui.palette;
  pl.knowledgeStatus = '';
  pl.fileStatus = '';
  pl.whiteboardStatus = '';
  pl.researchStatus = '';
  const q = pl.q.trim();
  const ql = q.toLowerCase();
  const groups = [];
  if (pl.mode === 'ws') {
    groups.push({
      name: 'Switch workspace',
      items: (S.ui.availableWorkspaces || [])
        .filter(w => !w.archived && (!q || `${w.name} ${w.url}`.toLowerCase().includes(ql)))
        .map(w => ({
          html: `${wsLogo({ ...w, name: w.name || '?' }, 20)}`,
          name: w.id === S.ui.activeWorkspace ? D().ws.name : w.name,
          authoredName: true,
          sub: `${w.url} · ${workspaceRoleLabel(w.role)}`,
          authoredSub: true,
          run: () => A.switchWs({ dataset: { v: w.id } }),
        })),
    });
    return groups;
  }
  if (q && (pl.mode === 'cmd' || ['all', 'research'].includes(pl.scope)) && /^(research|исследован)/i.test(q.trim())) {
    const projects = visibleProjects().filter(p => !p.archived && canSee(p));
    if (projects.length)
      groups.push({
        name: 'Research records',
        items: projects.map(p => ({
          icon: 'flask-conical',
          name: (isRussian() ? 'Открыть исследования' : 'Open research') + ' · ' + p.name,
          authoredName: true,
          run: () => go('project', { id: p.id, tab: 'research' }),
        })),
      });
  }
  if (pl.mode === 'cmd') {
    const cmds = commands().filter(c => matchesLocalizedName(c.name, q, tr, c.aliases));
    if (!q) {
      groups.push({ name: 'Suggestions', items: cmds.slice(0, 3).concat(cmds.filter(c => c.id === 'c-dark' || c.id === 'c-ws')) });
      const recent = sortTasks(
        allTasks().filter(t => t.assignee === D().me || isFavorite('task', t)),
        { f: 'updated', dir: 1 },
      ).slice(0, 4);
      if (recent.length)
        groups.push({
          name: 'Recent tasks',
          items: recent.map(t => ({
            html: stIcon(t.status),
            name: t.title,
            authoredName: true,
            sub: proj(t.project).name,
            authoredSub: true,
            r: t.key,
            run: () => A.openTask({ dataset: { id: t.id } }),
          })),
        });
      groups.push({ name: 'Navigation', items: cmds.filter(c => c.id.startsWith('c-') && c.name.startsWith('Go to')) });
      return groups;
    }
    if (cmds.length) groups.push({ name: 'Commands', items: cmds.slice(0, 5) });
  }
  const r = searchAll(q, { consumer: 'palette' });
  pl.knowledgeStatus = r.knowledgeStatus;
  pl.fileStatus = r.fileStatus;
  pl.whiteboardStatus = r.whiteboardStatus;
  pl.researchStatus = r.researchStatus;
  const sc = pl.mode === 'search' ? pl.scope : 'all';
  const lim = sc === 'all' ? 4 : 12;
  if (pl.mode === 'search' && !q) {
    const projects = visibleProjects().filter(canSee);
    const project = projects.find(project => S.ui.route === 'project' && project.id === S.ui.params.id) || projects[0];
    const openProject = (tab, highPriority = false) => {
      const current = project && proj(project.id);
      if (!current || current.archived || !canSee(current)) return go('projects');
      if (highPriority) {
        const view = viewOf('p:' + current.id);
        view.q = '';
        view.filters = [{ f: 'priority', op: 'is', v: ['urgent', 'high'] }];
      }
      go('project', { id: current.id, tab });
    };
    groups.push({
      name: 'Recent searches',
      items: recentSearches().map(s => ({
        icon: 'history',
        name: s,
        authoredName: true,
        run: () => {
          pl.q = s;
          pl.hl = 0;
          render();
        },
      })),
    });
    groups.push({
      name: 'Suggested',
      items: [
        { icon: 'clock-alert', name: 'Overdue tasks', run: () => A.goTasks({ dataset: { f: 'overdue' } }) },
        { icon: 'user', name: 'Tasks assigned to me', run: () => go('mytasks') },
        ...(project
          ? [
              { icon: 'signal-high', name: `${tr('High priority in')} ${project.name}`, authoredName: true, run: () => openProject('list', true) },
              { icon: 'paperclip', name: `${tr('Files in')} ${project.name}`, authoredName: true, run: () => openProject('files') },
            ]
          : []),
      ],
    });
    return groups;
  }
  if (!q) return groups;
  if (sc === 'all' || sc === 'tasks')
    groups.push({
      name: 'Tasks',
      items: r.tasks.slice(0, lim).map(t => ({
        html: stIcon(t.status),
        name: t.title,
        authoredName: true,
        sub: proj(t.project).name,
        authoredSub: true,
        r: t.key,
        run: () => A.openTask({ dataset: { id: t.id } }),
      })),
    });
  if (sc === 'all' || sc === 'projects')
    groups.push({
      name: 'Projects',
      items: r.projects.slice(0, lim).map(p => ({
        html: `<span class="pdot" style="--c:${pColor(p)}"></span>`,
        name: p.name,
        authoredName: true,
        sub: projectStatus(p.status).name,
        run: () => go('project', { id: p.id }),
      })),
    });
  if (sc === 'all' || sc === 'people')
    groups.push({
      name: 'People',
      items: r.people
        .slice(0, lim)
        .map(m => ({ html: av(m.id, 'sm', false), name: m.name, authoredName: true, sub: m.title, authoredSub: true, run: () => go('member', { id: m.id }) })),
    });
  if (sc === 'all' || sc === 'files')
    groups.push({
      name: 'Files',
      items: r.files.slice(0, lim).map(f => ({
        icon: (FT[f.type] || FT.other).i,
        name: f.name,
        authoredName: true,
        sub: proj(f.project)?.name || f.projectName || '',
        authoredSub: true,
        r: f.size,
        run: () => A.previewFile({ dataset: { id: f.id }, closest: () => null }),
      })),
    });
  if (sc === 'all' || sc === 'comments')
    groups.push({
      name: 'Comments',
      items: r.comments.slice(0, lim).map(c => ({
        html: av(c.by, 'sm', false),
        name: c.text,
        authoredName: true,
        sub: task(c.task).title,
        authoredSub: true,
        run: () => A.openTask({ dataset: { id: c.task } }),
      })),
    });
  if (sc === 'all' || sc === 'knowledge')
    groups.push({
      name: 'Knowledge base',
      items: r.knowledge.slice(0, lim).map(note => ({
        icon: 'file-text',
        name: note.title || 'Untitled note',
        authoredName: !!note.title,
        sub: [
          folderTrail(note.folderId, new Map(D().knowledgeFolders.map(folder => [folder.id, folder])))
            .map(folder => folder.name)
            .join(' / ') || tr('No folder'),
          knowledgeSearchContext(note, q)?.label === 'Import metadata'
            ? tr('Match in import metadata')
            : knowledgeExcerpt(note, q, 140) || knowledgeCategoryLabel(note.category),
        ]
          .filter(Boolean)
          .join(' · '),
        authoredSub: true,
        highlightSub: true,
        run: () => A.goKnowledgeNote({ dataset: { id: note.id, query: q } }),
      })),
    });
  if (sc === 'all' || sc === 'bookmarks')
    groups.push({
      name: 'Bookmarks',
      items: r.bookmarks.slice(0, lim).map(link => ({
        icon: 'bookmark',
        name: link.title || link.url,
        authoredName: true,
        sub: link.site_name || link.url,
        authoredSub: true,
        run: () => A.goBookmark({ dataset: { id: link.id } }),
      })),
    });
  const out = groups.filter(g => g.items.length);
  if (sc === 'all' || sc === 'whiteboards') {
    const items = (r.whiteboards || []).slice(0, lim).map(board => ({
      icon: 'panels-top-left',
      name: board.name,
      authoredName: true,
      sub: board.desc || tr('Whiteboards'),
      authoredSub: true,
      run: () => go('whiteboard', { id: board.id }),
    }));
    if (items.length) out.push({ name: 'Whiteboards', items });
  }
  if ((sc === 'all' || sc === 'research') && r.research.length) {
    out.push({
      name: 'Research records',
      items: r.research.slice(0, lim).map(record => ({
        icon: 'flask-conical',
        name: record.title,
        authoredName: true,
        sub: researchSearchSummary(record),
        authoredSub: true,
        run: () => {
          S.ui.searchQ = q;
          S.ui.searchCat = sc;
          go('project', { id: record.projectId, tab: 'research', researchId: record.id }, { materialSource: 'search' });
        },
      })),
    });
  }
  out.push({
    name: '',
    items: [
      {
        icon: 'search',
        name: tr(`View all results for “${q}”`),
        authoredName: true,
        run: () => {
          S.ui.searchQ = q;
          S.ui.searchCat = sc;
          rememberSearch(q);
          go('search');
        },
      },
    ],
  });
  return out;
}
export function paletteHtml() {
  const pl = S.ui.palette;
  const groups = paletteItems();
  const flat = groups.flatMap(g => g.items);
  pl._flat = flat;
  pl.hl = clamp(pl.hl, 0, Math.max(flat.length - 1, 0));
  let idx = 0;
  const ph =
    pl.mode === 'search' ? 'Search tasks, projects, knowledge, bookmarks, and files…' : pl.mode === 'ws' ? 'Find a workspace…' : 'Type a command or search…';
  const inputLabel = pl.mode === 'search' ? 'Search workspace' : pl.mode === 'ws' ? 'Switch workspace' : 'Command menu';
  const scopes = [
    ['all', 'All', 'layers'],
    ['tasks', 'Tasks', 'circle-check'],
    ['projects', 'Projects', 'folder'],
    ['people', 'People', 'users'],
    ['files', 'Files', 'paperclip'],
    ['comments', 'Comments', 'message-square'],
    ['knowledge', 'Knowledge base', 'library-big'],
    ['bookmarks', 'Bookmarks', 'bookmark'],
    ['whiteboards', 'Whiteboards', 'panels-top-left'],
    ['research', 'Research records', 'flask-conical'],
  ];
  return `<div class="palette" role="dialog" aria-modal="true" aria-label="${esc(tr(inputLabel))}: ${esc(D().ws.name)}">
    <div class="pal-in">${ic(pl.mode === 'search' ? 'search' : 'command', 17)}${pl.mode !== 'cmd' ? `<span class="badge" style="flex-shrink:0">${pl.mode === 'search' ? 'Search' : 'Workspace'}</span>` : ''}<input id="pal-in" data-in="palQ" value="${esc(pl.q)}" placeholder="${ph}" aria-label="${esc(tr(inputLabel))}: ${esc(D().ws.name)}" autocomplete="off" role="combobox" aria-expanded="true" aria-controls="pal-list" ${flat.length ? `aria-activedescendant="pi-${pl.hl}"` : ''}><button class="ibtn pal-close" data-a="closePalette" aria-label="Close" title="Close">${ic('x', 16)}<kbd>Esc</kbd></button></div>
    <p class="hint pal-context" title="${esc(D().ws.name)} · ${esc(D().ws.url)}" translate="no">${esc(D().ws.name)} · ${esc(D().ws.url)}</p>
    ${
      pl.mode === 'search'
        ? `<div class="pal-scope-picker"><label class="sr" for="pal-scope">${isRussian() ? 'Область поиска' : 'Search scope'}</label><select id="pal-scope" data-in="palScope">${scopes.map(([k, n]) => `<option value="${k}" ${(pl.scope || 'all') === k ? 'selected' : ''}>${esc(tr(n))}</option>`).join('')}</select></div><div class="pal-scope" role="tablist">${scopes
            .map(([k, n, i]) => `<button role="tab" class="${pl.scope === k ? 'on' : ''}" data-a="palScope" data-v="${k}">${ic(i, 12)}${n}</button>`)
            .join('')}</div>`
        : ''
    }
    <div class="pal-results" id="pal-results" role="region" aria-label="${esc(tr('Search results'))}" tabindex="0">${sourceSearchStatus(pl, pl.mode === 'search' ? pl.scope || 'all' : 'all')}
    <div class="pal-list" id="pal-list" role="listbox">${
      flat.length
        ? groups
            .map(
              g =>
                `<div class="pal-group">${g.name ? `<div class="pal-sec">${g.name}</div>` : ''}${g.items
                  .map(it => {
                    const i = idx++;
                    return `<div class="pi ${i === pl.hl ? 'hl' : ''}" id="pi-${i}" role="option" aria-selected="${i === pl.hl}" tabindex="-1" data-a="palRun" data-i="${i}" data-hover-i="${i}">${it.html || ic(it.icon || 'circle', 15)}<span class="pi-main"><span class="pi-name trunc" ${it.authoredName ? 'translate="no"' : ''}>${hl(it.name, pl.q.trim())}</span>${it.sub ? `<span class="sub" ${it.authoredSub ? 'translate="no"' : ''}>${it.highlightSub ? highlightKnowledge(it.sub, pl.q.trim()) : esc(it.sub)}</span>` : ''}</span><span class="r">${it.r ? `<span class="mono" translate="no">${esc(it.r)}</span>` : ''}${
                      it.kbd ? shortcut(it.kbd) : ''
                    }</span></div>`;
                  })
                  .join('')}</div>`,
            )
            .join('')
        : sourceSearchIncomplete(pl, pl.mode === 'search' ? pl.scope || 'all' : 'all')
          ? `<p class="hint" role="status" translate="no">${document.documentElement.lang === 'ru' ? 'Поиск не завершён.' : 'Search is incomplete.'}</p>`
          : `<div class="empty-state sm"><div class="glyph">${ic('search-x', 18)}</div><h2 class="es-h">No results found</h2><p>Try a different keyword, or press Tab to search everything.</p></div>`
    }</div></div>
    <div class="pal-f"><span><kbd>↑</kbd><kbd>↓</kbd>navigate</span><span><kbd>↵</kbd>select</span>${pl.mode === 'cmd' ? '<span><kbd>Tab</kbd>search mode</span>' : '<span><kbd>⌫</kbd>back to commands</span>'}<span class="sp" style="flex:1"></span><span>${LOGO(12)}</span></div>
  </div>`;
}
