// Serialized into the isolated document. Keep this function self-contained.
export function installHtmlReaderPosition() {
  let lastPosition;
  let frameWidth;
  const tables = new Map();
  function adaptTables(width, ru) {
    for (const table of document.querySelectorAll('table')) {
      if (!width || tables.has(table)) continue;
      const wrap = document.createElement('div'),
        hint = document.createElement('div');
      wrap.className = 'smena-reader-table';
      hint.className = 'smena-reader-hint';
      table.before(hint, wrap);
      wrap.append(table);
      const direction = document.createElement('span');
      const fit = document.createElement('button');
      fit.type = 'button';
      hint.append(direction, fit);
      let fitted = false;
      const sync = () => {
        if (fitted && wrap.clientWidth && table.offsetWidth) {
          const scale = Math.min(1, (wrap.clientWidth - 2) / table.offsetWidth);
          table.style.setProperty('zoom', String(Math.max(0.01, scale)), 'important');
        }
        const overflow = wrap.scrollWidth > wrap.clientWidth + 1;
        const more = overflow && wrap.scrollLeft + wrap.clientWidth < wrap.scrollWidth - 1;
        if (overflow) {
          wrap.tabIndex = 0;
          wrap.setAttribute('role', 'region');
          wrap.setAttribute('aria-label', ru ? 'Таблица с прокруткой' : 'Scrollable table');
        } else {
          wrap.removeAttribute('tabindex');
          wrap.removeAttribute('role');
          wrap.removeAttribute('aria-label');
        }
        hint.hidden = !overflow && !fitted;
        const label = fitted ? (ru ? 'Исходный размер' : 'Actual size') : ru ? 'Уместить' : 'Fit table';
        if (fit.textContent !== label) fit.textContent = label;
        fit.setAttribute('aria-pressed', String(fitted));
        const message = !overflow
          ? ''
          : more
            ? ru
              ? 'Ещё столбцы справа →'
              : 'More columns to the right →'
            : ru
              ? '← Столбцы слева'
              : '← Columns to the left';
        if (direction.textContent !== message) direction.textContent = message;
        wrap.classList.toggle('has-more', more);
      };
      const priorZoom = table.style.getPropertyValue('zoom');
      const priority = table.style.getPropertyPriority('zoom');
      const restore = () => table.style.setProperty('zoom', priorZoom, priority);
      fit.addEventListener('click', () => {
        fitted = !fitted;
        if (!fitted) restore();
        wrap.scrollLeft = 0;
        sync();
      });
      const observer = new ResizeObserver(sync);
      observer.observe(wrap);
      observer.observe(table);
      wrap.addEventListener('scroll', sync, { passive: true });
      tables.set(table, { wrap, hint, sync, observer, restore });
    }
    for (const [table, entry] of tables) {
      if (width) entry.sync();
      else {
        entry.observer.disconnect();
        entry.restore();
        entry.hint.remove();
        entry.wrap.replaceWith(table);
        tables.delete(table);
      }
    }
  }
  // Use the actual host width even in a scaled embedded viewport.
  const layout = document.createElement('style');
  document.head.append(layout);
  addEventListener('message', event => {
    if (event.source !== parent || event.data?.type !== 'smena:reader-width') return;
    const width = Number(event.data.width);
    if (!Number.isFinite(width) || width < 0 || width > 16384) return;
    frameWidth = innerWidth;
    layout.textContent = width
      ? `
      html { overflow-wrap:anywhere!important; min-width:0!important; max-width:min(100%,${Math.floor(width)}px)!important }
      body { box-sizing:border-box!important; min-width:0!important; width:auto!important; max-width:100%!important }
      body :is(main,section,article,header,footer,div,figure) { box-sizing:border-box; min-width:0!important; max-width:100%!important }
      body :is(img,video,canvas,svg) { max-width:100%!important; height:auto }
      body pre { max-width:100%!important; overflow-x:auto }
      body .smena-reader-table { display:block; overflow-x:auto; min-width:0; max-width:100%; }
      body .smena-reader-table > table { overflow-wrap:normal; word-break:normal }
      body .smena-reader-table.has-more { mask-image:linear-gradient(to left, transparent, black 16px) }
      body .smena-reader-hint { font: 500 13px/1.5 system-ui; margin:4px 0; text-align:right }
      body .smena-reader-hint:not([hidden]) { display:flex; gap:4px; justify-content:flex-end; align-items:center; min-height:44px }
      body .smena-reader-hint span {min-width:0; line-height:1.2}
      body .smena-reader-hint button {box-sizing:border-box; flex:0 0 auto; min-width:min(48%, 11em); min-height:44px; margin-inline-start:6px; padding:4px 10px; font:inherit; border:1px solid currentColor; border-radius:8px; color:inherit; background:transparent; cursor:pointer}
      @media(max-width:640px){body{margin:12px!important}}
    `
      : '';
    if (width && width < 420) layout.textContent += 'body h1 {font-size:clamp(20px,' + width * 0.072 + 'px,28px)!important;line-height:1.2!important;}';
    adaptTables(width, event.data.language === 'ru');
    if (lastPosition) restorePosition(lastPosition);
  });
  const selector = 'h1,h2,h3,h4,h5,h6,section[id]';
  let sections;
  function getSections() {
    if (sections) return sections;
    const trail = [];
    sections = Array.from(document.querySelectorAll(selector), heading => {
      const level = heading.tagName === 'SECTION' ? 1 : Number(heading.tagName[1]);
      trail.length = level - 1;
      const label = heading.textContent.trim().replace(/\s+/g, ' ').slice(0, 128);
      const key = heading.id ? '#' + heading.id.slice(0, 160) : JSON.stringify([...trail.map(entry => entry?.label), label]);
      const entry = { heading, key, label };
      trail.push(entry);
      return { heading, path: trail.filter(Boolean).map(entry => entry.key) };
    });
    return sections;
  }
  new MutationObserver(changes => {
    if (
      changes.some(
        change =>
          change.target.parentElement?.closest(selector) ||
          change.target.closest?.(selector) ||
          [...change.addedNodes, ...change.removedNodes].some(node => node.matches?.(selector) || node.querySelector?.(selector)),
      )
    )
      sections = null;
  }).observe(document.body, { childList: true, characterData: true, subtree: true });
  let scheduled = false;
  let restoredY = null;
  function restore(top) {
    scrollTo({ top, behavior: 'instant' });
    // At the end of a document the browser can clamp the requested position.
    // Keep the original reading anchor until the reader actually moves again.
    restoredY = scrollY;
  }
  function report() {
    scheduled = false;
    if (frameWidth !== innerWidth && lastPosition) return;
    if (restoredY !== null && Math.abs(scrollY - restoredY) < 1) return;
    restoredY = null;
    const headings = getSections();
    let section = -1;
    for (let index = 0; index < headings.length; index++) {
      if (headings[index].heading.getBoundingClientRect().top > 1) break;
      section = index;
    }
    const offset = section < 0 ? scrollY : -headings[section].heading.getBoundingClientRect().top;
    lastPosition = { path: headings[section]?.path || [], section, offset, y: scrollY };
    parent.postMessage({ type: 'smena:reader-position', ...lastPosition }, '*');
  }
  addEventListener(
    'scroll',
    () => {
      if (!scheduled) {
        scheduled = true;
        requestAnimationFrame(report);
      }
    },
    { passive: true },
  );
  // A section jump belongs to the document, not the catalog's Back stack.
  addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest?.('a[href^="#"]');
    const hash = link?.getAttribute('href');
    if (!hash || hash.length < 2 || (link.target && link.target !== '_self')) return;
    let target;
    try {
      target = document.getElementById(decodeURIComponent(hash.slice(1)));
    } catch {
      return;
    }
    if (target) {
      event.preventDefault();
      location.replace(hash);
    }
  });
  addEventListener('message', event => {
    if (event.source !== parent || event.data?.type !== 'smena:reader-restore') return;
    restorePosition(event.data);
  });
  function restorePosition({ path = [], section, offset, y }) {
    if (!Array.isArray(path) || !Number.isFinite(offset) || !Number.isFinite(y)) return;
    const headings = getSections();
    lastPosition = { path, section, offset, y };
    if (!path.length && headings[section]) {
      restore(scrollY + headings[section].heading.getBoundingClientRect().top + offset);
      return;
    }
    for (let index = path.length - 1; index >= 0; index--) {
      const match = headings.find(entry => entry.path.at(-1) === path[index]);
      if (match) {
        const delta = index === path.length - 1 ? offset : 0;
        restore(scrollY + match.heading.getBoundingClientRect().top + delta);
        return;
      }
    }
    restore(y);
  }
  addEventListener('keydown', event => {
    if (event.key === 'Escape' && !event.defaultPrevented && !event.isComposing && !event.repeat) {
      event.preventDefault();
      parent.postMessage({ type: 'smena:reader-exit-focus' }, '*');
    }
  });
  const ready = () => requestAnimationFrame(() => parent.postMessage({ type: 'smena:reader-ready' }, '*'));
  if (document.readyState === 'complete') ready();
  else addEventListener('load', ready, { once: true });
}
