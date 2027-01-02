import { readLayoutPreference } from '../core/view-layout-preferences.js';
import { disclosureAttributes } from '../ui/disclosure.js';
import { refreshGraphListKeyboard } from '../ui/graph-list-keyboard.js';
import { diagramViewsControl } from '../ui/diagram-views.js';
import { pageIntroduction } from '../ui/page-introduction.js';
import { preparePersonalGraph, activeDiagramView } from '../core/diagram-view-state.js';
import { graphEntryPlan } from '../shared/graph-entry-plan.js';
import { diagramPreferences } from '../shared/diagram-views.js';
import { D, S, visibleProjects } from '../core/store.js';
import { esc } from '../core/utils.js';
import { isRussian, t as tr, registerRussianLabels, uiCount } from '../core/i18n.js';
import { ic } from '../core/icons.js';
import { empty } from '../ui/helpers.js';
import { ENTITY_ICONS, ENTITY_LABELS, graphOptions, relationsPanel } from '../ui/relations.js';
import { workspaceGraph } from '../shared/relations.js';
import { graphView } from '../shared/graph-view.js';
import { highlightKnowledge } from '../ui/knowledge-highlight.js';
import { graphListContext } from '../shared/graph-list-context.js';
import { GRAPH_KINDS, graphTopologyKey } from '../shared/graph-layout.js';
import { mountGraph } from '../features/graph-renderer.js';
import { render } from '../shell/render.js';
import { graphListPage, graphReadModel } from '../core/graph-query-state.js';
import { clusterGraph } from '../shared/graph-clusters.js';
import { prepareGraphClusters } from '../core/graph-clusters.js';
import { catalogFilterFooter } from '../ui/collection-layout.js';
import { filterSummaryLabel } from '../ui/filter-criteria.js';
import '../features/graph-actions.js';
registerRussianLabels({
  'Physics enabled': 'Физика включена',
  'Physics disabled': 'Физика выключена',
  'Full graph': 'Полный граф',
  'Moving connected nodes': 'Перемещаем связанных узлов',
  'Pinned nodes stay in place. Unpin to move with the cluster.': 'Закреплённые узлы остаются на месте. Снимите закрепление для перемещения с кластером.',
});

function graphFilters(ui, center, count) {
  return `<div class="graph-filter-panel" id="graph-filters" ${ui.graphFiltersOpen ? '' : 'hidden'}>
    <label class="field"><span class="label">Material type</span><select class="select" data-in="graphFilter" data-field="graphKind" aria-label="Material type"><option value="">All types</option>${Object.entries(
      ENTITY_LABELS,
    )
      .map(([kind, label]) => `<option value="${kind}" ${ui.graphKind === kind ? 'selected' : ''}>${label}</option>`)
      .join('')}</select></label>
    <label class="field"><span class="label">Project</span><select class="select" data-in="graphFilter" data-field="graphProject" aria-label="Project"><option value="">All projects</option>${visibleProjects()
      .map(project => `<option value="${esc(project.id)}" ${ui.graphProject === project.id ? 'selected' : ''} translate="no">${esc(project.name)}</option>`)
      .join('')}</select></label>
    <div class="graph-filter-checks"><label class="row"><input type="checkbox" data-in="graphCheck" data-field="graphConnected" ${ui.graphConnected === 'yes' ? 'checked' : ''}>Connected only</label><label class="row"><input type="checkbox" data-in="graphCheck" data-field="graphArchive" ${ui.graphArchive === 'yes' ? 'checked' : ''}>Include archived</label></div>
    ${center ? `<label class="field graph-depth"><span class="label">Depth</span><select class="select" data-in="graphFilter" data-field="graphDepth" aria-label="Depth"><option value="1" ${String(ui.graphDepth || 1) === '1' ? 'selected' : ''}>1</option><option value="2" ${String(ui.graphDepth) === '2' ? 'selected' : ''}>2</option></select></label>` : ''}
    ${catalogFilterFooter('resetGraphFilters', count, 'toggleGraphFilters')}
  </div>`;
}

function graphGroupInfo(node) {
  return [
    isRussian() ? 'Группа' : 'Group',
    `${node.memberCount}`,
    tr(ENTITY_LABELS[node.dominantKind] || 'Materials'),
    `${isRussian() ? 'внутренних связей' : 'internal links'}: ${node.internalEdges}`,
    `${isRussian() ? 'внешних связей' : 'external links'}: ${node.externalEdges}`,
  ].join(' · ');
}
function graphGroupButton(node, list = false) {
  return `<button class="${list ? 'graph-list-item graph-group-item' : 'btn btn-secondary btn-sm'}" data-a="expandGraphCluster" data-cluster="${esc(node.clusterId)}" data-first-key="${esc(node.members[0])}" aria-label="${esc((isRussian() ? 'Раскрыть группу: ' : 'Expand group: ') + node.title + '. ' + graphGroupInfo(node))}">${ic('layers', 16)}<span class="graph-list-copy"><strong translate="no">${esc(node.title)}</strong><small translate="no">${esc(graphGroupInfo(node))}</small></span></button>`;
}
function selectionTitle(title) {
  const tail = title.length > 27 && title.match(/\s\S{1,9}\s\S{1,10}$/u)?.[0];
  if (!tail) return esc(title);
  return `<span class="graph-title-prefix">${esc(title.slice(0, -tail.length))}</span><span>${esc(tail)}</span>`;
}
function graphDetails(node, view) {
  if (!node) return '';
  const connected = view.edges.some(edge => edge.from === node.key || edge.to === node.key);
  const filtered = (!connected && view.neighborKeys?.includes(node.key)) || S.ui.graphKind || S.ui.graphProject || S.ui.graphConnected === 'yes';
  const pinned = diagramPreferences(S.prefs.diagramViews).pins.some(p => p.id === node.key);
  const context = graphListContext(node, tr(ENTITY_LABELS[node.kind]), tr('No folder'));
  const back = S.ui.graphInspectorExpanded && S.ui.graphView !== 'list' ? (isRussian() ? 'К карте' : 'Back to map') : '';
  const description = node.item.summary || node.item.description || node.item.url;
  return `<aside class="graph-detail ${S.ui.graphInspectorExpanded ? 'is-expanded' : ''}" aria-label="Material details"><div class="graph-detail-primary"><div class="graph-detail-head"><span class="badge">${ic(ENTITY_ICONS[node.kind], 12)}${ENTITY_LABELS[node.kind]}</span><button class="ibtn graph-detail-expand" data-a="toggleGraphInspector" aria-pressed="${!!S.ui.graphInspectorExpanded}" aria-label="${back || 'Expand or reduce details'}">${back ? `<span class="graph-return" translate="no">${back}</span>` : ''}${ic(S.ui.graphInspectorExpanded ? 'chevron-down' : 'chevron-up', 15)}</button><button class="ibtn" data-a="clearGraphSelection" aria-label="Close material details">${ic('x', 15)}</button></div>
    <div class="graph-selection-title"><h2 translate="no" title="${esc(node.title)}">${selectionTitle(node.title)}</h2>${context ? `<small translate="no">${esc(context)}</small>` : ''}</div>
    <div class="graph-detail-actions"><button class="btn btn-primary btn-sm" data-a="openRelatedEntity" data-key="${esc(node.key)}">Open material</button><button class="ibtn" data-a="toggleGraphPin" data-key="${esc(node.key)}" aria-pressed="${pinned}" aria-label="${tr(pinned ? 'Unpin node' : 'Pin node')}">${ic('pin', 14)}</button>${connected || view.neighborKeys?.includes(node.key) ? `<button class="btn btn-secondary btn-sm" data-a="showGraph" data-key="${esc(node.key)}">${connected ? 'Local graph' : isRussian() ? 'Показать соседей' : 'Show neighbors'}</button>` : ''}</div></div>
    ${pinned ? '<p class="hint">Pinned nodes stay in place. Unpin to move with the cluster.</p>' : ''}${description ? `<details class="graph-description-disclosure"><summary>Description</summary><p class="graph-description" translate="no">${esc(description)}</p></details>` : ''}
    ${!connected || S.ui.graphView === 'list' ? '' : '<button class="btn btn-ghost btn-sm" data-a="graphControl" data-command="selection">Focus connections</button>'}
    ${relationsPanel(node.key, false, false, { connected, filtered })}
  </aside>`;
}

export function pageGraph() {
  requestAnimationFrame(refreshGraphListKeyboard);
  const ui = S.ui,
    center = ui.params.center || '';
  preparePersonalGraph(center);
  const focusOwner = JSON.stringify([S.ui.currentUser?.id, D().ws.id || D().ws.url]);
  if (ui.graphFocusOwner !== focusOwner) {
    ui.graphFocusOwner = focusOwner;
    ui.graphFocus = readLayoutPreference('graph-focus', false);
  }

  prepareGraphClusters();
  const remote = graphReadModel('view');
  const pending = !!remote && !remote.view;
  const view = remote
    ? remote.view || { nodes: [], edges: [], total: 0 }
    : graphView(workspaceGraph(D(), { ...graphOptions(), includeArchived: ui.graphArchive === 'yes' }), {
        center,
        page: graphListPage(),
        depth: ui.graphDepth || 1,
        query: ui.graphQuery,
        kind: ui.graphKind,
        project: ui.graphProject,
        connectedOnly: ui.graphConnected === 'yes',
      });
  const selected = view.nodes.find(node => node.key === ui.graphSelected) || (!ui.graphSelectionClosed && view.nodes.find(node => node.key === center)) || null;
  const entry = graphEntryPlan(view, {
    preference: ui.graphClustersChosen ? ui.graphClustersEnabled : undefined,
    savedView: !!activeDiagramView('graph'),
    center,
    query: ui.graphQuery || '',
  });
  ui.graphClustersEnabled = entry.grouped;
  ui.graphClustersAutomatic = entry.automatic;
  const clustered = ui.graphClustersEnabled
    ? clusterGraph(view, {
        expanded: ui.graphClustersExpanded,
        selected: selected?.key,
        reveal: !!center || !!ui.graphQuery?.trim(),
        dense: entry.dense && !activeDiagramView('graph'),
        label: (group, members) => {
          const colon = group.indexOf(':'),
            kind = group.slice(0, colon),
            id = group.slice(colon + 1);
          return kind === 'project'
            ? D().projects.find(project => project.id === id)?.name || members[0].title
            : kind === 'note-folder'
              ? D().knowledgeFolders.find(folder => folder.id === id)?.name || tr('Notes')
              : kind === 'bookmark-folder'
                ? D().linkFolders?.find(folder => folder.id === id)?.name || tr('Bookmarks')
                : tr(ENTITY_LABELS[id] || 'Materials');
        },
      })
    : view;
  const list = ui.graphView === 'list';
  const displayState = [
    tr('Graph appearance'),
    tr(S.prefs.graphSimple ? 'Simplified graph' : 'Full graph'),
    tr(S.prefs.graphPhysics ? 'Physics enabled' : 'Physics disabled'),
  ].join('. ');
  const activeFilters = [ui.graphKind, ui.graphProject, ui.graphConnected, ui.graphArchive, center && Number(ui.graphDepth) === 2].filter(Boolean).length;
  const activeContext = [
    center ? `${tr('Local graph')}: ${view.nodes.find(node => node.key === center)?.title || tr(pending ? 'Loading…' : 'Material unavailable')}` : '',
    center ? `${tr('Depth')}: ${Number(ui.graphDepth) === 2 ? 2 : 1}` : '',
    ui.graphKind ? tr(ENTITY_LABELS[ui.graphKind]) : '',
    ui.graphProject ? visibleProjects().find(p => p.id === ui.graphProject)?.name : '',
    ui.graphConnected ? tr('Connected only') : '',
    ui.graphArchive ? tr('Include archived') : '',
  ]
    .filter(Boolean)
    .map(esc)
    .join(' · ');
  if (!list && view.nodes.length)
    mountGraph(
      clustered,
      selected?.key,
      center,
      key => {
        const cluster = clustered.clusters?.find(cluster => cluster.key === key);
        if (cluster) {
          ui.graphClustersExpanded = [...(ui.graphClustersExpanded || []), cluster.clusterId];
          render();
          return;
        }
        ui.graphSelected = key;
        ui.graphSelectionClosed = false;
        render();
        if (matchMedia('(max-width: 1100px)').matches)
          requestAnimationFrame(() => document.querySelector('.graph-detail')?.scrollIntoView({ block: 'nearest', behavior: 'auto' }));
      },
      !!S.prefs.graphSimple,
      !!S.prefs.graphPhysics,
      S.prefs.motion === 'reduce' || (S.prefs.motion === 'system' && matchMedia('(prefers-reduced-motion: reduce)').matches),
      `${S.ui.currentUser?.id}:${D().ws.id || D().ws.url}`,
    );
  const entryGuide = entry.dense
    ? `<details class="graph-entry-guide" ${disclosureAttributes('graph:entry')}><summary translate="no">${isRussian() ? 'Начать исследование графа' : 'Explore this graph'}${entry.automatic ? ' · ' + (isRussian() ? 'сгруппирован автоматически' : 'grouped automatically') : ''}</summary><div class="row wrap" translate="no">${entry.entries.map(item => `<button class="btn btn-secondary btn-sm graph-entry-center" data-a="graphEntryCenter" data-key="${esc(item.key)}" title="${esc(item.title)}"><strong class="trunc">${esc(item.title)}</strong><span class="hint">${item.count} · ${isRussian() ? 'показано' : 'shown'}</span></button>`).join('')}${entry.automatic ? `<button class="btn btn-ghost btn-sm" data-a="toggleGraphClusters">${isRussian() ? 'Показать отдельные узлы' : 'Show individual nodes'}</button>` : ''}</div><p class="hint" translate="no">${isRussian() ? 'Выберите связанную группу для локального просмотра. Подсчёт относится к показанным материалам; поиск и фильтры охватывают весь доступный граф.' : 'Choose a connected set for a local view. Counts refer to displayed materials; search and filters cover the accessible graph.'}</p></details>`
    : '';
  const clusterControls = ui.graphClustersEnabled
    ? `<details class="graph-cluster-tools" ${disclosureAttributes('graph:clusters')}><summary translate="no">${isRussian() ? 'Группы загруженных материалов' : 'Groups of loaded materials'} · ${clustered.clusters?.length || 0}</summary><div class="row wrap"><button class="btn btn-ghost btn-sm" data-a="collapseGraphClusters" translate="no">${isRussian() ? 'Свернуть все группы' : 'Collapse all groups'}</button>${(clustered.clusters || []).map(cluster => graphGroupButton(cluster)).join('')}</div><p class="hint" translate="no">${isRussian() ? 'Поиск, выбор материала и локальный граф раскрывают соответствующие узлы. Группируется только текущее загруженное окно. Раскройте группу или отключите группировку для просмотра отдельных материалов.' : 'Search, material selection and the local graph reveal matching nodes. Only the current loaded window is grouped. Expand a group or turn grouping off to view individual materials.'}</p></details>`
    : '';
  const controls = `<div class="graph-controls"><button class="ibtn graph-touch-control" data-a="toggleGraphInteraction" aria-pressed="${!!ui.graphInteract}" aria-label="${isRussian() ? (ui.graphInteract ? 'Режим: граф' : 'Режим: прокрутка') : ui.graphInteract ? 'Mode: graph' : 'Mode: page scroll'}" title="${isRussian() ? 'Управление графом или прокрутка страницы' : 'Graph interaction or page scrolling'}">${ic('hand', 15)}</button><button class="ibtn" data-a="graphControl" data-command="in" aria-label="Zoom in">${ic('plus', 15)}</button><button class="ibtn" data-a="graphControl" data-command="out" aria-label="Zoom out">${ic('minus', 15)}</button><button class="ibtn" data-a="graphControl" data-command="fit" aria-label="Fit graph">${ic('maximize', 15)}</button><button class="ibtn" data-a="graphControl" data-command="repack" aria-label="${isRussian() ? 'Упаковать под экран' : 'Pack for screen'}" title="${isRussian() ? 'Упаковать под экран' : 'Pack for screen'}">${ic('layout-grid', 15)}</button></div>`;
  const contexts = view.nodes.map(node =>
    [tr(ENTITY_LABELS[node.kind]), node.context || (node.kind === 'note' ? tr('No folder') : '')].filter(Boolean).join(' · '),
  );
  const term = ui.graphQuery?.trim() || '';
  const matchIndex = selected ? view.nodes.indexOf(selected) : -1;
  const resultIdentity = node => {
    const title = Array.from(node.title);
    const split = title.length > 25 ? title.length - 13 : title.length;
    const kind = esc(tr(ENTITY_LABELS[node.kind]));
    return `<span class="graph-result-identity" translate="no" title="${kind} · ${esc(node.title)}"><span class="sr">${kind} · </span>${ic(ENTITY_ICONS[node.kind], 13)}<bdi>${esc(title.slice(0, split).join(''))}</bdi>${split < title.length ? `<bdi dir="ltr">${esc(title.slice(split).join(''))}</bdi>` : ''}</span>`;
  };
  const stepResult = direction => {
    const back = direction < 0;
    const target = view.nodes[(matchIndex < 0 ? (back ? view.nodes.length - 1 : 0) : matchIndex + direction + view.nodes.length) % view.nodes.length];
    const label = back ? (isRussian() ? 'Предыдущий результат' : 'Previous result') : isRussian() ? 'Следующий результат' : 'Next result';
    return `<button class="ibtn" data-a="stepGraphResult" data-step="${direction}" data-key="${esc(target.key)}" aria-label="${label}" title="${label}">${ic(back ? 'chevron-left' : 'chevron-right', 16)}</button>`;
  };
  const displayContext = node => {
    const value = graphListContext(node, tr(ENTITY_LABELS[node.kind]), tr('No folder'));
    const at = term ? value.toLowerCase().indexOf(term.toLowerCase()) : -1;
    return at > 15 && !node.title.toLowerCase().includes(term.toLowerCase()) ? '…' + value.slice(at - 10) : value;
  };
  const signatures = view.nodes.map((node, index) => `${node.title}\n${contexts[index]}`);
  const navigator = `<details class="ui-menu graph-find"><summary class="btn btn-secondary btn-sm" aria-label="Center node" title="Center node">${ic('locate', 16)}<span>Center node</span></summary><div><p class="hint" translate="no">${isRussian() ? 'Найти и приблизить узел, не меняя фильтры.' : 'Locate and center a node without changing filters.'}</p><div class="graph-locator"><label for="graph-locate">Center node</label><select class="select" id="graph-locate" data-in="graphLocate" data-searchable data-preserve-search><option value="">Choose material</option>${view.nodes
    .map((node, index) => {
      const duplicate = signatures.filter(signature => signature === signatures[index]).length > 1;
      const context = contexts[index] + (duplicate ? ` · #${signatures.slice(0, index + 1).filter(signature => signature === signatures[index]).length}` : '');
      return `<option value="${esc(node.key)}" data-context="${esc(context)}" ${selected?.key === node.key ? 'selected' : ''} translate="no">${esc(node.title)}</option>`;
    })
    .join('')}</select></div></div></details>`;
  const legend =
    Object.entries(GRAPH_KINDS)
      .filter(([kind]) => clustered.nodes.some(node => node.kind === kind))
      .map(
        ([kind, meta]) =>
          `<span class="graph-kind" style="--node-color:var(${meta.color})">${ic(meta.icon, 12)}<span>${kind === 'group' ? (isRussian() ? 'Группа материалов' : 'Material group') : ENTITY_LABELS[kind]}</span></span>`,
      )
      .join('') +
    `<span class="graph-key-line"><span aria-hidden="true">→</span><span>Manual connection</span></span><span class="graph-key-line"><span aria-hidden="true">┄</span><span>Automatic connection</span></span>${S.prefs.graphSimple ? '<span class="hint">Simple view hides arrows. Dashed lines are automatic connections. Select a material for details.</span>' : ''}`;
  return `<div class="graph-page${ui.graphFocus ? ' is-focused' : ''}${ui.graphInteract ? ' is-interactive' : ''}">
<header class="graph-head"><div class="graph-title"><h1>Graph</h1>${pageIntroduction("Explore connections between your team's materials.", `<p><strong>Material types</strong></p><div class="graph-legend" aria-label="Material types">${legend}</div>`, 'graph-legend-disclosure')}</div><div class="row">${diagramViewsControl('graph')}<button class="btn btn-secondary btn-sm" data-a="toggleGraphFocus" aria-pressed="${!!ui.graphFocus}" aria-label="${ui.graphFocus ? 'Exit focus mode' : 'Focus mode'}">${ic(ui.graphFocus ? 'minimize' : 'maximize', 14)}<span class="graph-focus-long">${ui.graphFocus ? 'Exit focus mode' : 'Focus mode'}</span><span class="graph-focus-short" translate="no">${ui.graphFocus ? (isRussian() ? 'Назад' : 'Back') : isRussian() ? 'Фокус' : 'Focus'}</span></button>${center ? `<button class="btn btn-secondary btn-sm" data-a="showGraph">${ic('arrow-left', 14)}All materials</button>` : ''}</div></header>
    <div class="graph-toolbar ${ui.graphFiltersOpen ? 'options-open' : ''}"><div class="graph-search"><div class="graph-query-field"><label class="sr" for="graph-search">Search materials</label><input id="graph-search" class="input" data-in="graphQuery" value="${esc(ui.graphQuery || '')}" placeholder="${isRussian() ? 'Поиск материалов' : 'Search materials'}" title="${isRussian() ? 'Материалы и теги' : 'Materials and tags'}" aria-label="Search materials">${ui.graphQuery ? `<button class="ibtn graph-search-clear" data-a="clearGraphQuery" aria-label="Clear search">${ic('x', 14)}</button>` : ''}</div>${!list ? navigator : ''}</div><button class="btn btn-secondary btn-sm graph-filter-toggle ${activeFilters ? 'is-active' : ''}" data-a="toggleGraphFilters" aria-label="${filterSummaryLabel('Filters', activeFilters)}" title="${esc(tr('Filters'))}" aria-expanded="${!!ui.graphFiltersOpen}" aria-controls="graph-filters">${ic('sliders-horizontal', 14)}<span>Filters</span>${activeFilters ? `<span class="cnt">${activeFilters}</span>` : ''}</button><button class="btn btn-secondary btn-sm graph-display-trigger" data-a="graphDisplayOptions" aria-label="${esc(tr('Display'))}: ${esc(displayState)}" title="${esc(displayState)}">${ic(S.prefs.graphPhysics ? 'orbit' : 'settings-2', 14)}<span>${tr('Display')}<small class="graph-physics-mode">${tr(S.prefs.graphPhysics ? 'Physics enabled' : 'Physics disabled')}</small></span></button><div class="seg" role="group" aria-label="Graph view"><button data-a="set" data-k="graphView" data-v="graph" class="${!list ? 'on' : ''}" aria-pressed="${!list}" aria-label="Graph">${ic('network', 14)}<span>Graph</span></button><button data-a="set" data-k="graphView" data-v="list" class="${list ? 'on' : ''}" aria-pressed="${list}" aria-label="List">${ic('list', 14)}<span>List</span></button></div></div>
    ${graphFilters(ui, center, activeFilters)}
    ${activeFilters || center ? `<p class="graph-active-context hint" role="status">${activeContext}</p>` : ''}
    ${pending ? `<section class="graph-pending" aria-busy="${!remote.error}" aria-label="Graph navigation"><div class="catalog-context-status graph-query-status" role="status"><span>${esc(remote.error || 'Loading graph…')}</span>${remote.error ? '<button class="btn btn-secondary btn-sm" data-a="retryGraphQuery">Try again</button>' : ''}</div></section>` : ''}
    ${term && !pending && !list && view.nodes.length ? `<div class="graph-result-steps" translate="no">${stepResult(-1)}<span role="status" aria-live="polite" aria-atomic="true">${matchIndex < 0 ? (isRussian() ? 'Найдено' : 'Results') + ' · ' + view.nodes.length : `${matchIndex + 1} ${isRussian() ? 'из' : 'of'} ${view.nodes.length}${resultIdentity(selected)}`}</span>${stepResult(1)}</div>` : term && !pending && view.total <= view.nodes.length ? `<div class="hint graph-limit-status" role="status" translate="no">${isRussian() ? 'Найдено' : 'Results'} · ${view.total}</div>` : ''}
    ${view.total > view.nodes.length ? `<div class="hint graph-limit-status" role="status" translate="no"><span>${isRussian() ? 'Показано материалов' : 'Materials shown'}: ${(view.page || 0) * view.limit + 1}–${(view.page || 0) * view.limit + view.nodes.length} / ${view.total}.</span>${list ? [-1, 1].map(step => `<button class="ibtn" data-a="graphListPage" data-page="${(view.page || 0) + step}" aria-label="${step < 0 ? (isRussian() ? 'Предыдущая страница' : 'Previous page') : isRussian() ? 'Следующая страница' : 'Next page'}" ${(view.page || 0) + step < 0 || ((view.page || 0) + step) * view.limit >= view.total ? 'disabled' : ''}>${ic(step < 0 ? 'chevron-left' : 'chevron-right', 16)}</button>`).join('') : `<button class="btn btn-ghost btn-sm" data-a="graphListPage" data-page="0">${isRussian() ? 'Весь список' : 'Full list'}</button>`} <button class="btn btn-ghost btn-sm" data-a="refineGraphSelection">${isRussian() ? 'Выбрать проект' : 'Filter by project'}</button></div>` : ''}
${!view.nodes.length ? (remote && !remote.view ? '' : term ? empty('search-x', isRussian() ? 'Узлы не найдены' : 'No nodes found', isRussian() ? 'Попробуйте другое название или тег.' : 'Try a different title or tag.', `<button class="btn btn-secondary" data-a="clearGraphQuery" translate="no">${isRussian() ? 'Очистить запрос' : 'Clear query'}</button>`) : empty('network', 'No matching materials.', center ? 'The selected material is unavailable or excluded by filters.' : 'Add materials or change the filters to explore connections.')) : `<div class="graph-layout ${selected ? 'has-detail' : ''}"><section class="graph-stage" aria-label="Graph navigation">${list ? `<div class="graph-list" data-keep="graph-list:${esc(ui.graphQuery || '')}">${(ui.graphClustersEnabled ? clustered.nodes : view.nodes).map(node => (node.cluster ? graphGroupButton(node, true) : (index => `<button class="graph-list-item ${selected?.key === node.key ? 'on' : ''}" data-a="selectGraphNode" data-key="${esc(node.key)}" aria-label="${esc([node.title, tr(ENTITY_LABELS[node.kind]), graphListContext(node, tr(ENTITY_LABELS[node.kind]), tr('No folder')), signatures.filter(signature => signature === signatures[index]).length > 1 ? `#${signatures.slice(0, index + 1).filter(signature => signature === signatures[index]).length}` : ''].filter(Boolean).join(' · '))}" aria-pressed="${selected?.key === node.key}">${ic(ENTITY_ICONS[node.kind], 16)}<span class="graph-list-copy"><span class="trunc" translate="no">${highlightKnowledge(node.title, term)}</span>${graphListContext(node, tr(ENTITY_LABELS[node.kind]), tr('No folder')) ? `<small class="trunc" translate="no">${highlightKnowledge(displayContext(node), term)}</small>` : ''}</span><span class="badge">${ENTITY_LABELS[node.kind]}</span></button>`)(view.nodes.indexOf(node)))).join('')}</div>` : `${controls}<div class="graph-surface" data-graph-topology="${esc(graphTopologyKey(clustered))}" role="img" aria-label="Interactive material graph. Use List view for keyboard navigation."><div id="knowledge-graph-canvas"></div><span class="graph-building hint" role="status" translate="no">${isRussian() ? 'Размещаем узлы…' : 'Arranging nodes…'}</span></div>`}</section>${graphDetails(selected, view)}</div>`}
  <details class="graph-context-fold" ${disclosureAttributes('graph:context')}><summary translate="no">${isRussian() ? 'О графе' : 'About graph'}${clustered.clusters?.length ? ' · ' + uiCount(clustered.clusters.length, 'group') : ''}</summary><div class="graph-meta"><div class="graph-summary" role="status" translate="no"><span>${isRussian() ? 'На схеме' : 'In diagram'}: ${pending ? '—' : [uiCount(clustered.nodes.filter(n => !n.cluster).length, 'node'), uiCount(clustered.nodes.filter(n => n.cluster).length, 'group'), uiCount(clustered.edges.length, 'line')].join(' · ')}</span><span>${isRussian() ? 'Загружено' : 'Loaded'}: ${pending ? '—' : view.nodes.length + (isRussian() ? ' из ' : ' of ') + uiCount(view.total, 'material') + ' · ' + uiCount(view.edges.length, 'connection')}</span></div></div>
    ${!list && clustered.clusters?.length ? '<div class="graph-cluster-hint" translate="no"><span>' + (isRussian() ? 'Связи внутри групп скрыты.' : 'Connections inside groups are hidden.') + '</span><details class="ui-menu graph-cluster-picker"><summary class="btn btn-secondary btn-sm">' + (isRussian() ? 'Развернуть группу' : 'Expand group') + '</summary><div>' + clustered.clusters.map(node => graphGroupButton(node)).join('') + '</div></details></div>' : ''}
<p class="graph-help">${S.prefs.graphPhysics ? '<span class="graph-physics-status" role="status" data-graph-physics-status>Layout settled</span>' : ''}${S.prefs.graphSimple ? '<span>Compact nodes. Labels appear when you select or point at a node.</span> ' : ''}<span class="graph-help-pointer">Select a node to see its connections. Drag to move; pinch or scroll to zoom.</span><span class="graph-help-touch">Enable interaction to move the graph. Switch back to scroll the page.</span></p><div class="graph-context-tools">${entryGuide}${clusterControls}</div></details>
  </div>`;
}
