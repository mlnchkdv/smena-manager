import { isRussian } from '../core/i18n.js';
import { esc } from '../core/utils.js';
import { ic } from '../core/icons.js';
function status(modal) {
  const f = modal.pdfFind,
    ru = isRussian();
  if (!f?.query) return '';
  if (f.error) return ru ? 'Поиск прерван. Повторите попытку.' : 'Search interrupted. Try again.';
  if (f.checked < modal.preview.pages) return (ru ? 'Проверено ' : 'Checked ') + f.checked + ' / ' + modal.preview.pages;
  if (!f.hasText) return ru ? 'В PDF нет текстового слоя.' : 'No text layer in this PDF.';
  return (ru ? 'Совпадений — ' : 'Matches · ') + f.total + (f.index >= 0 ? ' · ' + (f.index + 1) + ' / ' + f.hits.length + (ru ? ' стр.' : ' pages') : '');
}
export function updatePdfFind(modal) {
  const form = document.querySelector('[data-pdf-search]');
  if (!form) return;
  form.querySelector('output').textContent = status(modal);
  for (const button of form.querySelectorAll('[data-step]')) button.disabled = !modal.pdfFind?.hits.length || !!modal.preview.loading;
}
export function pdfFindBar(modal) {
  const ru = isRussian(),
    title = ru ? 'Поиск в PDF' : 'Search PDF';
  return `<details class="pdf-find" translate="no" ${modal.pdfSearchOpen ? 'open' : ''}><summary class="hint" data-a="togglePdfSearch">${ic('search', 15)} ${title}</summary><form data-pdf-search data-submit="findInPdf"><input class="input" type="search" data-in="pdfFindDraft" name="query" maxlength="256" placeholder="${title}" aria-label="${title}" value="${esc(modal.pdfFindDraft || '')}"><button class="ibtn" aria-label="${title}">${ic('search', 16)}</button>${[-1, 1].map(step => `<button type="button" class="ibtn" data-a="pdfHit" data-step="${step}" aria-label="${step < 0 ? (ru ? 'Предыдущая страница с совпадением' : 'Previous matching page') : ru ? 'Следующая страница с совпадением' : 'Next matching page'}" ${!modal.pdfFind?.hits.length || modal.preview.loading ? 'disabled' : ''}>${ic(step < 0 ? 'chevron-up' : 'chevron-down', 16)}</button>`).join('')}<button type="button" class="ibtn" data-a="cancelPdfFind" aria-label="${ru ? 'Отменить поиск' : 'Cancel search'}">${ic('x', 16)}</button><output role="status">${status(modal)}</output></form></details>`;
}
