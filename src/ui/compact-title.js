import { esc } from '../core/utils.js';
export function compactTitle(name, tail = 12) {
  const letters = Array.from(String(name));
  if (letters.length <= 22) return esc(name);
  return `<span class="split-title"><span>${esc(letters.slice(0, -tail).join(''))}</span><span>${esc(letters.slice(-tail).join(''))}</span></span>`;
}
