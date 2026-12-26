import { esc } from '../core/utils.js';
export function compactTitle(name, tail = 12) {
  const letters = Array.from(String(name));
  if (letters.length <= 22) return esc(name);
  return `<span class="split-title"><span>${esc(letters.slice(0, -tail).join(''))}</span><span>${esc(letters.slice(-tail).join(''))}</span></span>`;
}

export function compactFileTitle(name) {
  const suffix = String(name).match(/(?:[ _-]v?\d{1,4})?\.[a-z0-9]{1,8}$/i)?.[0];
  return compactTitle(name, Math.max(8, suffix?.length || 0));
}
