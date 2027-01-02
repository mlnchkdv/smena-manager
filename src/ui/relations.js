import { isRussian, t as tr } from '../core/i18n.js';
const kc = (en, ru) => (isRussian() ? ru : en);
import { D, S } from '../core/store.js';
import { esc } from '../core/utils.js';
import { ic } from '../core/icons.js';
import { resolveGraphEntity, entityAllowed, RELATION_TYPES, workspaceGraph } from '../shared/relations.js';
import { graphReadModel } from '../core/graph-query-state.js';
import { graphChoiceContexts } from '../shared/graph-list-context.js';
import { disclosureAttributes } from './disclosure.js';
import { createRelationRollupReader } from '../shared/relation-rollup.js';
import { relationRollupView } from './relation-rollup.js';

export const ENTITY_LABELS = { note: 'Note', bookmark: 'Bookmark', file: 'File', project: 'Project', task: 'Task', whiteboard: 'Whiteboard' };
export const ENTITY_ICONS = {
  note: 'file-text',
  bookmark: 'bookmark',
  file: 'paperclip',
  project: 'folder',
  task: 'circle-check',
  whiteboard: 'panels-top-left',
};
export const graphOptions = () => ({ role: S.ui.currentUser?.role || 'viewer', memberId: D().me });
let cachedGraph;
export function relationGraph() {
  if (!cachedGraph || cachedGraph.data !== D() || cachedGraph.revision !== S.ui.renderRevision)
    cachedGraph = { data: D(), revision: S.ui.renderRevision, graph: workspaceGraph(D(), { ...graphOptions(), includeArchived: true }) };
  return cachedGraph.graph;
}

export function relationsPanel(key, compact = false, hideEmpty = false, inspector = null) {
  const remote = graphReadModel('connections', key);
  const graph = remote ? remote.view || { nodes: [], edges: [], unresolved: [] } : relationGraph();
  const nodes = new Map(graph.nodes.map(node => [node.key, node]));
  const edges = graph.edges.filter(edge => edge.from === key || edge.to === key);
  const writable = remote?.view?.nodes.find(node => node.key === key)?.writable ?? entityAllowed(D(), key, graphOptions(), true);
  const rows = incoming =>
    edges
      .filter(edge => (incoming ? edge.to === key : edge.from === key))
      .map(edge => {
        const node = nodes.get(incoming ? edge.from : edge.to);
        const author = D().members?.find(member => member.id === edge.recordedBy && !['removed', 'deactivated'].includes(member.status));
        const origin = edge.origin === 'manual' ? kc('Manual', 'Вручную') : edge.origin === 'wiki' ? tr('Wiki link') : tr('Automatic');
        return `<div class="relation-row"><div class="relation-main"><button class="relation-open" data-a="openRelatedEntity" data-key="${esc(node.key)}">${ic(ENTITY_ICONS[node.kind], 14)}<span class="trunc" translate="no">${esc(node.title)}</span></button><div class="relation-caption"><span class="relation-type">${tr(RELATION_TYPES[edge.type] || 'Related to')}</span><span class="relation-origin" translate="no">${esc(origin)}${author?.name ? ' · ' + esc(author.name) : ''}</span></div></div>${edge.origin === 'manual' && writable && (remote ? node.writable : entityAllowed(D(), node.key, graphOptions(), true)) ? `<button class="ibtn ibtn-xs" data-a="removeRelation" data-id="${esc(edge.id)}" aria-label="Remove connection">${ic('x', 13)}</button>` : ''}</div>`;
      })
      .join('');
  const unresolved = graph.unresolved.filter(ref => ref.from === key);
  const unresolvedHtml = unresolved.length
    ? `<div class="relation-unresolved"><span>Unresolved wiki links</span>: ${unresolved.map(ref => (writable ? `<button class="link" data-a="resolveWikiReference" data-key="${esc(key)}" data-label="${esc(ref.label)}" translate="no">${esc(ref.label)}</button>` : `<span translate="no">${esc(ref.label)}</span>`)).join(', ')}<p class="hint">Select a wiki link to choose its target, or create the missing note.</p></div>`
    : '';
  const status =
    remote && !remote.view
      ? `<p class="hint" role="status">${esc(remote.error || 'Loading connections…')}${remote.error ? '<button class="btn btn-secondary btn-sm" data-a="retryGraphQuery">Try again</button>' : ''}</p>`
      : '';
  if (hideEmpty && (!remote || !compact) && !edges.length && !unresolved.length && !status) return '';
  if (!remote) cachedGraph.rollups ||= createRelationRollupReader(graph, D().members);
  const rollup = remote ? remote.view?.rollup : cachedGraph.rollups(key);
  const outgoing = rows(false);
  const incoming = rows(true);
  const content = `<section class="relations-panel" data-catalog-key="${esc(key)}" aria-label="Material connections"><div class="relations-head"><h3>Connections</h3><span class="sp"></span>${inspector ? '' : `<button class="btn btn-ghost btn-sm" data-a="showGraph" data-key="${esc(key)}">${ic('network', 14)}Show in graph</button>`}${writable ? `<button class="ibtn ibtn-sm" data-a="addRelationPicker" data-key="${esc(key)}" aria-label="Add connection">${ic('plus', 14)}</button>` : ''}</div>${status}${inspector && !inspector.connected && edges.length ? `<button class="btn btn-secondary btn-sm" data-a="${inspector.filtered ? 'resetGraphFilters' : 'showGraph'}" data-key="${esc(key)}">${inspector.filtered ? 'Reset filters' : 'Local graph'}</button>` : ''}${relationRollupView(rollup, ENTITY_LABELS, key)}${edges.length ? `${outgoing ? `<h4>Related materials</h4>${outgoing}` : ''}${incoming ? `<h4>Where used</h4>${incoming}` : ''}` : status ? '' : '<p class="hint">No connections yet. Link this material to give it context.</p>'}${unresolvedHtml}${remote?.view?.truncated ? '<p class="hint">Showing up to 250 materials. Refine the filters or open a local graph.</p>' : ''}</section>`;
  return compact
    ? `<details class="relations-compact" ${disclosureAttributes('relations:' + key)}><summary><span>Connections</span> · ${remote && !remote.view ? '—' : edges.length}</summary>${content}</details>`
    : content;
}

export function relationPicker(m) {
  if (m.fixedTarget) {
    const labels = [m.source, m.fixedTarget].map(key => {
      if (!entityAllowed(D(), key, { role: S.ui.currentUser?.role, memberId: D().me }, true)) return null;
      const item = resolveGraphEntity(D(), key)?.item;
      return !item?.archived && (item?.title || item?.name || item?.url);
    });
    const ok = labels.every(Boolean);
    return `<div class="modal-h"><h2>${kc('Link materials in graph', 'Связать материалы в графе')}</h2><button class="ibtn" data-a="closeModal" aria-label="Close">${ic('x', 16)}</button></div><div class="modal-b"><p translate="no" style="overflow-wrap:anywhere">${ok ? labels.map(esc).join(' → ') : kc('Material unavailable', 'Материал недоступен')}</p><label class="field">${kc('Relation type', 'Тип связи')}<select class="select" data-in="relationType">${Object.entries(
      RELATION_TYPES,
    )
      .map(([v, label]) => `<option value="${v}" ${m.relationType === v ? 'selected' : ''}>${esc(tr(label))}</option>`)
      .join(
        '',
      )}</select></label><p class="hint">${kc('Deleting the arrow later will keep this graph connection.', 'После удаления стрелки связь в графе сохранится.')}</p></div><div class="modal-f"><button class="btn btn-secondary" data-a="closeModal">Cancel</button><button class="btn btn-primary" data-a="createRelation" data-key="${esc(m.fixedTarget)}" ${ok ? '' : 'disabled'}>${kc('Link materials', 'Связать материалы')}</button></div>`;
  }
  const query = String(m.query || '')
    .trim()
    .toLocaleLowerCase();
  const remote = graphReadModel('candidates');
  const candidates = remote
    ? remote.view?.nodes || []
    : relationGraph().nodes.filter(
        node =>
          node.key !== m.source &&
          (!m.wikiLabel || node.kind === 'note') &&
          entityAllowed(D(), node.key, graphOptions(), !m.inline) &&
          (!m.kind || node.kind === m.kind) &&
          [node.title, node.item.url, ...(node.tags || [])].join(' ').toLocaleLowerCase().includes(query),
      );
  const choiceLabels = Object.fromEntries(Object.entries(ENTITY_LABELS).map(([kind, label]) => [kind, tr(label)]));
  const contexts = graphChoiceContexts(candidates, choiceLabels, tr('No folder'));
  return `<div class="modal-h"><h2>Add connection</h2><button class="ibtn" data-a="closeModal" aria-label="Close">${ic('x', 16)}</button></div><div class="modal-b relation-picker"><label class="label" for="relation-search">Find material</label><input id="relation-search" class="input" data-in="relationQuery" value="${esc(m.query || '')}" placeholder="Search notes, bookmarks, files, projects and tasks" autofocus><div class="relation-picker-filters"><label class="field"><span class="label">Material type</span><select class="select" data-in="relationKind" aria-label="Material type" ${m.wikiLabel ? 'disabled' : ''}><option value="">All types</option>${Object.entries(
    ENTITY_LABELS,
  )
    .map(([kind, label]) => `<option value="${kind}" ${m.kind === kind ? 'selected' : ''}>${label}</option>`)
    .join(
      '',
    )}</select></label><label class="field"><span class="label">Connection type</span><select class="select" data-in="relationType" aria-label="Connection type" ${m.wikiLabel ? 'disabled' : ''}>${Object.entries(
    RELATION_TYPES,
  )
    .map(([type, label]) => `<option value="${type}" ${(m.relationType || 'related') === type ? 'selected' : ''}>${label}</option>`)
    .join('')}</select></label></div><div class="relation-candidates">${
    candidates
      .slice(0, 50)
      .map(
        node =>
          `<button class="relation-candidate" data-a="createRelation" data-key="${esc(node.key)}" aria-label="${esc([node.title, choiceLabels[node.kind], contexts.get(node.key)].filter(Boolean).join(' · '))}">${ic(ENTITY_ICONS[node.kind], 16)}<span class="relation-candidate-copy" translate="no"><span>${esc(node.title)}</span>${contexts.get(node.key) ? `<small>${esc(contexts.get(node.key))}</small>` : ''}</span><span class="badge">${ENTITY_LABELS[node.kind]}</span></button>`,
      )
      .join('') ||
    `<p class="hint" role="status">${esc(remote && !remote.view ? remote.error || 'Loading connections…' : 'No matching materials.')}${remote?.error ? '<button class="btn btn-secondary btn-sm" data-a="retryGraphQuery">Try again</button>' : ''}</p>`
  }</div>${(remote?.view?.total || candidates.length) > 50 ? '<p class="hint">Showing 50 materials. Refine your search.</p>' : ''}</div><div class="modal-f"><button class="btn btn-secondary" data-a="closeModal">Cancel</button>${m.inline && !m.inline.asset && !m.inline.assetPath && m.query?.trim() ? `<button class="btn btn-primary" data-a="createInlineKnowledgeNote" translate="no">${kc('Create linked note', 'Создать связанную заметку')}</button>` : ''}</div>`;
}
