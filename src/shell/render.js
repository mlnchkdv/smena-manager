/* =====================================================================
   SHELL: render loop, router, sidebar, topbar, skeletons, filter engine
   ===================================================================== */
import { $, $$ } from '../core/utils.js';
import { knowledgeFolderOverlay } from '../shared/knowledge-layout.js';
import { D, S, mem, proj, team } from '../core/store.js';
import { applyPrefs } from '../core/theme.js';
import { enhanceSelects, selectMenu } from '../ui/select.js';
import { renderShell } from './layout.js';
import { PROJECT_TABS } from '../shared/project-tabs.js';
import { revealProjectView } from '../ui/project-view-picker.js';
import { renderLayer } from '../overlays/drawer.js';
import { placePop } from '../overlays/popovers.js';
import { renderAuth, authShell } from '../pages/auth.js';
import { isRussian, t as tr, translateApp, translateElement, loadRussianLabels, russianLabelsState } from '../core/i18n.js';
import { normalizeTablists } from '../ui/tabs.js';
import { resizeKnowledgeTitle } from '../ui/knowledge-title.js';
import { captureKnowledgeDisclosures } from '../ui/knowledge-disclosure.js';
import { PRODUCT_NAME } from '../shared/product.js';
import { mountGoogleSignIn } from '../core/google-signin.js';
import { appLocationPath } from '../shared/app-location.js';
import { filePreviewPolicy } from '../shared/file-preview-policy.js';
import { disposeClosedPreviews, ensureFilePreview, mountPdfPreviews, preserveFilePlayers } from '../core/file-preview.js';
import { closeActionMenus, positionActionMenus, captureActionMenuState } from '../ui/disclosure.js';
import { refreshBookmarkReading } from '../ui/bookmark-reading.js';
import { replaceReadingMarkup } from '../ui/knowledge-reading-surface.js';
import { captureGraphQueryPosition, restoreGraphQueryPosition } from '../ui/graph-query-position.js';
import { refreshFolderKeyboard } from '../ui/knowledge-folder-keyboard.js';
let knowledgeGridKeyboard, knowledgeGridKeyboardLoading;
import { refreshKnowledgeFind } from '../ui/knowledge-find.js';
import { refreshKnowledgeOutline } from '../ui/knowledge-outline.js';
import { captureReaderPosition, restoreReaderPosition } from '../ui/knowledge-reader-position.js';
import { writeLayoutPreference } from '../core/view-layout-preferences.js';
import { updateCompactSearch } from '../ui/compact-search.js';
import { captureWorkContext, restoreWorkContext, restoreWorkScroll, saveWorkHistory } from '../core/work-navigation.js';
import { NAVIGATION_ITEMS } from '../shared/sidebar-preferences.js';
import { needsTaskWorkflowCommands, prepareTaskWorkflowCommands } from '../core/task-workflow-loader.js';

export const ROUTE_NAMES = {
  ...Object.fromEntries(NAVIGATION_ITEMS.map(item => [item[0], item[1]])),
  ...{ search: 'Search', member: 'Member', team: 'Team', whiteboard: 'Whiteboard', system: 'Design system', states: 'System states' },
};
export const ROUTE_ICONS = {
  ...Object.fromEntries(NAVIGATION_ITEMS.map(item => [item[0], item[2]])),
  ...{ search: 'search', whiteboard: 'panels-top-left', system: 'component', states: 'layers' },
};

export function go(route, params = {}, opt = {}) {
  if (route === 'project' && params.tab === 'whiteboard') {
    const board = D().whiteboards?.find(b => b.legacyProject === params.id);
    route = board ? 'whiteboard' : 'whiteboards';
    params = board ? { id: board.id } : { project: params.id };
  }
  if (S.ui.beforeWorkspaceSettingsLeave?.(route, params, opt) === false) return;
  const form = S.ui.modals.at(-1);
  if (['task', 'researchForm'].includes(form?.type) && form.beforeClose?.() === false) {
    form.afterDraftClose = () => go(route, params, opt);
    return;
  }
  closeActionMenus();
  if (route !== 'graph') S.ui.graphFocus = false;
  S.ui.restoringFilePath = null;
  if (route === 'project' && !params.tab) params.tab = 'board';
  const same = S.ui.route === route && JSON.stringify(S.ui.params) === JSON.stringify(params);
  if (!same && !opt.back && !opt.fromPopstate) {
    const context = captureWorkContext();
    if (context && opt.workFocus) context.focus = focusKey(opt.workFocus);
    S.ui.history.push({ route: S.ui.route, params: S.ui.params, context });
    if (S.ui.history.length > 50) S.ui.history.shift();
    saveWorkHistory(context);
  }
  if (!same)
    S.ui.materialSource =
      opt.materialSource === 'graph'
        ? { route: 'graph', params: { ...S.ui.params } }
        : opt.materialSource === 'search'
          ? { route: 'search', params: {}, query: S.ui.searchQ, category: S.ui.searchCat }
          : null;
  if (!same) S.ui.profileAccess = null;
  const fromMobileNav = innerWidth <= 900 && S.ui.mnav;
  S.ui.route = route;
  S.ui.params = params;
  S.ui.mnav = false;
  S.ui.sel.clear();
  S.ui.pop = null;
  S.ui.composer = null;
  S.ui.editCell = null;
  if (route !== 'knowledge') S.ui.knowledgeDrawer = null;
  if (!opt.keepDrawer && S.ui.drawer && (!same || innerWidth < 900)) S.ui.drawer = null;
  const context = restoreWorkContext(opt.workContext);
  // Pages render instantly; motion (not a fake wait) carries the transition.
  clearTimeout(go._t);
  S.ui.loading = false;
  if (!same && !opt.fromPopstate) syncBrowserLocation({ push: !opt.back });
  if (!same) fxSet(opt.tab ? { tab: true, tabs: true } : { route: true, tabs: true });
  render();
  const c = $('.content');
  if (fromMobileNav) c?.focus({ preventScroll: true });
  if (context) restoreWorkScroll(context);
  else if (c && !same) c.scrollTop = 0;
}

export function syncBrowserLocation(options = {}) {
  if (!S.ui.locationReady || S.ui.auth || typeof window === 'undefined') return;
  if (S.ui.restoringFilePath === location.pathname) return;
  const path = appLocationPath(D(), S.ui);
  if (`${location.pathname}${location.search}` === path && !location.hash) return;
  window.history[options.push ? 'pushState' : 'replaceState'](
    {
      smena: true,
      ...(options.fromFileCatalog || (history.state?.fromFileCatalog && S.ui.modals.at(-1)?.type === 'filePreview') ? { fromFileCatalog: true } : {}),
      ...(options.taskFromWork ? { taskFromWork: true } : {}),
      ...(options.noteFromCatalog || (history.state?.noteFromCatalog && S.ui.route === 'knowledge' && S.ui.knowledgeDrawer && !options.push)
        ? { noteFromCatalog: true }
        : {}),
    },
    '',
    path,
  );
}

/* One-shot motion flags: read by templates during the next render, then cleared, so full re-renders never replay them. */
export const reduceMotion = () => S.prefs.motion === 'reduce' || (S.prefs.motion !== 'full' && matchMedia('(prefers-reduced-motion: reduce)').matches);
export function fxSet(o) {
  S.ui.fx = Object.assign(S.ui.fx || {}, o);
}
export const fxc = (kind, id) => (S.ui.fx && S.ui.fx[kind] === id ? ' fx-' + kind : '');
/* Focus survives full re-renders: every control is addressable by its data-* identity. */
export const FKEYS = [
  'focusSelect',
  'in',
  'index',
  'a',
  'id',
  'r',
  'tab',
  'view',
  'pop',
  'ctx',
  'k',
  'v',
  'sec',
  'i',
  'field',
  'sid',
  'key',
  'e',
  'f',
  'dragCard',
  'taskRow',
  'date',
  'due',
  'folder',
  'project',
];
export function focusKey(el) {
  if (!el || el === document.body || !el.tagName) return null;
  if (el.id) return '#' + CSS.escape(el.id);
  const d = el.dataset || {};
  const parts = FKEYS.filter(k => d[k] != null).map(k => `[data-${k.replace(/[A-Z]/g, m => '-' + m.toLowerCase())}="${CSS.escape(d[k])}"]`);
  if (!parts.length) return null;
  const selector = el.tagName.toLowerCase() + parts.join('');
  if (d.a === 'newProject' && el.closest('.content')) return '.content ' + selector;
  const surfaces = ['knowledge-drawer', 'drawer', 'modal', 'whiteboard-selection', 'graph-detail'];
  const surface = el.closest(surfaces.map(name => '.' + name).join(','));
  return surface && surface !== el ? `.${surfaces.find(name => surface.classList.contains(name))} ${selector}` : selector;
}
export function tryFocus(key) {
  if (!key) return false;
  let el;
  try {
    el = document.querySelector(key);
  } catch {
    return false;
  }
  // Mobile filter choices can intentionally close their enclosing disclosure.
  // Its summary is the visible continuation when the chosen field is hidden.
  const closed = el?.closest('details:not([open])');
  if (closed && !closed.querySelector(':scope > summary')?.contains(el)) el = closed.querySelector(':scope > summary');
  if (el && el.offsetParent !== null) {
    el.focus({ preventScroll: true });
    if (el.matches('.files-page [data-a="previewFile"]')) {
      requestAnimationFrame(() => {
        if (document.activeElement !== el || !el.isConnected) return;
        const nav = document.querySelector('.bottomnav');
        if (!nav?.getClientRects().length) return;
        const delta = el.getBoundingClientRect().bottom - nav.getBoundingClientRect().top;
        if (delta > 0) document.getElementById('main-content')?.scrollBy(0, Math.ceil(delta) + 8);
      });
    }
    return document.activeElement === el;
  }
  return false;
}
export function pageTitle() {
  const u = S.ui;
  if (u.auth) return PRODUCT_NAME;
  let title = ROUTE_NAMES[u.route] || 'Not found';
  if (u.route === 'project' && proj(u.params.id))
    title = `${tr((PROJECT_TABS.find(x => x[0] === u.params.tab) || [0, 'Saved view'])[1])} · ${proj(u.params.id).name}`;
  if (u.route === 'member' && mem(u.params.id)) title = mem(u.params.id).name;
  if (u.route === 'team' && team(u.params.id)) title = team(u.params.id).name;
  return `${tr(title)} · ${D().ws.name}`;
}
/* Anything clickable is keyboard-reachable: non-native [data-a] controls get a role and a tab stop. */
export function makeFocusable() {
  for (const el of document.querySelectorAll('[data-a]:not(button):not(a):not(input):not(label):not(select):not(textarea):not([tabindex])')) {
    if (el.matches('tr,.scrim,.modal-wrap,.drawer-scrim,.side-scrim')) continue;
    el.tabIndex = 0;
    if (!el.hasAttribute('role')) el.setAttribute('role', el.dataset.a === 'go' ? 'link' : 'button');
  }
}
let graphSurfaceRestorer;
export const registerGraphSurfaceRestorer = restorer => {
  graphSurfaceRestorer = restorer;
};
var knowledgeReadingRestorer;
export function registerKnowledgeReadingRestorer(restorer) {
  knowledgeReadingRestorer = restorer;
}
export function render(previewOnly) {
  if (isRussian() && russianLabelsState() !== 'ready') {
    applyPrefs();
    document.documentElement.lang = 'ru';
    const root = $('#app'),
      failed = russianLabelsState() === 'failed';
    // Keep an existing form/draft in place until its locale is ready. A cold
    // boot can fetch the language pack while session/storage reads run.
    if (!root.childElementCount || failed)
      root.innerHTML = authShell(
        `<section class="auth-card" role="status"><h1>${failed ? 'Не удалось загрузить интерфейс' : 'Загружаем интерфейс…'}</h1>${failed ? '<p>Проверьте соединение и обновите страницу. Сохранённые данные остаются на устройстве.</p><button class="btn btn-primary" data-a="reloadLanguage">Обновить страницу</button>' : ''}</section>`,
      );
    if (!failed && !render._localePending) {
      render._localePending = true;
      void loadRussianLabels().then(
        () => {
          render._localePending = false;
          render();
        },
        () => {
          render._localePending = false;
          render();
        },
      );
    }
    return;
  }
  if (S.ui.currentUser && !S.ui.auth && needsTaskWorkflowCommands(D())) prepareTaskWorkflowCommands(render);
  captureGraphQueryPosition();
  captureReaderPosition();
  captureActionMenuState();
  captureKnowledgeDisclosures();
  const selectState = selectMenu.capture();
  // A background read may redraw the page while an option/search has focus.
  // Close to its trigger before capturing focus, then restore the rebuilt trigger.
  if (selectMenu.el?.contains(document.activeElement)) selectMenu.close(true);
  S.ui.renderRevision = (S.ui.renderRevision || 0) + 1;
  if (S.ui.auth || !S.ui.currentUser) {
    for (const upload of S.ui.uploads || []) upload.controller?.abort();
    S.ui.uploads = [];
  }
  disposeClosedPreviews();
  // A selected PDF can start loading before the catalog redraw and the first
  // lazy dialog bundle. The dialog will reuse this modal's preview state.
  const modal = S.ui.modals.at(-1);
  // A PDF update only changes the layer. Keep the mounted shell on both the
  // catalog and the direct reader; ordinary renders still update permissions.
  const keepFileShell =
    modal?.type === 'filePreview' &&
    previewOnly === modal &&
    !S.ui.auth &&
    S.ui.route === 'files' &&
    Boolean($('#main-content .files-page') || (modal.directPdf && $('#app .shell')));
  if (!S.ui.auth && S.ui.currentUser && modal?.type === 'filePreview' && !modal.preview && filePreviewPolicy(modal.file).kind === 'pdf')
    ensureFilePreview(modal, () => render(modal));
  const restorePlayers = preserveFilePlayers();
  applyPrefs();
  document.documentElement.lang = isRussian() ? 'ru' : 'en';
  const manifest = document.querySelector('link[rel="manifest"]');
  const manifestPath = `/manifest-${document.documentElement.lang}.json`;
  if (manifest && manifest.getAttribute('href') !== manifestPath) manifest.setAttribute('href', manifestPath);
  const prevOv = render._ov || {};
  const ov = {
    pop: !!S.ui.pop,
    modals: S.ui.modals.length,
    drawer: S.ui.drawer,
    knowledgeDrawer: S.ui.knowledgeDrawer,
    pal: !!S.ui.palette,
    sub: !!S.ui.subOpen,
    inbox: S.ui.route === 'inbox' ? S.ui.inboxSel : null,
  };
  // Entrances animate only on the render where the surface first appears.
  const fx = S.ui.fx || (S.ui.fx = {});
  if (ov.drawer && prevOv.drawer !== ov.drawer) fx.drawer = true;
  // Moving between notes keeps the reader open; do not replay its entrance.
  if (ov.knowledgeDrawer && !prevOv.knowledgeDrawer) fx.knowledgeDrawer = true;
  if (ov.modals > (prevOv.modals || 0)) fx.modal = ov.modals;
  const popSig = S.ui.pop ? [S.ui.pop.type, S.ui.pop.id, S.ui.pop.i, S.ui.pop.field, S.ui.pop.ctx, S.ui.pop.key].join('|') : '';
  if (popSig && popSig !== render._popSig) fx.pop = true;
  render._popSig = popSig;
  if (S.ui.sel.size && !render._selN) fx.bulk = true;
  render._selN = S.ui.sel.size;
  const authSig = S.ui.auth ? S.ui.auth + (S.ui.auth === 'onboarding' ? S.ui.onb : '') : '';
  if (authSig && authSig !== render._authSig) fx[S.ui.auth === 'onboarding' ? 'step' : 'auth'] = true;
  render._authSig = authSig;
  const a = document.activeElement;
  const fid = a && a.id;
  let s0 = null,
    s1 = null;
  const fkey = focusKey(a);
  try {
    s0 = a.selectionStart;
    s1 = a.selectionEnd;
  } catch {
    /* not supported here; safe to skip */
  }
  const keep = $$('[data-keep]').map(el => [el.dataset.keep, el.scrollTop, el.scrollLeft]);
  const restoreGraphSurface = graphSurfaceRestorer?.();
  const restoreKnowledgeSurface = knowledgeReadingRestorer?.();
  if (!keepFileShell) {
    const appHtml = S.ui.auth ? renderAuth() : renderShell();
    if (restoreKnowledgeSurface) restoreKnowledgeSurface.replace($('#app'), appHtml);
    else replaceReadingMarkup($('#app'), appHtml);
  }
  restoreGraphSurface?.();
  const layerHtml = renderLayer();
  if (restoreKnowledgeSurface) restoreKnowledgeSurface.replace($('#layer'), layerHtml);
  else replaceReadingMarkup($('#layer'), layerHtml);
  restoreKnowledgeSurface?.finish();
  restorePlayers();
  mountPdfPreviews();
  if (keepFileShell) translateElement($('#layer'));
  else translateApp();
  normalizeTablists();
  makeFocusable();
  // Focus keys may point to enhanced triggers; create them before restoration.
  enhanceSelects();
  keep.forEach(([k, t, l]) => {
    const el = document.querySelector(`[data-keep="${CSS.escape(k)}"]`);
    if (el) {
      el.scrollTop = t;
      el.scrollLeft = l;
    }
  });
  const board = document.querySelector('.board[data-initial-column]');
  const compactBoard = board && matchMedia('(max-width: 1024px)').matches;
  if (compactBoard && !keep.some(([key]) => key === board.dataset.keep)) {
    const column = board.querySelector('[data-drop-col="' + CSS.escape(board.dataset.initialColumn) + '"]');
    if (column)
      board.scrollLeft = column.getBoundingClientRect().left - board.getBoundingClientRect().left - parseFloat(getComputedStyle(board).paddingLeft || 0);
  }
  if (compactBoard) {
    let touched = false;
    board.addEventListener(
      'pointerdown',
      () => {
        touched = true;
      },
      { passive: true },
    );
    board.addEventListener(
      'wheel',
      () => {
        touched = true;
      },
      { passive: true },
    );
    board.addEventListener('scrollend', () => {
      if (!touched) return;
      touched = false;
      const left = board.getBoundingClientRect().left + parseFloat(getComputedStyle(board).paddingLeft || 0);
      const columns = [...board.querySelectorAll('[data-drop-col]')];
      const nearest = columns.reduce(
        (best, column) => (Math.abs(column.getBoundingClientRect().left - left) < Math.abs(best.getBoundingClientRect().left - left) ? column : best),
        columns[0],
      );
      if (nearest) {
        writeLayoutPreference('board-column:' + board.dataset.boardKey, nearest.dataset.dropCol);
      }
    });
  }
  if (fid) {
    const el = document.getElementById(fid);
    if (el && el !== document.activeElement) {
      el.focus({ preventScroll: true });
      try {
        if (s0 != null) el.setSelectionRange(s0, s1);
      } catch {
        /* not supported here; safe to skip */
      }
    }
  }
  // Return focus to whatever opened a surface that just closed; otherwise keep the control that had it.
  const lost = () => !document.activeElement || document.activeElement === document.body;
  if (prevOv.modals > ov.modals) {
    const k = (S.ui.modalOpeners ||= []).splice(ov.modals).shift();
    if (lost()) tryFocus(k);
  }
  if (prevOv.pop && !ov.pop && lost()) tryFocus(S.ui.popOpener);
  if (prevOv.drawer && !ov.drawer && lost()) tryFocus(S.ui.drawerOpener);
  if (prevOv.knowledgeDrawer && !ov.knowledgeDrawer && lost()) tryFocus(S.ui.knowledgeDrawerOpener);
  if (prevOv.pal && !ov.pal && lost()) tryFocus(S.ui.palOpener);
  if (prevOv.sub && !ov.sub && lost()) tryFocus('.drawer .subt button.s[data-sid="' + (S.ui.lastSub || '') + '"]');
  if (lost() && fkey && tryFocus(fkey)) {
    try {
      if (s0 != null) document.activeElement.setSelectionRange(s0, s1);
    } catch {
      /* Non-text controls and collapsed disclosure summaries have no caret. */
    }
  }
  render._ov = ov;
  const played = S.ui.fx;
  S.ui.fx = {};
  if (played.route && !reduceMotion()) countUp();
  const title = pageTitle();
  if (document.title !== title) {
    document.title = title;
    const live = document.getElementById('sr-live');
    if (live && !S.ui.loading) live.textContent = title.split(' · ').slice(0, -1).join(', ');
  }
  afterRender();
  const inbox = document.querySelector('.inbox-narrow.has-selection .inbox-prev');
  if (inbox && !S.ui.pop && !S.ui.modals.length && !S.ui.drawer && !S.ui.palette && (prevOv.inbox !== ov.inbox || !render._inboxModal)) {
    inbox.querySelector('[data-k="inboxSel"]')?.focus({ preventScroll: true });
  } else if (!inbox && prevOv.inbox && !ov.inbox && S.ui.route === 'inbox') {
    document.querySelector('.notification-open[data-id="' + CSS.escape(prevOv.inbox) + '"]')?.focus({ preventScroll: true });
  }
  render._inboxModal = !!inbox;
  restoreGraphQueryPosition();
  selectMenu.restore(selectState);
  syncBrowserLocation();
  window.dispatchEvent(new Event('smena:rendered'));
}
let thumbnailModule;
let knowledgeTableModule;
// WebKit may blur a focused sidebar control as soon as a media query hides it,
// before the resize render can inspect activeElement. Remember only the last
// meaningful focus location; dialogs/editors replace this flag on focusin.
let sidebarHadFocus = false;
document.addEventListener('focusin', event => {
  if (event.target === document.body || event.target === document.documentElement) return;
  sidebarHadFocus = !!event.target.closest?.('.side');
});
let layoutMain;
let layoutFrame;
let bottomNav;
function updateBottomNavHeight() {
  document.documentElement.style.setProperty('--bottom-nav-height', `${document.querySelector('.bottomnav')?.getBoundingClientRect().height || 0}px`);
}
const bottomNavObserver = new ResizeObserver(updateBottomNavHeight);
const layoutObserver = new ResizeObserver(() => {
  cancelAnimationFrame(layoutFrame);
  layoutFrame = requestAnimationFrame(() => {
    if (!layoutMain?.isConnected) return;
    updateBottomNavHeight();
    const drawer = document.querySelector('.drawer:not(.knowledge-drawer)');
    if (drawer && drawer.getAttribute('aria-modal') !== String(S.ui.drawerFull || innerWidth <= 640)) {
      render();
      return;
    }
    const filters = document.querySelector('.files-filter-options');
    if (filters && filters.classList.contains('is-mobile') !== layoutMain.clientWidth <= 850) {
      render();
      return;
    }
    const trashFilters = document.querySelector('.trash-filter-options');
    if (trashFilters && trashFilters.classList.contains('ui-menu') !== layoutMain.clientWidth <= 640) {
      render();
      return;
    }
    const inbox = document.querySelector('.inbox-grid');
    if (inbox && inbox.classList.contains('inbox-narrow') !== (innerWidth <= 900 || layoutMain.clientWidth < 760)) {
      render();
      return;
    }
    if (S.ui.route !== 'knowledge') return;
    const compact = knowledgeFolderOverlay(innerWidth, S.ui.collapsed, layoutMain.clientWidth);
    if (compact !== S.ui.knowledgeFolderOverlay) {
      const folderFocus = !!document.activeElement?.closest('.knowledge-sidebar');
      S.ui.knowledgeMobileFolders = false;
      render();
      if (folderFocus && (document.activeElement === document.body || document.activeElement?.closest('[inert]')))
        document.getElementById('knowledge-view-title')?.focus({ preventScroll: true });
    }
  });
});
let catalogContextModule;
function refreshThumbnails() {
  if (!thumbnailModule && !document.querySelector('[data-file-thumb]')) return;
  thumbnailModule ||= import('../core/file-thumbnails.js');
  void thumbnailModule
    .then(module => module.syncFileThumbnails())
    .catch(() => {
      // Thumbnails are optional; keep the placeholder and normal file actions.
      thumbnailModule = null;
    });
}

let whiteboardModule;
export function afterRender() {
  revealProjectView();
  if (whiteboardModule || document.querySelector('.project-whiteboard')) {
    whiteboardModule ||= import('../features/project-whiteboard.js');
    void whiteboardModule
      .then(module => module.mountProjectWhiteboard())
      .catch(() => {
        whiteboardModule = null;
      });
  }
  const readerActive = !S.ui.modals.length && !S.ui.palette;
  if (readerActive) {
    resizeKnowledgeTitle();
    refreshKnowledgeOutline();
    refreshKnowledgeFind();
    restoreReaderPosition();
  }
  const catalogActive = readerActive && !S.ui.knowledgeDrawer && !S.ui.drawer;
  if (catalogActive) refreshFolderKeyboard();
  if (S.ui.route === 'knowledge' && catalogActive) {
    if (knowledgeGridKeyboard) knowledgeGridKeyboard.refreshKnowledgeGridKeyboard();
    else
      knowledgeGridKeyboardLoading ||= import('../ui/knowledge-grid-keyboard.js').then(module => {
        knowledgeGridKeyboard = module;
        if (S.ui.route === 'knowledge' && !S.ui.knowledgeDrawer && !S.ui.drawer && !S.ui.modals.length && !S.ui.palette) module.refreshKnowledgeGridKeyboard();
      });
  }
  if (knowledgeTableModule || document.querySelector('.knowledge-table-wrap')) {
    knowledgeTableModule ||= import('../ui/knowledge-table.js');
    void knowledgeTableModule
      .then(module => module.refreshKnowledgeTables())
      .catch(() => {
        knowledgeTableModule = null;
      });
  }
  const currentMain = document.querySelector('.main');
  if (currentMain !== layoutMain) {
    layoutObserver.disconnect();
    layoutMain = currentMain;
    if (layoutMain) layoutObserver.observe(layoutMain);
  }
  if (
    S.ui.currentUser &&
    (S.ui.route === 'graph' ||
      S.ui.route === 'search' ||
      S.ui.palette?.q ||
      document.querySelector('[data-catalog-key]') ||
      S.ui.modals.some(modal => modal.file || modal.type === 'relations'))
  ) {
    catalogContextModule ||= import('../features/catalog-context.js');
    void catalogContextModule
      .then(module => module.refreshCatalogContext())
      .catch(() => {
        catalogContextModule = null;
      });
  }
  const shell = document.querySelector('.shell');
  if (shell) shell.inert = !!document.querySelector('.drawer[aria-modal="true"]') || !!S.ui.modals.length || !!S.ui.palette;
  const inboxModal = !!document.querySelector('.inbox-narrow.has-selection');
  const mobileFolders = S.ui.knowledgeMobileFolders && S.ui.route === 'knowledge' && S.ui.knowledgeFolderOverlay;
  const knowledgeMain = document.querySelector('.knowledge-main');
  if (knowledgeMain) knowledgeMain.inert = !!mobileFolders;
  document.querySelectorAll('.side,.topbar,.bottomnav').forEach(el => {
    el.inert = !!mobileFolders || inboxModal;
  });
  const mobileNav = innerWidth <= 900;
  const navOpen = mobileNav && S.ui.mnav;
  const main = document.querySelector('.main');
  if (main) main.inert = !!navOpen;
  const side = document.querySelector('.side');
  if (side) {
    const inactive = !!mobileFolders || inboxModal || (mobileNav && !navOpen);
    // Focus restoration can find the same sidebar button after navigation.
    // Move it out before hiding the menu from assistive technology.
    if (inactive && (side.contains(document.activeElement) || (sidebarHadFocus && document.activeElement === document.body))) {
      document.activeElement.blur();
      if (!shell?.inert && !mobileFolders && !inboxModal) {
        document.getElementById('main-content')?.focus({ preventScroll: true });
        sidebarHadFocus = false;
      }
    }
    side.inert = inactive;
    side.setAttribute('aria-hidden', String(side.inert));
    side.setAttribute('role', navOpen ? 'dialog' : 'navigation');
    if (navOpen) side.setAttribute('aria-modal', 'true');
    else side.removeAttribute('aria-modal');
  }
  const bottom = document.querySelector('.bottomnav');
  if (bottom !== bottomNav) {
    bottomNavObserver.disconnect();
    bottomNav = bottom;
    if (bottomNav) bottomNavObserver.observe(bottomNav);
    updateBottomNavHeight();
  }
  if (bottom) bottom.inert = !!navOpen || !!mobileFolders || inboxModal;
  if (mobileFolders) {
    const sidebar = document.querySelector('.knowledge-sidebar');
    sidebar?.setAttribute('role', 'dialog');
    sidebar?.setAttribute('aria-modal', 'true');
    sidebar?.setAttribute('aria-label', tr('Folders'));
  }
  updateCompactSearch();
  refreshThumbnails();
  selectMenu.close();
  enhanceSelects();
  refreshBookmarkReading();
  positionActionMenus();
  placePop();
  revealActiveSetting();
  $$('textarea[data-autosize]').forEach(autosize);
  const pal = $('#pal-in');
  if (pal && !S.ui.pop && (!document.activeElement?.closest('.palette') || !document.activeElement.getClientRects().length)) pal.focus();
  if ((S.ui.route === 'project' && S.ui.params.tab === 'timeline') || S.ui.route === 'timeline') {
    void import('../views/timeline.js').then(module => module.tlAfter());
  }
  void mountGoogleSignIn();
}

export function revealActiveSetting() {
  const activeSetting = document.querySelector('.set-nav .sitem.on');
  if (activeSetting && matchMedia('(max-width: 1100px)').matches) activeSetting.scrollIntoView({ block: 'nearest', inline: 'center' });
}
/* Headline numbers count up once when a dashboard is entered. */
export function countUp() {
  for (const el of document.querySelectorAll('.fx-route .stat .v')) {
    const m = el.textContent.match(/^(\d+)(%?)$/);
    if (!m) continue;
    const to = +m[1],
      suf = m[2];
    if (to < 2) continue;
    const t0 = performance.now(),
      dur = 520;
    const step = now => {
      const k = Math.min(1, (now - t0) / dur);
      const e = 1 - Math.pow(1 - k, 3);
      if (!el.isConnected) return;
      el.textContent = Math.round(to * e) + suf;
      if (k < 1) requestAnimationFrame(step);
    };
    el.textContent = '0' + suf;
    requestAnimationFrame(step);
  }
}
function fitTaskTitle() {
  const title = document.getElementById('d-title');
  if (title) autosize(title);
}
window.addEventListener('resize', fitTaskTitle);
document.fonts?.addEventListener('loadingdone', fitTaskTitle);
export function autosize(el) {
  if (el.id === 'd-title' && globalThis.CSS?.supports('field-sizing', 'content')) return;
  el.style.height = 'auto';
  el.style.height = el.scrollHeight + 'px';
}
