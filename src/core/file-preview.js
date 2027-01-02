import { rememberWork, fileVersion } from './resume-work.js';
import { rememberBoardPage } from './board-reading.js';
import { downloadWorkspaceFile, mediaContentUrl, getSessionGeneration, getSessionToken, getActiveWorkspace } from './api.js';
import { S, canSee, proj } from './store.js';
import { filePreviewPolicy } from '../shared/file-preview-policy.js';
import { uid } from './utils.js';
import { clampedMediaStart } from '../shared/whiteboard-media.js';
import { isRussian } from './i18n.js';
import { closeModal } from '../overlays/modals.js';

const previews = new Map();
let widthObserver;
export function resetHtmlPosition(modal) {
  modal.readingPosition = { path: [], offset: 0, y: 0 };
  try {
    sessionStorage.removeItem(readingKey(modal));
  } catch {
    /* Storage is optional. */
  }
}
function readingKey(modal) {
  const f = modal.file;
  return 'smena:html:' + JSON.stringify([S.ui.currentUser?.id, getActiveWorkspace(), f.id, f.storageName, f.updatedAt, f.bytes, !!modal.interactiveHtml]);
}
function readSessionPosition(modal) {
  try {
    const pos = JSON.parse(sessionStorage.getItem(readingKey(modal)));
    if (Number.isInteger(pos?.section) && Number.isFinite(pos.offset) && Number.isFinite(pos.y)) return { section: pos.section, offset: pos.offset, y: pos.y };
  } catch {
    /* Storage is optional in private windows. */
  }
}
export function fitHtmlReader() {
  const frame = document.querySelector('.html-reader iframe');
  if (frame)
    frame.contentWindow?.postMessage(
      { type: 'smena:reader-width', language: document.documentElement.lang, width: S.ui.modals.at(-1)?.originalWidth ? 0 : frame.clientWidth },
      '*',
    );
}

window.addEventListener('message', event => {
  if (event.origin !== 'null' || !event.data?.type?.startsWith?.('smena:reader-')) return;
  const modal = S.ui.modals.at(-1);
  if (modal?.preview?.kind !== 'html') return;
  const frame = document.querySelector('.html-reader iframe');
  if (!frame || frame.contentWindow !== event.source) return;
  const { type, path, section, offset, y } = event.data;
  if (type === 'smena:reader-exit-focus' && document.activeElement === frame) {
    // Take focus out of the frame before traversing history so repeated
    // messages cannot request another Back navigation while the reader closes.
    frame.closest('.html-reader')?.querySelector('.html-reader-close')?.focus({ preventScroll: true });
    closeModal(true);
  } else if (type === 'smena:reader-ready') {
    widthObserver?.disconnect();
    widthObserver = new ResizeObserver(() => {
      if (!frame.isConnected) return widthObserver.unobserve(frame);
      fitHtmlReader();
    });
    widthObserver.observe(frame);
    fitHtmlReader();
    const position = modal.readingPosition || readSessionPosition(modal);
    if (position) event.source.postMessage({ type: 'smena:reader-restore', ...position }, '*');
  } else if (
    type === 'smena:reader-position' &&
    Array.isArray(path) &&
    path.length <= 6 &&
    path.every(key => typeof key === 'string' && key.length <= 1800) &&
    Number.isFinite(offset) &&
    Number.isFinite(y)
  ) {
    modal.readingPosition = { path, offset, y };
    if (Number.isInteger(section)) {
      try {
        sessionStorage.setItem(readingKey(modal), JSON.stringify({ section, offset, y }));
      } catch {
        /* Keep the in-memory anchor. */
      }
    }
  }
});

export async function imagePreviewSize(url) {
  const image = new Image();
  image.src = url;
  await image.decode();
  if (!image.naturalWidth || !image.naturalHeight) throw new Error('Invalid image dimensions.');
  return { width: image.naturalWidth, height: image.naturalHeight };
}

function previewScopeCurrent(state) {
  return !S.ui.auth && state.owner === S.ui.currentUser?.id && state.generation === getSessionGeneration();
}

function fileAccessLost(modal) {
  const data = S.data;
  const file = data.files.find(item => item.id === modal.file.id) || modal.file;
  // A demand-loaded page can evict a readable file. Only a known deletion or
  // changed project access invalidates an open preview.
  return Boolean((file.project && !canSee(proj(file.project))) || data.trash?.some(item => item.kind === 'file' && item.data?.file?.id === file.id));
}

export function disposeClosedPreviews() {
  for (const [modal, state] of previews) {
    const open = S.ui.modals.includes(modal);
    const current = previewScopeCurrent(state);
    if (open && current && !fileAccessLost(modal)) continue;
    if (open && current) modal.preview = { kind: 'unavailable' };
    document.querySelectorAll('[data-file-player]').forEach(player => {
      if (player.dataset.filePlayer === modal.file.id && player.dataset.filePreviewKey === modal.previewInstance) {
        player.pause();
        player.removeAttribute('src');
        player.load();
      }
    });
    state.stopTrackingPdf?.();
    state.controller.abort();
    if (open && !current) S.ui.modals = S.ui.modals.filter(item => item !== modal);
    if (state.url) URL.revokeObjectURL(state.url);
    if (state.canvas) state.canvas.width = state.canvas.height = 0;
    previews.delete(modal);
  }
}

export function preparePdfWorker(signal) {
  performance.mark('smena:pdf:worker-requested');
  const pending = import('./pdf-preview.js').then(module => {
    const worker = module.startPdfWorker(signal);
    void worker.promise.then(
      () => performance.mark('smena:pdf:worker-ready'),
      () => {},
    );
    return worker;
  });
  void pending.catch(() => {});
  return pending;
}

export function ensureFilePreview(modal, refresh, { measureImage = false } = {}) {
  modal.previewInstance ||= uid('preview');
  if (modal.preview) return;
  if (fileAccessLost(modal)) {
    void modal.preparedPdfWorker?.then(
      worker => worker.destroy(),
      () => {},
    );
    delete modal.preparedPdfWorker;
    modal.preview = { kind: 'unavailable' };
    return;
  }
  const policy = filePreviewPolicy(modal.file);
  modal.preview = { kind: policy.kind ? 'loading' : 'unsupported' };
  if (!policy.kind) return;
  const state = { owner: S.ui.currentUser?.id, generation: getSessionGeneration(), controller: new AbortController(), url: null };
  previews.set(modal, state);
  if (policy.kind === 'html' && getSessionToken() === 'cookie') {
    modal.preview = {
      kind: 'html',
      url: `/api/html-previews/${encodeURIComponent(modal.file.id)}?workspace=${encodeURIComponent(getActiveWorkspace())}&account=${encodeURIComponent(state.owner)}`,
    };
    return;
  }
  if (['video', 'audio'].includes(policy.kind)) {
    const url = mediaContentUrl(modal.file.id, state.owner);
    if (url) {
      modal.preview = { kind: policy.kind, url };
      return;
    }
    if (modal.file.bytes > policy.maxBytes) {
      modal.preview = { kind: 'unsupported' };
      return;
    }
  }
  const signal = state.controller.signal;
  // Start the renderer while the authorized content request is in flight. Each
  // preview owns its first-page worker, including when either operation fails.
  const workerReady = policy.kind === 'pdf' ? modal.preparedPdfWorker || preparePdfWorker(signal) : null;
  delete modal.preparedPdfWorker;
  async function load() {
    try {
      const [{ blob }, worker] = await Promise.all([downloadWorkspaceFile(modal.file.id, false, { signal, maxBytes: policy.maxBytes }), workerReady]);
      if (!previews.has(modal) || !S.ui.modals.includes(modal) || !previewScopeCurrent(state)) return;
      if (policy.kind === 'pdf') {
        state.pdf = blob;
        await showPdfPage(modal, state, modal.initialPage || 1, refresh, worker);
        return;
      } else if (['text', 'html'].includes(policy.kind)) modal.preview = { kind: 'text', text: await blob.text() };
      else {
        state.url = URL.createObjectURL(blob);
        const size = measureImage && policy.kind === 'image' ? await imagePreviewSize(state.url) : null;
        if (state.controller.signal.aborted) return;
        modal.preview = { kind: ['video', 'audio'].includes(policy.kind) ? policy.kind : 'image', url: state.url, size };
      }
    } catch (error) {
      if (state.controller.signal.aborted) return;
      modal.preview = [403, 404].includes(error.status)
        ? { kind: 'unavailable' }
        : { kind: 'error', message: policy.kind === 'pdf' ? 'PDF preview is unavailable. Download the file instead.' : error.message };
    } finally {
      // A denied or cancelled download can settle before the worker starts.
      if (workerReady && !state.pdfSession)
        void workerReady.then(
          worker => worker.destroy(),
          () => {},
        );
    }
    if (previews.has(modal) && S.ui.modals.includes(modal)) refresh();
  }
  void load();
}

// Preserve a live player through unrelated sync/queue renders, but never across
// closed previews or an account/workspace generation change.
export function preserveFilePlayers() {
  const players = [...document.querySelectorAll('video[data-file-player],audio[data-file-player]')];
  return () => {
    for (const player of players) {
      const replacement = [...document.querySelectorAll('[data-file-player]')].find(
        el =>
          el.dataset.filePreviewKey === player.dataset.filePreviewKey &&
          el.dataset.filePlayer === player.dataset.filePlayer &&
          el.getAttribute('src') === player.getAttribute('src'),
      );
      if (replacement) replacement.replaceWith(player);
    }
    document.querySelectorAll('[data-file-player]').forEach(player => {
      const unavailable = () => {
        player.dataset.seekUnavailable = 'true';
        const hint = player.parentElement?.querySelector('[data-media-start-status]');
        if (hint)
          hint.textContent = isRussian()
            ? 'Не удалось перейти к сохранённой позиции. Используйте управление проигрывателем.'
            : 'The saved start position is unavailable. Use the player controls.';
      };
      if (player.dataset.seekUnavailable) unavailable();
      if (player.dataset.bound) return;
      player.dataset.bound = 'true';
      if (player.hasAttribute('data-media-start')) {
        const seek = () => {
          const position = clampedMediaStart(Number(player.dataset.mediaStart), player.duration);
          if (position == null) return unavailable();
          try {
            player.currentTime = position;
          } catch {
            unavailable();
          }
        };
        player.addEventListener('loadedmetadata', seek, { once: true });
        if (player.readyState >= 1) seek();
      }
      player.addEventListener('error', () => {
        const fallback = player.parentElement?.querySelector('[data-media-fallback]');
        if (fallback) fallback.hidden = false;
      });
    });
  };
}

// A temporarily fitting page cannot scroll. Keep its last readable point
// so rotation back to a narrow viewport does not reset to the left edge.
function trackPdfCenter(region, state) {
  if (!region || state.pdfRegion === region) return;
  state.stopTrackingPdf?.();
  state.pdfRegion = region;
  let width = region.clientWidth,
    height = region.clientHeight;
  const point = (state.pdfPoint ??= { x: 0.5, y: 0.5 });
  // A resize can temporarily clamp a pan near the edge. Only user changes
  // on the corresponding axis should replace the requested centre.
  let appliedX, appliedY;
  function remember() {
    if (width !== region.clientWidth || height !== region.clientHeight) return;
    if (region.scrollWidth > width && region.scrollLeft !== appliedX) point.x = (region.scrollLeft + width / 2) / region.scrollWidth;
    if (region.scrollHeight > height && region.scrollTop !== appliedY) point.y = (region.scrollTop + height / 2) / region.scrollHeight;
    appliedX = region.scrollLeft;
    appliedY = region.scrollTop;
  }
  const observer = new ResizeObserver(() => {
    if (!region.isConnected || !region.clientWidth || !region.clientHeight) return;
    if (width === region.clientWidth && height === region.clientHeight) return;
    width = region.clientWidth;
    height = region.clientHeight;
    if (region.scrollWidth > width) region.scrollLeft = point.x * region.scrollWidth - width / 2;
    if (region.scrollHeight > height) region.scrollTop = point.y * region.scrollHeight - height / 2;
    appliedX = region.scrollLeft;
    appliedY = region.scrollTop;
  });
  region.addEventListener('scroll', remember, { passive: true });
  observer.observe(region);
  state.stopTrackingPdf = () => {
    observer.disconnect();
    region.removeEventListener('scroll', remember);
  };
}

export function mountPdfPreviews() {
  for (const [modal, state] of previews) {
    if (!state.canvas || modal.preview?.kind !== 'pdf') continue;
    const slot = document.querySelector(`[data-pdf-canvas="${CSS.escape(modal.previewInstance)}"]`);
    if (slot && slot.firstChild !== state.canvas) {
      slot.replaceChildren(state.canvas);
      if (!state.canvasMounted) {
        performance.mark('smena:pdf:canvas-mounted');
        const region = slot.closest('.file-preview-content');
        if (region && state.pageCenter != null) {
          region.scrollLeft = state.pageCenter * region.scrollWidth - region.clientWidth / 2;
          state.pageCenter = null;
        }
      }
      trackPdfCenter(slot.closest('.file-preview-content'), state);
      state.canvasMounted = true;
    }
  }
}

async function showPdfPage(modal, state, number, refresh, worker) {
  const { renderPdfPage } = await import('./pdf-preview.js');
  state.pdfPageController?.abort();
  const pageController = (state.pdfPageController = new AbortController());
  const signal = AbortSignal.any([state.controller.signal, pageController.signal]);
  const current = () => !signal.aborted && previews.has(modal) && S.ui.modals.includes(modal) && previewScopeCurrent(state);
  await renderPdfPage(state.pdf, number, signal, {
    worker,
    owner: state,
    onPage({ canvas, page, pages }) {
      if (!current()) return false;
      // Read before replacing the old canvas. Each page has a separate scroll key.
      const region = state.canvas?.closest('.file-preview-content');
      if (region?.clientWidth && modal.preview.page !== page) {
        const centers = (state.pageCenters ??= new Map());
        const center = (region.scrollLeft + region.clientWidth / 2) / region.scrollWidth;
        centers.set(modal.preview.page, center);
        state.pageCenter = centers.get(page) ?? center;
      }
      if (state.canvas) state.canvas.width = state.canvas.height = 0;
      state.canvas = canvas;
      state.canvasMounted = false;
      canvas.className = 'file-preview-image';
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', modal.file.name);
      canvas.setAttribute('translate', 'no');
      modal.preview = { kind: 'pdf', page, pages };
      rememberBoardPage(modal.boardPdfKey, page);
      rememberWork({ kind: 'pdf', id: modal.file.id, version: fileVersion(modal.file), page });
      refresh();
      return true;
    },
    onText(text) {
      if (!current()) return;
      modal.preview.text = text;
      const slot = document.querySelector(`[data-pdf-canvas="${CSS.escape(modal.previewInstance)}"]`);
      const paragraph = slot?.closest('.modal')?.querySelector('[data-pdf-page-text]');
      if (paragraph) paragraph.textContent = text;
    },
  });
}

export async function searchPdf(modal, query, notify) {
  const state = previews.get(modal);
  if (!state?.pdf || !previewScopeCurrent(state)) return;
  state.searchController?.abort();
  const controller = (state.searchController = new AbortController());
  const signal = AbortSignal.any([controller.signal, state.controller.signal]);
  const result = (modal.pdfFind = { query, checked: 0, total: 0, index: -1, hits: [], hasText: false });
  notify();
  if (!query) return;
  try {
    const { findPdfPages } = await import('./pdf-preview.js');
    await findPdfPages(state.pdf, query, signal, (page, text, count) => {
      if (signal.aborted || !previewScopeCurrent(state)) return;
      result.checked = page;
      result.hasText ||= text;
      if (count) {
        result.hits.push(page);
        result.total += count;
      }
      if (page % 5 === 0 || count) notify();
    });
  } catch {
    result.error = true;
  }
  if (!signal.aborted && previewScopeCurrent(state)) notify();
}
export async function changePdfPreviewPage(modal, number, refresh) {
  const state = previews.get(modal);
  if (!state?.pdf || modal.preview?.kind !== 'pdf' || modal.preview.loading) return;
  const previous = modal.preview;
  modal.preview = { ...previous, loading: true, pendingPage: number, pageFailed: false };
  refresh();
  try {
    await showPdfPage(modal, state, number, refresh);
  } catch {
    if (state.controller.signal.aborted || !previews.has(modal) || !S.ui.modals.includes(modal) || !previewScopeCurrent(state)) return;
    if (modal.preview.pendingPage === number) {
      modal.preview = { ...previous, loading: false, pendingPage: null, pageFailed: true };
      refresh();
    }
  }
}
