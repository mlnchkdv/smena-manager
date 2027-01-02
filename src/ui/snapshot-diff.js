import { esc, fmtTimestamp } from '../core/utils.js';
import { compareSnapshotText } from '../shared/snapshot-diff.js';
export function archiveText(page) {
  const template = document.createElement('template');
  template.innerHTML = page.html || '';
  template.content.querySelectorAll('script,style,template,noscript').forEach(n => n.remove());
  template.content.querySelectorAll('p,h1,h2,h3,h4,h5,h6,li,div,tr,br,section,blockquote,pre').forEach(n => n.after('\n'));
  return template.content.textContent.trim();
}
export function archivePair(a, b) {
  const before = archiveText(a),
    after = archiveText(b);
  return {
    before,
    after,
    rows: compareSnapshotText(before, after),
    partial: [a, b].some(p => p.capture?.missing || p.format !== 'html' || !p.html || p.capture?.mode !== 'rendered-html'),
  };
}
export function diffHtml(m, T) {
  const options = m.snapshots.filter(ref => !ref.isArchived && ref.id !== m.selected);
  if (!options.length || m.selected === 'live') return '';
  const pair = m.diff,
    tab = m.diffTab || 'changes';
  const names = { before: T('Before', 'Было'), after: T('After', 'Стало'), changes: T('Changes', 'Изменения') };
  const labels = { added: T('Added', 'Добавлено'), removed: T('Removed', 'Удалено'), changed: T('Changed', 'Изменено') };
  const prefix = T('Compare with saved copy', 'Сравнить с сохранённой копией');
  const selector = `<label class="field">${prefix}<select class="select" data-in="compareSnapshot"><option value="">${T('Select a version', 'Выберите версию')}</option>${options.map(o => `<option value="${esc(o.id)}" ${o.id === m.diffId ? 'selected' : ''}>${esc(fmtTimestamp(o.capturedAt))}</option>`).join('')}</select></label>`;
  if (!pair) return selector + (m.diffStatus ? `<p role="status">${esc(m.diffStatus)}</p>` : '');
  const rows = pair.rows
    .slice(0, m.diffCount || 50)
    .map(
      r =>
        `<article><strong>${labels[r.kind]}</strong>${r.before ? `<p><del>${esc(r.before)}</del></p>` : ''}${r.after ? `<p><ins>${esc(r.after)}</ins></p>` : ''}</article>`,
    )
    .join('');
  return (
    selector +
    `<section style="overflow-wrap:anywhere" translate="no">${pair.partial ? `<p role="status">${T('One or both captures may be incomplete.', 'Одна или обе копии могут быть неполными.')}</p>` : ''}<div class="row" style="flex-wrap:wrap">${Object.entries(
      names,
    )
      .map(([v, n]) => `<button class="btn btn-ghost" data-a="diffTab" data-tab="${v}" aria-pressed="${v === tab}">${n}</button>`)
      .join(
        '',
      )}</div>${tab === 'changes' ? (rows || T('No text changes', 'Текст не изменился')) + (pair.rows.length > (m.diffCount || 50) ? `<button class="btn btn-secondary" data-a="moreSnapshotChanges">${T('Show more', 'Показать ещё')}</button>` : '') : `<p style="white-space:pre-wrap">${esc(pair[tab])}</p>`}</section>`
  );
}
