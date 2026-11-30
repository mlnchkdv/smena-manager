import { esc } from './html-escape.js';

export function modalHeading({ title, titleId, subtitle, closeIcon, closeLabel = 'Close', demo = false }) {
  const actionAttribute = demo ? 'data-demo-action' : 'data-a';
  return `<div class="modal-h"><div><h2 id="${esc(titleId)}">${title}</h2>${subtitle ? `<div class="muted" style="font-size:12.5px;margin-top:2px">${subtitle}</div>` : ''}</div><button type="button" class="ibtn ibtn-sm" ${actionAttribute}="closeModal" aria-label="${esc(closeLabel)}">${closeIcon}</button></div>`;
}
