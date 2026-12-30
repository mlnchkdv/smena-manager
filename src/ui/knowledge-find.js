import { D, S } from '../core/store.js';
import { A } from '../actions/actions.js';
import { render } from '../shell/render.js';
import { esc } from '../core/utils.js';
import { ic } from '../core/icons.js';
import { kc } from './knowledge-types.js';
import { parseKnowledgeQuery } from '../shared/knowledge-query.js';

let states = new WeakMap(),
  scan,
  frame,
  revealFrame,
  matchObserver,
  revealGeneration = 0,
  lastTarget = '';
// Positions live only for the current search and session, never in the note.
const positions = new Map();
// Focusing a sticky control can scroll its container before click/keydown.
const matchPositions = new WeakMap();
let lastScope = '';
let phraseMode = false;
function rememberMatch(find) {
  if (!find.positionKey) return;
  if (positions.size >= 60) positions.delete(positions.keys().next().value);
  positions.set(find.positionKey, find.index);
}
const root = () => document.querySelector('.knowledge-drawer .knowledge-quick-content');
const surface = node => node?.querySelector('[data-knowledge-reader]') || node;
const current = find => find && find.owner === S.ui.currentUser?.id && find.workspace === (D().ws.id || D().ws.url);
function cancelScan() {
  cancelAnimationFrame(frame);
  cancelReveal();
  scan = null;
}
function cancelReveal() {
  matchObserver?.disconnect();
  matchObserver = null;
  cancelAnimationFrame(revealFrame);
  revealGeneration++;
}
function unmark(node) {
  if (!node) return;
  const parents = new Set();
  for (const mark of node.querySelectorAll('mark[data-knowledge-match]')) {
    parents.add(mark.parentNode);
    mark.replaceWith(document.createTextNode(mark.textContent));
  }
  for (const parent of parents) parent.normalize();
}
function updateBar(find, pending = false) {
  const bar = document.querySelector('.knowledge-find');
  if (!bar) return;
  const first = bar.querySelector('[data-a="firstKnowledgeMatch"]');
  if (first) first.hidden = pending || !find.index;
  const label = bar.querySelector('[data-knowledge-find-count]');
  if (label)
    label.textContent = pending
      ? kc('Searching…', 'Поиск…')
      : find.count
        ? `${kc('In note', 'В тексте')} ${find.index + 1} ${kc('of', 'из')} ${find.count}${find.count === 300 ? '+' : ''}`
        : find.phrase
          ? kc('No exact phrase in this note', 'В этой заметке нет точной фразы')
          : kc('Match in note details', 'Совпадение в сведениях');
  if (label && !pending && find.count) {
    label.title = label.textContent;
    label.setAttribute('aria-label', label.title);
    label.textContent = `${find.index + 1} / ${find.count}${find.count === 300 ? '+' : ''}`;
  } else {
    label?.removeAttribute('aria-label');
    label?.removeAttribute('title');
  }
  const phrase = bar.querySelector('[data-a="toggleKnowledgePhrase"]');
  if (phrase) phrase.textContent = !pending && find.phrase && !find.count ? kc('Match words', 'По словам') : kc('Phrase', 'Фраза');
  for (const button of bar.querySelectorAll('[data-a="stepKnowledgeMatch"]')) button.disabled = pending || !find.count;
}
function reveal(find) {
  const node = root();
  node?.querySelector('[data-knowledge-match][aria-current]')?.removeAttribute('aria-current');
  const target = node?.querySelector(`[data-knowledge-match="${find.index}"]`);
  if (!target) return;
  target.setAttribute('aria-current', 'true');
  const key = JSON.stringify([find.owner, find.workspace, find.noteId, find.query, find.index]);
  if (key === lastTarget) return;
  lastTarget = key;
  cancelReveal();
  const body = target.closest('.knowledge-drawer-body');
  if (!body) return;
  target.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
  const generation = revealGeneration;
  let remaining = 8,
    stable = 0;
  // content-visibility can replace estimated heights over several frames. A
  // bounded correction keeps distant matches visible without laying out every
  // skipped block. User input cancels it.
  const settle = () => {
    if (generation !== revealGeneration || S.ui.knowledgeFind !== find || !current(find) || !target.isConnected || !body.isConnected) return;
    const box = body.getBoundingClientRect(),
      match = target.getBoundingClientRect();
    const toolbar = body.querySelector('.knowledge-find')?.getBoundingClientRect();
    const visible = match.top >= Math.max(box.top, toolbar?.bottom || 0) + 8 && match.bottom <= box.bottom - 8;
    if (visible) {
      stable++;
      const anchor = readingAnchor(node);
      if (anchor) matchPositions.set(target, anchor);
    } else {
      stable = 0;
      body.scrollTop += match.top - box.top - body.clientHeight / 2 + match.height / 2;
    }
    if (--remaining > 0 && stable < 2) revealFrame = requestAnimationFrame(settle);
  };
  // Width reflow and late-loading images can move the match without
  // changing its index. Stop tracking on explicit user navigation.
  matchObserver = new ResizeObserver(() => {
    if (generation !== revealGeneration || !target.isConnected) return;
    cancelAnimationFrame(revealFrame);
    remaining = 8;
    stable = 0;
    revealFrame = requestAnimationFrame(settle);
  });
  matchObserver.observe(body);
  matchObserver.observe(node);
  settle();
}

function interruptReveal(event) {
  cancelReveal();
  if (event.type === 'keydown' && !['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key)) return;
  if (event.type !== 'wheel' && event.target.closest?.('.knowledge-find')) return;
  const hit = root()?.querySelector('mark[aria-current]');
  if (hit) matchPositions.delete(hit);
}
for (const event of ['pointerdown', 'touchstart', 'wheel', 'keydown']) document.addEventListener(event, interruptReveal, { capture: true, passive: true });

// Shell markup contains only the toolbar. Mark live, sanitized text nodes after
// insertion instead of serializing/reparsing a multi-megabyte reader.
export function knowledgeFind(markup, noteId, version) {
  const find = S.ui.knowledgeFind;
  if (!current(find) || !parseKnowledgeQuery(find.query).terms.length) return { markup, bar: '' };
  const scope = JSON.stringify([find.owner, find.workspace, find.query, S.ui.knowledgeSearchEpoch]);
  if (lastScope !== scope) {
    positions.clear();
    phraseMode = false;
    lastScope = scope;
  }
  find.phrase ??= phraseMode;
  const words = parseKnowledgeQuery(find.query).terms.filter(Boolean);
  const showPhrase = words.length > 1 && words.length <= 16 && find.query.trim().toLowerCase().replace(/\s+/gu, ' ') === words.join(' ').toLowerCase();
  if (!showPhrase) find.phrase = false;
  const positionKey = JSON.stringify([scope, noteId, version, !!find.phrase]);
  const phraseToggle = showPhrase
    ? `<button class="btn btn-sm btn-ghost" data-a="toggleKnowledgePhrase" translate="no" aria-pressed="${!!find.phrase}" title="${kc('Match entire phrase', 'Искать фразу целиком')}">${kc('Phrase', 'Фраза')}</button>`
    : '';
  if (find.positionKey !== positionKey) Object.assign(find, { noteId, positionKey, index: positions.get(positionKey) || 0, count: 0 });
  const bar = `<div class="knowledge-find" role="group" aria-label="${kc('Search matches', 'Совпадения поиска')}">${phraseToggle}<span class="trunc" title="${esc(find.query)}" translate="no">${esc(find.query)}</span><span class="num" role="status" aria-atomic="true" translate="no" data-knowledge-find-count></span><button class="ibtn ibtn-sm" data-a="firstKnowledgeMatch" aria-label="${kc('First match', 'К первому совпадению')}" title="${kc('First match', 'К первому совпадению')}" hidden>${ic('arrow-up-to-line', 15)}</button><button class="ibtn ibtn-sm" data-a="stepKnowledgeMatch" data-direction="-1" aria-label="${kc('Previous match', 'Предыдущее совпадение')}" ${find.count ? '' : 'disabled'}>${ic('chevron-up', 15)}</button><button class="ibtn ibtn-sm" data-a="stepKnowledgeMatch" data-direction="1" aria-label="${kc('Next match', 'Следующее совпадение')}" ${find.count ? '' : 'disabled'}>${ic('chevron-down', 15)}</button><button class="ibtn ibtn-sm" data-a="clearKnowledgeFind" aria-label="${kc('Clear highlights', 'Убрать подсветку')}">${ic('x', 15)}</button></div>`;
  return { markup, bar };
}
A.toggleKnowledgePhrase = () => {
  const find = S.ui.knowledgeFind;
  if (!current(find)) return;
  cancelScan();
  find.phrase = !find.phrase;
  phraseMode = find.phrase;
  lastTarget = '';
  render();
  document.querySelector('.knowledge-find [data-a="toggleKnowledgePhrase"]')?.focus({ preventScroll: true });
};
A.firstKnowledgeMatch = () => {
  const find = S.ui.knowledgeFind;
  if (!current(find) || !find.count || scan) return;
  find.index = 0;
  rememberMatch(find);
  updateBar(find);
  reveal(find);
  document.querySelector('.knowledge-find [data-direction="1"]')?.focus({ preventScroll: true });
};
A.stepKnowledgeMatch = el => {
  const find = S.ui.knowledgeFind;
  if (!current(find) || !find.count || scan) return;
  find.index = (find.index + Number(el.dataset.direction) + find.count) % find.count;
  rememberMatch(find);
  updateBar(find);
  reveal(find);
};
function readingAnchor(node) {
  const body = node?.closest('.knowledge-drawer-body');
  if (!body) return;
  const rect = body.getBoundingClientRect();
  const top = body.querySelector('.knowledge-find')?.getBoundingClientRect().bottom ?? rect.top;
  const hit = node.querySelector('mark[aria-current]');
  const y = hit?.getBoundingClientRect().top;
  const visible = y >= top && y < rect.bottom ? hit : document.elementFromPoint(rect.left + rect.width / 2, (top + rect.bottom) / 2);
  const blocks = 'p,li,h1,h2,h3,h4,h5,h6,pre,blockquote,tr';
  const block = visible?.closest(blocks);
  if (!block || !node.contains(block)) return;
  return { block, top: block.getBoundingClientRect().top };
}
A.clearKnowledgeFind = () => {
  cancelScan();
  const node = root();
  const hit = node?.querySelector('mark[aria-current]');
  const anchor = matchPositions.get(hit) || readingAnchor(node);
  states.delete(surface(node));
  unmark(node);
  positions.clear();
  phraseMode = false;
  S.ui.knowledgeFind = null;
  lastTarget = '';
  // Keep the document and its measured content-visibility sections mounted.
  // Rebuilding the drawer would reset the off-screen heights to estimates.
  const body = node?.closest('.knowledge-drawer-body');
  if (!body) return;
  body.querySelector(':scope > .knowledge-find')?.remove();
  body.tabIndex = -1;
  body.focus({ preventScroll: true });
  if (!anchor) return;
  const block = anchor.block;
  const generation = revealGeneration;
  let frames = 6;
  function align() {
    if (!block?.isConnected || revealGeneration !== generation) return;
    const delta = block.getBoundingClientRect().top - anchor.top;
    if (Math.abs(delta) > 1) body.scrollTop += delta;
    if (--frames) revealFrame = requestAnimationFrame(align);
  }
  align();
};
export function refreshKnowledgeFind() {
  const find = S.ui.knowledgeFind,
    node = root();
  if (!node) {
    cancelScan();
    lastTarget = '';
    return;
  }
  if (!current(find)) {
    cancelScan();
    unmark(node);
    states.delete(surface(node));
    lastTarget = '';
    return;
  }
  if (node.querySelector('[data-knowledge-preparing]')) {
    updateBar(find, true);
    return;
  }
  const target = surface(node),
    key = JSON.stringify([find.owner, find.workspace, find.noteId, find.query, !!find.phrase]);
  const cached = states.get(target);
  if (cached?.key === key) {
    Object.assign(find, { count: cached.count, index: Math.min(find.index || 0, Math.max(0, cached.count - 1)) });
    updateBar(find);
    reveal(find);
    return;
  }
  if (scan?.target === target && scan.key === key && scan.find === find) {
    updateBar(find, true);
    return;
  }
  cancelScan();
  unmark(node);
  states.delete(target);
  lastTarget = '';
  const terms = parseKnowledgeQuery(find.query).terms.filter(Boolean).slice(0, 16);
  if (!terms.length) return;
  const pattern = new RegExp(
    (find.phrase ? terms : terms.sort((a, b) => b.length - a.length)).map(term => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join(find.phrase ? '\\s+' : '|'),
    'giu',
  );
  const walker = document.createTreeWalker(target, NodeFilter.SHOW_TEXT);
  const work = { target, key, find, walker, next: walker.nextNode(), count: 0 };
  scan = work;
  find.count = 0;
  updateBar(find, true);
  const advance = () => {
    if (scan !== work) return;
    if (!target.isConnected || S.ui.knowledgeFind !== find || !current(find)) return cancelScan();
    const until = performance.now() + 8;
    let visited = 0;
    while (work.next && work.count < 300 && visited++ < 200 && performance.now() < until) {
      const textNode = work.next;
      work.next = walker.nextNode(); // Advance before replacing the current node.
      if (textNode.parentElement?.closest('button,mark,[aria-hidden="true"],template')) continue;
      pattern.lastIndex = 0;
      const text = textNode.textContent,
        fragment = document.createDocumentFragment();
      let offset = 0;
      for (const match of text.matchAll(pattern)) {
        if (work.count >= 300) break;
        fragment.append(text.slice(offset, match.index));
        const mark = document.createElement('mark');
        mark.dataset.knowledgeMatch = String(work.count++);
        mark.tabIndex = -1;
        mark.textContent = match[0];
        fragment.append(mark);
        offset = match.index + match[0].length;
      }
      if (offset) {
        fragment.append(text.slice(offset));
        textNode.replaceWith(fragment);
      }
    }
    if (work.next && work.count < 300) frame = requestAnimationFrame(advance);
    else {
      find.count = work.count;
      find.index = Math.min(find.index || 0, Math.max(0, work.count - 1));
      states.set(target, { key, count: work.count });
      scan = null;
      updateBar(find);
      reveal(find);
    }
  };
  frame = requestAnimationFrame(advance);
}
for (const event of ['smena:upload-scope-change', 'smena:session-account-changed'])
  window.addEventListener(event, () => {
    cancelScan();
    positions.clear();
    states = new WeakMap();
    lastTarget = '';
  });
