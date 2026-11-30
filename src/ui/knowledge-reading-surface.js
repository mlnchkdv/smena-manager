import { sameKnowledgeReadingInputs } from '../shared/knowledge-reading-state.js';
import { retainedFileTable, rememberFileRows } from './file-table-surface.js';
import { esc } from '../core/utils.js';
import { keepConnected } from './retained-markup.js';

const metadata = new WeakMap();
let capture = null,
  sequence = 0;

export function replaceReadingMarkup(root, html, retained = []) {
  for (const attribute of ['data-bookmark-archive-frame', 'data-html-preview-frame']) {
    for (const node of root.querySelectorAll(`iframe[${attribute}]`)) {
      const key = node.getAttribute(attribute);
      if (html.includes(`${attribute}="${esc(key)}"`)) retained.push({ node, selector: `iframe[${attribute}="${CSS.escape(key)}"]` });
    }
  }
  const hasFileList = html.includes('<tbody data-file-list=');
  if (hasFileList) {
    const table = retainedFileTable(root, html);
    if (table) retained.push(table);
  }
  // Catalog results can arrive while the user is about to activate this menu.
  // Keep the trigger connected and refresh the menu's contents as usual.
  for (const node of root.querySelectorAll('summary[data-file-actions-trigger]')) {
    const key = node.dataset.fileActionsTrigger;
    if (html.includes(`data-file-actions-trigger="${esc(key)}"`)) {
      retained.push({ node, selector: `summary[data-file-actions-trigger="${CSS.escape(key)}"]` });
    }
  }
  if (retained.length) {
    const template = document.createElement('template');
    template.innerHTML = html;
    if (keepConnected(root, template.content, retained)) return;
  }
  root.innerHTML = html;
  if (hasFileList) rememberFileRows(root);
}

// Only reuse nodes from the immediately preceding visible surface. Closing the
// reader drops its DOM; no detached documents or cross-account body cache live here.
export function captureKnowledgeReadingSurface() {
  const current = {
    previous: [...document.querySelectorAll('[data-knowledge-reader]')].map(node => ({ node, inputs: metadata.get(node) })),
    claimed: new Set(),
    fresh: new Map(),
  };
  capture = current;
  return {
    replace(root, html) {
      const retained = current.previous
        .filter(item => current.claimed.has(item) && root.contains(item.node))
        .map(item => ({
          ...item,
          selector: `[data-knowledge-reader="${item.node.dataset.knowledgeReader}"]`,
        }));
      replaceReadingMarkup(root, html, retained);
    },
    finish() {
      for (const node of document.querySelectorAll('[data-knowledge-reader]')) {
        const key = node.dataset.knowledgeReader;
        const retained = current.previous.find(item => item.node.dataset.knowledgeReader === key && current.claimed.has(item));
        if (retained && retained.node !== node) node.replaceWith(retained.node);
        else if (current.fresh.has(key)) metadata.set(node, current.fresh.get(key));
      }
      if (capture === current) capture = null;
    },
  };
}

export function knowledgeReadingSurface(inputs, markup) {
  const previous = capture?.previous.find(item => !capture.claimed.has(item) && sameKnowledgeReadingInputs(item.inputs, inputs));
  if (previous) {
    capture.claimed.add(previous);
    // The outline is built from returned markup before the retained DOM is
    // placed. Keep its small, plain heading descriptors available to that step.
    const outline = [...previous.node.querySelectorAll('[data-knowledge-heading]')]
      .map(
        heading =>
          `<${heading.tagName.toLowerCase()} data-knowledge-heading="${esc(heading.dataset.knowledgeHeading)}">${esc(heading.textContent)}</${heading.tagName.toLowerCase()}>`,
      )
      .join('');
    return `<div data-knowledge-reader="${previous.node.dataset.knowledgeReader}"><template>${outline}</template></div>`;
  }
  const key = 'kr' + ++sequence;
  capture?.fresh.set(key, inputs);
  return `<div class="knowledge-large-document" data-knowledge-reader="${key}" translate="no">${markup()}</div>`;
}
