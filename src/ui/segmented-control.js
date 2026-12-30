import { esc } from '../shared/html-escape.js';

/** Exclusive view/filter choices use native buttons, rather than tabs without panels. */
export function segmentedControl({ label, key, value, items, className = '', action = 'set', demo = false }) {
  const actionAttribute = demo ? 'data-demo-action' : 'data-a';
  return `<div class="seg ${esc(className)}" role="group" aria-label="${esc(label)}">${items.map(([id, text, count, compact]) => `<button type="button" class="${value === id ? 'on' : ''}" ${actionAttribute}="${esc(action)}" data-k="${esc(key)}" data-v="${esc(id)}" aria-pressed="${value === id}"><span${compact ? ' class="seg-full-label"' : ''}>${esc(text)}</span>${compact ? `<span class="seg-short-label" aria-hidden="true" translate="no">${esc(compact)}</span>` : ''}${Number.isInteger(count) ? ` <span class="num faint">${count}</span>` : ''}</button>`).join('')}</div>`;
}
