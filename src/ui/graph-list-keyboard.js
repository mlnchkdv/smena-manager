let observer;
export function revealGraphRow(row, previousTop) {
  const list = row?.closest('.graph-list');
  if (!list) return;
  const panel = list.closest('.graph-layout')?.querySelector('.graph-detail');
  const box = list.getBoundingClientRect();
  const bounds = panel?.getBoundingClientRect();
  const bottom = bounds && bounds.left < box.right && bounds.top > box.top ? Math.min(box.bottom, bounds.top - 4) : box.bottom;
  list.style.paddingBottom = Math.max(0, box.bottom - bottom) + 'px';
  if (Number.isFinite(previousTop)) list.scrollTop += row.getBoundingClientRect().top - previousTop;
  const r = row.getBoundingClientRect();
  if (r.top < box.top || r.height > bottom - box.top) list.scrollTop += r.top - box.top;
  else if (r.bottom > bottom) list.scrollTop += r.bottom - bottom;
}

export function refreshGraphListKeyboard() {
  observer?.disconnect();
  const rows = [...document.querySelectorAll('.graph-list-item')];
  const chosen = rows.find(el => el.getAttribute('aria-pressed') === 'true') || rows[0];
  if (chosen?.getAttribute('aria-pressed') === 'true') {
    const list = chosen.closest('.graph-list');
    const panel = list.closest('.graph-layout')?.querySelector('.graph-detail');
    revealGraphRow(chosen);
    observer = new ResizeObserver((_, current) => {
      if (!list.isConnected) return current.disconnect();
      revealGraphRow(chosen);
    });
    observer.observe(list, { box: 'border-box' });
    if (panel) observer.observe(panel);
  }
  rows.forEach(el => {
    el.tabIndex = el === chosen ? 0 : -1;
  });
}
document.addEventListener('keydown', event => {
  if (
    !event.target.matches?.('.graph-list-item') ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    !['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)
  )
    return;
  const rows = [...event.target.closest('.graph-list').querySelectorAll('.graph-list-item')];
  const at = rows.indexOf(event.target);
  const next =
    event.key === 'Home' ? 0 : event.key === 'End' ? rows.length - 1 : Math.max(0, Math.min(rows.length - 1, at + (event.key === 'ArrowDown' ? 1 : -1)));
  event.preventDefault();
  rows.forEach((el, i) => {
    el.tabIndex = i === next ? 0 : -1;
  });
  rows[next]?.focus({ preventScroll: true });
  revealGraphRow(rows[next]);
});
