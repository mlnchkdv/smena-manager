/* =====================================================================
   EVENT WIRING
   ===================================================================== */
import { selectPaletteIndex } from '../ui/palette-selection.js';
import { S } from '../core/store.js';
import { render, revealActiveSetting } from '../shell/render.js';
import { placePop } from '../overlays/popovers.js';
import { A, BLUR, DBL, IN } from './actions.js';

// WebKit can blur a search input on press and move its clear button
// before release. Keep the field focused so the click reaches the button.
document.addEventListener('mousedown', e => {
  if (e.button !== 0) return;
  const action = e.target.closest?.('[data-a]')?.dataset.a;
  const active = document.activeElement?.id;
  if ((action === 'clearFileQuery' && active === 'workspace-file-q') || (action === 'clearGraphQuery' && active === 'graph-search')) e.preventDefault();
});
document.addEventListener(
  'click',
  e => {
    if (S.ui.suppressClick) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    const el = e.target.closest('[data-a]');
    const inPop = e.target.closest('[data-pop-root]');
    if (S.ui.pop && !inPop) {
      const trig = el && (el.dataset.a === 'pop' || el.dataset.a === 'ctxBtn' || el.dataset.a === 'addFilter');
      if (!trig) {
        S.ui.pop = null;
        if (!el) {
          render();
          return;
        }
      }
    }
    if (S.ui.mention && !e.target.closest('.cbox') && !(el && el.dataset.a === 'pickMention')) {
      S.ui.mention = null;
      if (!el) render();
    }
    if (!el) return;
    if (el.tagName === 'A' && el.dataset.a === 'go') {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
    }
    if (el.tagName === 'BUTTON' || (el.tagName === 'INPUT' && el.type === 'checkbox' && el.dataset.a)) e.preventDefault();
    const fn = A[el.dataset.a];
    if (fn) {
      e.stopPropagation();
      fn(el, e);
    }
  },
  false,
);
document.addEventListener('dblclick', e => {
  const el = e.target.closest('[data-dbl]');
  if (el && DBL[el.dataset.dbl]) DBL[el.dataset.dbl](el, e);
});
document.addEventListener('contextmenu', e => {
  const el = e.target.closest('[data-ctx]');
  if (!el || e.target.closest('input,textarea,[contenteditable]')) return;
  e.preventDefault();
  S.ui.pop = { type: 'ctx', ctx: el.dataset.ctx, id: el.dataset.id, key: el.dataset.key, vid: el.dataset.vid, x: e.clientX, y: e.clientY, top: e.clientY };
  if (el.dataset.ctx === 'column') S.ui.pop.key = el.dataset.key;
  render();
});
export const isChangeEl = el => el.matches('select, input[type=checkbox], input[type=radio], input[type=file], input[type=date], input[type=color]');
document.addEventListener('input', e => {
  const el = e.target;
  if (!el.dataset || !el.dataset.in || isChangeEl(el)) return;
  IN[el.dataset.in]?.(el, e);
});
document.addEventListener('change', e => {
  const el = e.target;
  if (!el.dataset || !el.dataset.in || !isChangeEl(el)) return;
  IN[el.dataset.in]?.(el, e);
});
document.addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target;
  const n = f.dataset.submit;
  if (n && A[n]) A[n](f, e);
});
document.addEventListener('focusout', e => {
  const el = e.target;
  if (el?.dataset?.blur && BLUR[el.dataset.blur]) BLUR[el.dataset.blur](el);
});
document.addEventListener('mouseover', e => {
  const el = e.target.closest?.('[data-hover-i]');
  if (!el || !S.ui.palette) return;
  const i = +el.dataset.hoverI;
  if (S.ui.palette.hl === i) return;
  S.ui.palette.hl = selectPaletteIndex(i);
});
const repositionPop = () => {
  if (S.ui.pop) requestAnimationFrame(placePop);
};
// A height-only expansion with the same width signals the Android IME closing.
// Clear the old focus before a layout pass can re-focus the replacement textarea.
let editorViewport;
if (globalThis.SmenaSession) {
  document.addEventListener('focusin', e => {
    editorViewport = e.target.id === 'knowledge-body' ? { width: innerWidth, height: innerHeight } : null;
  });
  window.addEventListener('resize', () => {
    const field = document.activeElement;
    if (field?.id !== 'knowledge-body' || !editorViewport) return;
    if (editorViewport.width === innerWidth && innerHeight - editorViewport.height > 120) {
      editorViewport = null;
      field.blur();
      return;
    }
    editorViewport = { width: innerWidth, height: innerHeight };
  });
}
let mobileNavigation = innerWidth <= 900;
let compactControls = innerWidth <= 640;
let tabletTable = innerWidth > 640 && innerWidth <= 1024;
let calendarWidth = innerWidth;
function reconcileViewport() {
  const mobile = innerWidth <= 900;
  if (mobile !== mobileNavigation) {
    mobileNavigation = mobile;
    S.ui.mnav = false;
    render();
  }
  const isTablet = innerWidth > 640 && innerWidth <= 1024;
  if (tabletTable !== isTablet) {
    tabletTable = isTablet;
    if (document.querySelector('.tbl-wrap')) render();
  }
  const compact = innerWidth <= 640;
  const calendar = S.ui.route === 'calendar' || (S.ui.route === 'project' && S.ui.params.tab === 'calendar');
  const resizedCalendar = calendar && globalThis.SmenaSession && calendarWidth !== innerWidth;
  calendarWidth = innerWidth;
  if (compact !== compactControls || resizedCalendar) {
    compactControls = compact;
    if (calendar || S.ui.route === 'tasks') render();
  }
  if (innerHeight <= 560 && document.activeElement?.id === 'knowledge-body') document.activeElement.scrollIntoView({ block: 'nearest' });
  revealCompactInput();
  repositionPop();
  revealActiveSetting();
}
function revealCompactInput() {
  const field = document.activeElement;
  if (innerWidth > 900 || !field?.matches('#composer-in,#research-query')) return;
  const target = field.closest('.composer,.research-search') || field;
  target.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
}
document.addEventListener('focusin', event => {
  if (event.target.matches?.('#composer-in,#research-query')) requestAnimationFrame(revealCompactInput);
});
let viewportFrame;
const scheduleViewport = () => {
  if (viewportFrame) return;
  viewportFrame = requestAnimationFrame(() => {
    viewportFrame = null;
    reconcileViewport();
  });
};
addEventListener('resize', scheduleViewport);
// Host viewport overrides and mobile browser chrome do not always deliver the
// same window event sequence. Observe the layout and media boundary as well.
const navigationMedia = matchMedia('(max-width: 900px)');
navigationMedia.addEventListener('change', scheduleViewport);
const viewportObserver = new ResizeObserver(scheduleViewport);
viewportObserver.observe(document.documentElement);
window.visualViewport?.addEventListener('resize', scheduleViewport);
window.visualViewport?.addEventListener('resize', repositionPop);
window.visualViewport?.addEventListener('scroll', repositionPop);
try {
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (S.prefs.theme === 'system') render();
  });
} catch {
  /* not supported here; safe to skip */
}
