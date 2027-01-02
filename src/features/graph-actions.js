import { writeLayoutPreference } from '../core/view-layout-preferences.js';
import { openModal, closeModal } from '../overlays/modals.js';
import { esc } from '../core/utils.js';
import { revealGraphRow } from '../ui/graph-list-keyboard.js';
import { graphListContext } from '../shared/graph-list-context.js';
import { ENTITY_LABELS } from '../ui/relations.js';
import { t } from '../core/i18n.js';
import { ic } from '../core/icons.js';
import { isRussian } from '../core/i18n.js';
import { D, S, save } from '../core/store.js';
import { go, render } from '../shell/render.js';
import { A, IN } from '../actions/actions.js';
import { resolveGraphEntity } from '../shared/relations.js';
import { toggleGraphClusters } from '../core/graph-clusters.js';
import { diagramPreferences } from '../shared/diagram-views.js';
import { syncDiagramWindow } from '../ui/diagram-window.js';

export function showGraph(el) {
  S.ui.graphSelectionClosed = false;
  S.ui.graphCenter = el.dataset.key || '';
  S.ui.graphSelected = S.ui.graphCenter;
  const target = resolveGraphEntity(D(), S.ui.graphCenter);
  if (target) S.ui.graphArchive = target.item.archived || target.item.is_archived ? 'yes' : '';
  for (const field of ['graphQuery', 'graphKind', 'graphProject', 'graphConnected']) S.ui[field] = '';
  S.ui.modals = [];
  S.ui.drawer = null;
  go('graph', S.ui.graphCenter ? { center: S.ui.graphCenter } : {});
}
A.graphListPage = el => {
  S.ui.graphView = 'list';
  S.ui.graphPage = Number(el.dataset.page);
  S.ui.graphSelected = '';
  S.ui.graphSelectionClosed = true;
  render();
};
A.graphEntryCenter = el => showGraph(el);
export function searchInGraph() {
  S.ui.graphQuery = S.ui.searchQ || '';
  for (const field of ['graphKind', 'graphProject', 'graphConnected']) S.ui[field] = '';
  go('graph');
}

function changeQuery(query) {
  const ui = S.ui;
  if (query !== ui.graphQuery) {
    ui.graphInspectorExpanded = false;
    if (ui.graphSelected && ui.graphSelected !== ui.graphCenter && !diagramPreferences(S.prefs.diagramViews).pins.some(pin => pin.id === ui.graphSelected)) {
      ui.graphSelected = '';
      ui.graphSelectionClosed = true;
    }
  }
  ui.graphQuery = query;
}
IN.graphQuery = el => {
  changeQuery(el.value);
  render();
};
A.clearGraphQuery = (_button, refocus = true) => {
  changeQuery('');
  render();
  if (refocus) document.getElementById('graph-search')?.focus({ preventScroll: true });
};
A.stepGraphResult = el => {
  const step = el.dataset.step;
  IN.graphLocate({ value: el.dataset.key });
  document.querySelector(`.graph-result-steps [data-step="${step}"]`)?.focus({ preventScroll: true });
  window.dispatchEvent(new CustomEvent('smena:graph-control', { detail: 'selection' }));
};
IN.graphLocate = el => {
  if (S.ui.graphSelected !== el.value) S.ui.graphInspectorExpanded = false;
  S.ui.graphSelected = el.value;
  S.ui.graphSelectionClosed = !el.value;
  render();
};
IN.graphFilter = el => {
  if (['graphKind', 'graphProject', 'graphDepth'].includes(el.dataset.field)) S.ui[el.dataset.field] = el.value;
  render();
};
IN.graphCheck = el => {
  if (['graphConnected', 'graphArchive'].includes(el.dataset.field)) S.ui[el.dataset.field] = el.checked ? 'yes' : '';
  render();
};
A.resetGraphFilters = () => {
  for (const field of ['graphKind', 'graphProject', 'graphConnected', 'graphArchive']) S.ui[field] = '';
  S.ui.graphDepth = '1';
  render();
  document.querySelector('#graph-filters [data-filter-done]')?.focus({ preventScroll: true });
};
A.selectGraphNode = el => {
  S.ui.graphSelectionClosed = false;
  const key = el.dataset.key;
  const top = el.getBoundingClientRect().top;
  S.ui.graphSelected = key;
  render();
  const row = document.querySelector(`.graph-list-item[data-key="${CSS.escape(key)}"]`);
  if (row) {
    row.focus({ preventScroll: true });
    revealGraphRow(row, top);
  }
};
A.graphControl = el => window.dispatchEvent(new CustomEvent('smena:graph-control', { detail: el.dataset.command }));
A.toggleGraphFilters = () => {
  S.ui.graphFiltersOpen = !S.ui.graphFiltersOpen;
  render();
  const selector = S.ui.graphFiltersOpen ? '#graph-filters .select-btn, #graph-filters select' : '.graph-filter-toggle';
  [...document.querySelectorAll(selector)].find(el => el.getBoundingClientRect().width)?.focus({ preventScroll: true });
};
A.refineGraphSelection = () => {
  S.ui.graphFiltersOpen = true;
  render();
  requestAnimationFrame(() => {
    document.querySelector('#graph-filters')?.scrollIntoView({ block: 'nearest' });
    const select = document.querySelector('#graph-filters [data-field="graphProject"]');
    (select?.nextElementSibling?.matches('.select-btn') ? select.nextElementSibling : select)?.focus({ preventScroll: true });
  });
};
A.toggleGraphFocus = () => {
  S.ui.graphFocus = !S.ui.graphFocus;
  writeLayoutPreference('graph-focus', S.ui.graphFocus);
  syncDiagramWindow();
  render();
  document.querySelector('[data-a="toggleGraphFocus"]')?.focus({ preventScroll: true });
};
A.toggleGraphInteraction = () => {
  S.ui.graphInteract = !S.ui.graphInteract;
  render();
};
A.clearGraphSelection = () => {
  const key = S.ui.graphSelected;
  S.ui.graphInspectorExpanded = false;
  S.ui.graphSelected = '';
  S.ui.graphSelectionClosed = true;
  render();
  if (key && S.ui.graphView === 'list')
    requestAnimationFrame(() => {
      const row = document.querySelector(`.graph-list-item[data-key="${CSS.escape(key)}"]`);
      row?.focus({ preventScroll: true });
      revealGraphRow(row);
    });
};
A.toggleGraphSimple = () => {
  S.prefs.graphSimple = !S.prefs.graphSimple;
  save();
  render();
};
A.toggleGraphAnchors = () => {
  S.prefs.graphAnchors = S.prefs.graphAnchors === false;
  save();
  render();
};
A.toggleGraphPhysics = () => {
  S.prefs.graphPhysics = !S.prefs.graphPhysics;
  save();
  render();
};
A.toggleGraphClusters = () => {
  toggleGraphClusters();
  render();
};
A.expandGraphCluster = el => {
  S.ui.graphClustersExpanded = [...new Set([...(S.ui.graphClustersExpanded || []), el.dataset.cluster])];
  render();
  if (el.dataset.firstKey && S.ui.graphView === 'list')
    requestAnimationFrame(() => {
      const row = document.querySelector(`.graph-list-item[data-key="${CSS.escape(el.dataset.firstKey)}"]`);
      if (row) {
        document.querySelectorAll('.graph-list-item').forEach(item => (item.tabIndex = item === row ? 0 : -1));
        row.focus();
      }
    });
};
A.collapseGraphClusters = () => {
  S.ui.graphClustersExpanded = [];
  S.ui.graphSelected = '';
  S.ui.graphSelectionClosed = true;
  render();
};

A.graphDisplayOptions = () => {
  S.ui.graphFiltersOpen = false;
  const T = (en, ru) => (isRussian() ? ru : en);
  const option = (a, icon, en, ru, on) =>
    `<button class="btn btn-secondary" data-a="${a}" aria-pressed="${!!on}">${ic(icon, 16)}${T(en, ru)}<span class="sp"></span>${ic(on ? 'check' : 'minus', 14)}</button>`;
  openModal({
    type: 'knowledgeTool',
    render: (_m, H) =>
      `${H(T('Graph display and navigation', 'Вид и навигация графа'))}<div class="modal-b knowledge-library-tools" translate="no">${option('toggleGraphSimple', 'circle-dot', 'Simplified graph', 'Упрощённый граф', S.prefs.graphSimple)}${S.prefs.graphSimple ? option('toggleGraphAnchors', 'type', 'Cluster labels', 'Подписи кластеров', S.prefs.graphAnchors !== false) : ''}${option('toggleGraphPhysics', 'orbit', 'Physics', 'Физика', S.prefs.graphPhysics)}${option('toggleGraphClusters', 'group', 'Collapse semantic groups · this device', 'Сворачивать группы · это устройство', S.ui.graphClustersEnabled)}<button class="btn btn-secondary btn-sm graph-export" data-a="exportGraph">${ic('download', 14)}<span>${T('Export graph', 'Экспорт графа')}</span></button>${option('graphDisplayFocus', 'maximize', 'Focus mode', 'Режим фокуса', S.ui.graphFocus)}<p class="hint">${T('Simplified nodes can show a few cluster labels; other labels appear on selection. With physics on, connected unpinned nodes follow a dragged node. Turn it off to move nodes individually.', 'В упрощённом виде можно показать несколько подписей кластеров; остальные видны при выборе узла. С физикой связанные незакреплённые узлы следуют за перетаскиваемым. Отключите её для перемещения отдельных узлов.')}</p><p class="hint">${T('On touch screens, enable graph interaction to pan and zoom. Switch back to scroll the page.', 'На сенсорном экране включите управление графом для панорамы и масштаба. Вернитесь к прокрутке, чтобы двигать страницу.')}</p></div><div class="modal-f"><button class="btn btn-primary" data-a="closeModal">${T('Done', 'Готово')}</button></div>`,
  });
};
A.graphDisplayFocus = () => {
  closeModal();
  A.toggleGraphFocus();
};

A.toggleGraphInspector = () => {
  S.ui.graphInspectorExpanded = !S.ui.graphInspectorExpanded;
  render();
  document.querySelector('.graph-detail-expand')?.focus({ preventScroll: true });
};

const hitScope = () =>
  JSON.stringify([
    S.ui.currentUser?.id,
    D().ws.id || D().ws.url,
    S.ui.route,
    S.ui.graphCenter,
    S.ui.graphQuery,
    S.ui.graphKind,
    S.ui.graphProject,
    S.ui.graphArchive,
  ]);
export function chooseGraphHit(nodes, onSelect) {
  const scope = hitScope();
  openModal({
    type: 'knowledgeTool',
    graphHits: nodes,
    graphHitScope: scope,
    graphHitSelect: onSelect,
    render: (m, H) =>
      `${H(isRussian() ? 'Выбрать материал' : 'Choose material')}<div class="modal-b graph-hit-choices">${scope === hitScope() ? m.graphHits.map(node => `<button class="btn btn-secondary" data-a="chooseNearbyGraphNode" data-key="${esc(node.key)}"><span translate="no">${esc(node.title)}</span><small translate="no">${esc(node.cluster ? `${isRussian() ? 'Группа' : 'Group'} · ${node.memberCount} · ${t(ENTITY_LABELS[node.dominantKind])}` : graphListContext(node, t(ENTITY_LABELS[node.kind]), t('No folder')) || t(ENTITY_LABELS[node.kind]))}</small></button>`).join('') : `<p>${t('Material unavailable')}</p>`}</div><div class="modal-f"><button class="btn btn-secondary" data-a="closeModal">${t('Cancel')}</button></div>`,
  });
}
A.chooseNearbyGraphNode = el => {
  const m = S.ui.modals.at(-1);
  if (m?.graphHitScope !== hitScope() || !m.graphHits?.some(node => node.key === el.dataset.key)) return;
  const select = m.graphHitSelect;
  closeModal();
  select(el.dataset.key);
};
