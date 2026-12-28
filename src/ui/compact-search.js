import { isRussian } from '../core/i18n.js';
const narrow = matchMedia('(max-width: 640px)');
export function updateCompactSearch() {
  for (const field of document.querySelectorAll('#bookmark-search,#knowledge-search,.toolbar input[data-in="viewQ"]')) {
    const wrap = field.parentElement;
    const bar = wrap.parentElement;
    field.dataset.fullPlaceholder ??= field.placeholder;
    field.placeholder = narrow.matches ? (isRussian() ? 'Поиск' : 'Search') : field.dataset.fullPlaceholder;
    wrap.classList.add('compact-search-field');
    bar.classList.add('compact-search-bar');
    if (!wrap.querySelector('.compact-search-done')) {
      const done = document.createElement('button');
      done.type = 'button';
      done.className = 'btn btn-ghost compact-search-done';
      done.textContent = isRussian() ? 'Готово' : 'Done';
      done.addEventListener('click', () => {
        // Sibling controls are hidden while the field or Done has focus.
        if (wrap.contains(document.activeElement)) document.activeElement.blur();
        if (field.id === 'knowledge-search') {
          const filters = bar.querySelector('.knowledge-filter-options > summary');
          const target = filters?.getClientRects().length ? filters : document.getElementById('knowledge-view-title');
          target?.focus({ preventScroll: true });
        }
      });
      wrap.append(done);
    }
  }
}
narrow.addEventListener('change', updateCompactSearch);
