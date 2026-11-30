import { esc } from '../core/utils.js';
import { keepConnected, syncAttributes } from './retained-markup.js';

const rowSource = new WeakMap();
const selector = '.workspace-file-table > tbody[data-file-list]';
const previewSelector = 'button[data-a="previewFile"]';

// Capture the renderer's markup before translation and focus enhancements edit the live row.
export function rememberFileRows(root) {
  for (const row of root.querySelectorAll(selector + ' > tr')) rowSource.set(row, row.outerHTML);
}

function updatePreviewButton(button, fresh) {
  syncAttributes(button, fresh);
  // Keep elements under the pointer connected even when the file name changes.
  for (const [index, child] of [...fresh.children].entries()) {
    const previous = button.children[index];
    if (previous.outerHTML === child.outerHTML) continue;
    syncAttributes(previous, child);
    if (previous.innerHTML === child.innerHTML) continue;
    // WebKit can cancel a pending click when the text under the pointer is replaced.
    const text = previous.firstChild;
    const nextText = child.firstChild;
    if (previous.childNodes.length === 1 && child.childNodes.length === 1 && text.nodeType === Node.TEXT_NODE && nextText.nodeType === Node.TEXT_NODE) {
      text.nodeValue = nextText.nodeValue;
    } else previous.innerHTML = child.innerHTML;
  }
}

function updateRow(row, fresh) {
  const button = row.querySelector(previewSelector);
  const next = fresh.querySelector(previewSelector);
  if (!button || !next || button.children.length !== next.children.length) return false;
  if ([...button.children].some((child, index) => child.tagName !== next.children[index].tagName)) return false;
  return keepConnected(row, fresh, [{ node: button, selector: previewSelector, update: updatePreviewButton }]);
}

function updateRows(body, fresh) {
  const existing = new Map([...body.rows].map(row => [row.dataset.id, row]));
  const ordered = [...fresh.rows].map(row => {
    const old = existing.get(row.dataset.id);
    const source = row.outerHTML;
    if (old && (rowSource.get(old) === source || updateRow(old, row))) {
      existing.delete(row.dataset.id);
      rowSource.set(old, source);
      return old;
    }
    rowSource.set(row, source);
    return row;
  });
  for (const stale of existing.values()) stale.remove();
  let next = body.firstElementChild;
  for (const row of ordered) {
    if (row !== next) body.insertBefore(row, next);
    next = row.nextElementSibling;
  }
}

export function retainedFileTable(root, html) {
  const node = root.querySelector(selector);
  if (!node || !html.includes(`<tbody data-file-list="${esc(node.dataset.fileList)}">`)) return null;
  return { node, selector, update: updateRows };
}
