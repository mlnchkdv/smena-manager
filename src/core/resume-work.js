import { readLayoutPreference, writeLayoutPreference } from './view-layout-preferences.js';
import { whiteboardCatalogInfo } from './whiteboard-catalog-transport.js';
import { S, D } from './store.js';
const key = 'resume-work-v1';
export const hidden = () => readLayoutPreference('hide-resume-work', false);
export const entries = () => {
  const rows = readLayoutPreference(key, []);
  return Array.isArray(rows) ? rows.filter(row => row && typeof row.id === 'string' && ['pdf', 'frame', 'comparison'].includes(row.kind)).slice(0, 3) : [];
};
export const fileVersion = f => JSON.stringify([f.versionId || f.storageName, f.bytes, f.checksum || f.sha256 || f.version]);
export const boardVersion = b => whiteboardCatalogInfo(b.id)?.hash || b.updatedAt || 'local';
export function rememberWork(entry) {
  if (!S.ui.currentUser?.id || !D()?.ws || hidden()) return;
  writeLayoutPreference(key, [entry, ...entries().filter(r => r.kind !== entry.kind || r.id !== entry.id)].slice(0, 3));
}
export function clearWork() {
  writeLayoutPreference(key, []);
}
export function takeResume(kind, id) {
  const entry = S.ui.resumeWork;
  if (entry?.kind !== kind || entry.id !== id || entry.workspace !== D().ws.id || entry.owner !== S.ui.currentUser?.id) return null;
  delete S.ui.resumeWork;
  return entry;
}
