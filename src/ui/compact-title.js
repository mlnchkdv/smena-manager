import { esc } from '../core/utils.js';
export function compactTitle(name, tail = 12) {
  const letters = Array.from(String(name));
  if (letters.length <= 22) return esc(name);
  return `<span class="split-title"><span>${esc(letters.slice(0, -tail).join(''))}</span><span>${esc(letters.slice(-tail).join(''))}</span></span>`;
}

export function compactFileTitle(name, hasBadge = false) {
  const match = String(name).match(/^(.+?)([ _-]?(?:\d{4}[-_.]\d{2}[-_.]\d{2}|v\d{1,5}))?(\.[a-z0-9]{1,8})$/i);
  if (!match) return esc(name);
  const [, stem, version, extension] = match;
  const separator = version?.match(/^[ _-]/)?.[0] || '';
  const label = version
    ? `<span class="file-version has-version">${separator ? `<span class="sr">${esc(separator)}</span>` : ''}${esc(version.slice(separator.length))}</span>`
    : '';
  const ext = `<span class="${hasBadge ? 'sr' : 'file-extension'}">${esc(extension)}</span>`;
  return `<span class="file-stem">${compactTitle(stem, 7)}</span><span class="file-version">${label}${ext}</span>`;
}

export function compactReaderTitle(name) {
  const suffix = String(name).match(/(?:[ _-]v?\d{1,4})?\.[a-z0-9]{1,8}$/i)?.[0];
  return compactTitle(name, Math.max(8, suffix?.length || 0));
}
