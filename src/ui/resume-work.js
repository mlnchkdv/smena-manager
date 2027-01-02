import { S, D } from '../core/store.js';
import { getSessionGeneration, researchRequest } from '../core/api.js';
import { fileVersion, boardVersion, entries, clearWork, hidden } from '../core/resume-work.js';
import { isRussian } from '../core/i18n.js';
import { writeLayoutPreference } from '../core/view-layout-preferences.js';
import { A } from '../actions/registry.js';
import { render, go } from '../shell/render.js';
import { esc } from '../core/utils.js';
import { entityAllowed } from '../shared/relations.js';
import { whiteboardBodyAvailable } from '../core/whiteboard-catalog-transport.js';
import { toast } from './toast.js';
const T = (en, ru) => (isRussian() ? ru : en);
let cache;
function scope() {
  return JSON.stringify([getSessionGeneration(), S.ui.currentUser?.id, D().ws.id, S.ui.workspaceRevision, entries()]);
}
async function resolve(row) {
  const role = { memberId: D().me, role: S.ui.currentUser?.role };
  const { kind, id } = row;
  if (kind === 'pdf') {
    if (!D().files.some(f => f.id === id)) await (await import('../features/file-catalog-demand.js')).ensureFileIdentities([id]);
    const file = D().files.find(f => f.id === id && !f.archived);
    return file && entityAllowed(D(), 'file:' + id, role) && fileVersion(file) === row.version && file.name;
  }
  if (kind === 'frame') {
    const b = D().whiteboards?.find(b => b.id === id && !b.archived);
    return (
      b &&
      entityAllowed(D(), 'whiteboard:' + id, role) &&
      boardVersion(b) === row.version &&
      (!whiteboardBodyAvailable(id) || b.whiteboard?.nodes?.some(n => n.id === row.node)) &&
      b.name
    );
  }
  if (!entityAllowed(D(), 'project:' + row.project, role) || !Array.isArray(row.runs) || row.runs.length < 2 || row.runs.length > 4) return;
  const records = await Promise.all(row.runs.map(r => researchRequest(row.project, '/records/' + encodeURIComponent(r.id))));
  return (
    records.every(({ record: r }, i) => r.id === row.runs[i].id && r.revision === row.runs[i].revision && !r.archived && r.data.state === 'completed') &&
    records[0].record.title
  );
}
export function resumeBlock() {
  const list = entries();
  if (hidden()) return `<button class="btn btn-ghost btn-sm" data-a="toggleResumeWork">${T('Show recent work', 'Показать недавнюю работу')}</button>`;
  if (!list.length) return '';
  const key = scope();
  if (cache?.key !== key) {
    const request = (cache = { key, rows: [] });
    void Promise.all(list.map(async row => ({ row, title: await resolve(row).catch(() => null) }))).then(rows => {
      if (cache !== request || S.ui.route !== 'home' || scope() !== key) return;
      request.rows = rows.filter(r => r.title);
      render();
    });
  }
  const actions = cache.rows
    .map(
      ({ row, title }, i) =>
        `<button class="btn btn-ghost" style="max-width:100%;display:flex;width:100%;justify-content:start" data-a="resumeWork" data-index="${i}"><span class="trunc grow" translate="no">${esc(title)}</span><small>${row.kind === 'pdf' ? 'PDF · ' + Number(row.page) : row.kind === 'frame' ? T('Frame', 'Рамка') : T('Compare runs', 'Сравнение')}</small></button>`,
    )
    .join('');
  return actions
    ? `<section class="card" style="padding:12px;min-width:0" translate="no"><div class="row" style="flex-wrap:wrap"><strong class="grow">${T('Continue working', 'Продолжить работу')}</strong><button class="btn btn-ghost btn-sm" data-a="clearResumeWork">${T('Clear', 'Очистить')}</button><button class="btn btn-ghost btn-sm" data-a="toggleResumeWork">${T('Hide', 'Скрыть')}</button></div>${actions}</section>`
    : '';
}
window.addEventListener('smena:rendered', () => {
  if (S.ui.route !== 'home') cache = null;
});
A.clearResumeWork = () => {
  clearWork();
  cache = null;
  render();
};
A.toggleResumeWork = () => {
  writeLayoutPreference('hide-resume-work', !hidden());
  cache = null;
  render();
};
A.resumeWork = async el => {
  const row = cache?.rows[Number(el.dataset.index)]?.row;
  if (!row || cache.key !== scope()) return;
  const origin = cache;
  const available = await resolve(row).catch(() => null);
  if (origin !== cache || scope() !== origin.key) return;
  if (!available) {
    cache = null;
    render();
    return toast(T('Material changed or unavailable.', 'Материал изменился или недоступен.'));
  }
  if (row.kind === 'pdf') return A.previewFile({ dataset: { id: row.id, page: String(row.page) } });
  S.ui.resumeWork = { ...row, owner: S.ui.currentUser.id, workspace: D().ws.id };
  if (row.kind === 'frame') go('whiteboard', { id: row.id }, { workFocus: el });
  else go('project', { id: row.project, tab: 'research', researchId: row.id }, { workFocus: el });
};
