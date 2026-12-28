/* ---------- keyboard ---------- */
import { $, $$ } from '../core/utils.js';
import { STATUSES } from '../core/constants.js';
import { S } from '../core/store.js';
import { go, render } from '../shell/render.js';
import { closeModal } from '../overlays/modals.js';
import { closePop } from '../overlays/popovers.js';
import { A, KEY } from './actions.js';
import { selectPaletteIndex } from '../ui/palette-selection.js';
import { moveTabFocus } from '../ui/tabs.js';
import { moveColorFocus } from '../ui/color-palette.js';
import { flushLocalSave } from '../core/store.js';
import { overlayAboveDiagram, trapSurfaceTab } from '../ui/diagram-focus.js';

export let gPending = 0;
document.addEventListener('keydown', e => {
  const mod = e.metaKey || e.ctrlKey;
  const t = e.target;
  const typing = t.matches?.('input, textarea, select, [contenteditable="true"]');
  if ((S.ui.route === 'knowledge' || S.ui.knowledgeDrawer) && !S.ui.auth) {
    if (mod && e.key.toLowerCase() === 's' && S.ui.knowledgeDrawer) {
      e.preventDefault();
      flushLocalSave();
      return;
    }
    if (mod && e.key.toLowerCase() === 'b' && t.id === 'knowledge-body') {
      e.preventDefault();
      A.formatKnowledge({ dataset: { format: 'bold' } });
      return;
    }
    if (mod && e.key === 'Enter' && t.closest('.knowledge-editor')) {
      e.preventDefault();
      A.toggleKnowledgeEditorPreview();
      return;
    }
    if (!typing && !mod && !S.ui.knowledgeDrawer && !S.ui.modals.length && !S.ui.palette) {
      if (e.key === '/') {
        e.preventDefault();
        document.querySelector('[data-in="knowledgeQuery"]')?.focus();
        return;
      }
      if (e.key.toLowerCase() === 'n') {
        e.preventDefault();
        if (S.ui.currentUser?.role !== 'viewer') A.newKnowledgeNote();
        return;
      }
    }
    if (e.key === 'Escape' && S.ui.knowledgeMobileFolders && !S.ui.modals.length) {
      e.preventDefault();
      A.toggleKnowledgeMobileFolders();
      return;
    }
  }
  const pl = S.ui.palette;
  if (
    !typing &&
    !mod &&
    !e.altKey &&
    !e.shiftKey &&
    !pl &&
    S.ui.modals.at(-1)?.type === 'filePreview' &&
    S.ui.modals.at(-1)?.previewContext?.ids.length > 1 &&
    ['ArrowLeft', 'ArrowRight'].includes(e.key)
  ) {
    e.preventDefault();
    A.stepFilePreview({ dataset: { direction: e.key === 'ArrowRight' ? '1' : '-1' } });
    return;
  }
  if (moveTabFocus(e) || moveColorFocus(e)) return;
  if (mod && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    pl ? A.closePalette() : A.openPalette();
    return;
  }
  if (mod && e.shiftKey && e.key.toLowerCase() === 'l') {
    e.preventDefault();
    A.toggleDark();
    return;
  }
  // Keep Tab inside whichever surface is modal right now.
  if (e.key === 'Tab') {
    const box = pl
      ? $('.palette')
      : S.ui.modals.length
        ? $$('.modal').pop()
        : S.ui.knowledgeDrawer
          ? $('.knowledge-drawer')
          : S.ui.knowledgeMobileFolders && S.ui.knowledgeFolderOverlay
            ? $('.knowledge-sidebar')
            : S.ui.mnav && !S.ui.pop && innerWidth <= 900
              ? $('.side')
              : S.ui.drawer && $('.drawer[aria-modal="true"]')
                ? $('.drawer[aria-modal="true"]')
                : !overlayAboveDiagram()
                  ? $('.inbox-narrow.has-selection .inbox-prev,.graph-page.is-focused,.project-whiteboard.is-focused')
                  : null;
    if (trapSurfaceTab(e, box)) return;
  }
  // Arrow keys move through open menus and pickers.
  if (S.ui.pop && !pl && (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Home' || e.key === 'End')) {
    const items = $$('.pop.floating .mi:not(:disabled), .pop.floating .valbtn, .pop.floating [data-a="popPick"]').filter(x => x.offsetParent !== null);
    if (items.length) {
      e.preventDefault();
      const i = items.indexOf(document.activeElement);
      const n =
        e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : e.key === 'ArrowDown' ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
      items[n].focus();
      return;
    }
  }
  if (pl) {
    if (t.matches('button,select') && e.key !== 'Escape') return;
    const n = pl._flat?.length || 0;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      pl.hl = selectPaletteIndex((pl.hl + 1) % Math.max(n, 1), true);
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      pl.hl = selectPaletteIndex((pl.hl - 1 + n) % Math.max(n, 1), true);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      A.palRun({ dataset: { i: pl.hl } });
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      A.closePalette();
      return;
    }
    if (e.key === 'Tab' && t.id === 'pal-in' && !e.shiftKey && pl.mode === 'cmd') {
      e.preventDefault();
      pl.mode = 'search';
      pl.hl = 0;
      render();
      return;
    }
    if (e.key === 'Backspace' && !pl.q && pl.mode !== 'cmd') {
      e.preventDefault();
      pl.mode = 'cmd';
      render();
      return;
    }
    return;
  }
  if (e.key === 'Escape') {
    if (S.ui.pop) {
      closePop();
      return;
    }
    if (S.ui.mention) {
      S.ui.mention = null;
      render();
      return;
    }
    if (S.ui.editCell) {
      S.ui.editCell = null;
      render();
      return;
    }
    if (!S.ui.modals.length && !S.ui.drawer && !S.ui.mnav && !document.querySelector('.ui-menu[open]')) {
      const calendar = document.querySelector('.cal-settings-toggle[aria-expanded=true]');
      if (calendar?.getClientRects().length) {
        e.preventDefault();
        A.toggleCalendarControls();
        document.querySelector('.cal-settings-toggle')?.focus({ preventScroll: true });
        return;
      }
      if (document.querySelector('.whiteboard-outline')) {
        e.preventDefault();
        const canvas = document.querySelector('.whiteboard-mobile-view [data-view=canvas]');
        A.whiteboardToggleOutline(canvas?.getClientRects().length ? canvas : undefined);
        return;
      }
      if (t.id === 'research-query' || document.querySelector('.research-search[data-search-active]')) {
        e.preventDefault();
        t.blur();
        document.querySelector('.research-search')?.removeAttribute('data-search-active');
        document.getElementById('research-results')?.focus({ preventScroll: true });
        return;
      }
    }
    if (S.ui.composer && !S.ui.modals.length) {
      e.preventDefault();
      A.cancelComposer();
      return;
    }
    if (S.ui.modals.length) {
      closeModal(true);
      return;
    }
    if (document.querySelector('.bookmark-inline-search') && !S.ui.mnav && !S.ui.drawer) {
      e.preventDefault();
      A.searchBookmarkCatalog();
      return;
    }
    if (S.ui.subOpen) {
      if (typing) t.blur();
      S.ui.lastSub = S.ui.subOpen.sid;
      A.closeSub();
      return;
    }
    if (document.querySelector('.inbox-narrow.has-selection') && !S.ui.drawer) {
      A.set({ dataset: { k: 'inboxSel', v: '' } });
      return;
    }
    if (S.ui.knowledgeDrawer) {
      if (typing) t.blur();
      A.closeKnowledgeDrawer();
      return;
    }
    if (S.ui.drawer) {
      if (typing) t.blur();
      A.closeDrawer();
      return;
    }
    if (S.ui.mnav) {
      A.closeMnav();
      return;
    }
    if (S.ui.graphFiltersOpen && S.ui.route === 'graph') {
      e.preventDefault();
      A.toggleGraphFilters();
      return;
    }
    if (S.ui.graphFocus && S.ui.route === 'graph') {
      A.toggleGraphFocus();
      return;
    }
    if (S.ui.route === 'settings' && S.ui.settingsSearchReturn && S.ui.settingsSearchReturn.params === S.ui.params) {
      e.preventDefault();
      S.ui.settingsQuery = S.ui.settingsSearchReturn.query;
      S.ui.settingsSearchReturn = null;
      S.ui.settingsSearchOpen = true;
      render();
      document.querySelector('.settings-section-nav .settings-search-result')?.focus({ preventScroll: true });
      return;
    }
    if (S.ui.route === 'settings' && globalThis.SmenaSession && document.getElementById('settings-find-mobile')?.getClientRects().length) {
      e.preventDefault();
      A.closeSettingsSearch();
      return;
    }
    if (S.ui.route === 'bookmarks' && S.ui.bookmarkSelecting) {
      e.preventDefault();
      A.clearBookmarkSelection();
      document.querySelector('[data-a="startBookmarkSelection"]')?.focus({ preventScroll: true });
      return;
    }
    if (S.ui.route === 'knowledge' && S.ui.knowledgeSelecting) {
      e.preventDefault();
      A.clearKnowledgeSelection();
      document.querySelector('[data-a="startKnowledgeSelection"]')?.focus({ preventScroll: true });
      return;
    }
    if (S.ui.fileSelecting && document.querySelector('.files-selection-bar')) {
      e.preventDefault();
      A.clearFileSelection();
      return;
    }
    if (t.matches('input[data-in="viewQ"]')) {
      e.preventDefault();
      t.blur();
      return;
    }
    if (t.value && t.id === 'graph-search') {
      e.preventDefault();
      t.blur();
      A.clearGraphQuery(null, false);
      return;
    }
    // The IME resize or an arriving result can replace the focused input.
    // Android dispatches Back to the new active element, sometimes the body.
    if (
      globalThis.SmenaSession &&
      !document.querySelector('.files-filter-options[open], .knowledge-filter-options[open], .knowledge-view-options[open], .ui-menu[open]')
    ) {
      const field = document.querySelector('#workspace-file-q, #knowledge-search, #bookmark-search');
      if (field?.value && (!typing || field === t) && field.getClientRects().length) {
        e.preventDefault();
        field.blur();
        if (field.id === 'workspace-file-q') A.clearFileQuery(null, false);
        else if (field.id === 'knowledge-search') A.clearKnowledgeQuery(null, false);
        else A.clearSearchInput({ dataset: { input: field.id } }, false);
        return;
      }
    }
    if (t.value && ['workspace-file-q', 'knowledge-search'].includes(t.id)) {
      e.preventDefault();
      if (t.id === 'workspace-file-q') A.clearFileQuery();
      else {
        const refocus = !globalThis.SmenaSession;
        if (!refocus) t.blur();
        A.clearKnowledgeQuery(null, refocus);
      }
      return;
    }
    if (t.value && ['search-page-q', 'bookmark-search'].includes(t.id)) {
      e.preventDefault();
      const refocus = !globalThis.SmenaSession;
      if (!refocus) t.blur();
      A.clearSearchInput({ dataset: { input: t.id } }, refocus);
      return;
    }
    const disclosure = document.querySelector('.files-filter-options.is-mobile[open], .knowledge-view-options[open], .knowledge-filter-options[open]');
    if (disclosure) {
      e.preventDefault();
      disclosure.open = false;
      disclosure.querySelector('summary')?.focus({ preventScroll: true });
      return;
    }
    if (S.ui.sel.size) {
      A.clearSel();
      return;
    }
    if (typing) t.blur();
    return;
  }
  if (mod && e.key === 'Enter') {
    const top = S.ui.modals[S.ui.modals.length - 1];
    if (top?.type === 'task') {
      e.preventDefault();
      A.submitTask();
      return;
    }
    if (top?.type === 'project') {
      e.preventDefault();
      A.submitProject();
      return;
    }
    if (t.dataset?.keyModEnter) {
      e.preventDefault();
      KEY[t.dataset.keyModEnter]?.(t);
      return;
    }
  }
  if (e.key === 'Enter' && !e.shiftKey && t.dataset?.keyEnter) {
    e.preventDefault();
    KEY[t.dataset.keyEnter]?.(t);
    return;
  }
  if ((e.key === 'Enter' || e.key === ' ') && t.matches?.('[role="button"], [role="link"]') && t.tagName !== 'BUTTON') {
    e.preventDefault();
    if (typeof t.click === 'function') t.click();
    else t.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
    return;
  }
  if (typing || mod || e.altKey) return;
  if (S.ui.auth) return;
  // number keys inside status popover
  if (S.ui.pop?.type === 'status' && /^[1-5]$/.test(e.key)) {
    A.popPick({ dataset: { v: STATUSES[+e.key - 1].id } });
    return;
  }
  const k = e.key;
  if (gPending && Date.now() - gPending < 1200) {
    gPending = 0;
    const map = { h: 'home', t: 'mytasks', p: 'projects', i: 'inbox', c: 'calendar', s: 'settings', n: 'notifications', a: 'activity', m: 'members' };
    if (map[k.toLowerCase()]) {
      e.preventDefault();
      go(map[k.toLowerCase()]);
    }
    return;
  }
  if (S.ui.modals.length) return;
  if (k === 'g' || k === 'G') {
    gPending = Date.now();
    return;
  }
  if (k === '/') {
    e.preventDefault();
    A.openSearch();
    return;
  }
  if (k === 'n' || k === 'N') {
    e.preventDefault();
    A.newTask();
    return;
  }
  if (k === 'p' || k === 'P') {
    e.preventDefault();
    A.newProject();
    return;
  }
  if (k === '?') {
    e.preventDefault();
    A.shortcuts();
    return;
  }
  if (k === '[') {
    e.preventDefault();
    A.toggleSide();
    return;
  }
  if ((k === 'e' || k === 'E') && S.ui.drawer) {
    e.preventDefault();
    A.editTask({ dataset: { id: S.ui.drawer } });
    return;
  }
});
