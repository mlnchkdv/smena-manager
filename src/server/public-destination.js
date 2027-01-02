import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import { publicLinksRegistry } from './public-links-registry.js';
import { workspaceScope } from './workspace-context.js';
const consent = new AsyncLocalStorage();
export function destinationConsent(req, res, next) {
  if (req.method === 'GET' || req.method === 'HEAD') return next();
  return consent.run(new Set((req.get('x-smena-destination') || '').split(',')), next);
}
export function destinations(before, after) {
  const changes = new Map();
  function add(kind, project, folderId) {
    if (!folderId) return;
    const key = JSON.stringify([kind, project, folderId]);
    const item = changes.get(key) || { kind, projectId: project, targetId: folderId, count: 0 };
    item.count++;
    changes.set(key, item);
  }
  for (const field of ['files', 'knowledgeNotes']) {
    const previous = new Map((before[field] || []).map(r => [r.id, r]));
    for (const r of after[field] || []) {
      if (r.archived || !r.folderId) continue;
      const old = previous.get(r.id);
      if (!old || old.archived || old.folderId !== r.folderId || old.project !== r.project)
        add(field === 'files' ? 'file-folder' : 'note-folder', field === 'files' ? r.project : null, r.folderId);
    }
  }
  function moved(a = [], b = [], project = null) {
    const old = new Map(a.map(r => [r.id, r]));
    for (const r of b)
      if (!r.archived && r.parentId && old.has(r.id) && (old.get(r.id).archived || old.get(r.id).parentId !== r.parentId))
        add(project ? 'file-folder' : 'note-folder', project, r.parentId);
  }
  moved(before.knowledgeFolders, after.knowledgeFolders);
  const projects = new Map((before.projects || []).map(p => [p.id, p]));
  for (const p of after.projects || []) if (!p.archived) moved(projects.get(p.id)?.fileFolders, p.fileFolders, p.id);
  return [...changes.values()];
}
export function folderExposure(data, target, records, now = Date.now()) {
  const { kind, projectId, targetId } = target;
  const folders = kind === 'file-folder' ? data.projects?.find(p => p.id === projectId)?.fileFolders : data.knowledgeFolders;
  const tree = new Map((folders || []).filter(f => !f.archived).map(f => [f.id, f]));
  const ancestors = new Set();
  for (let id = targetId; tree.has(id) && !ancestors.has(id); id = tree.get(id).parentId) ancestors.add(id);
  const ids = records
    .filter(
      r =>
        r.kind === kind &&
        (r.projectId || null) === (projectId || null) &&
        ancestors.has(r.targetId) &&
        !r.revokedAt &&
        (!r.expiresAt || Date.parse(r.expiresAt) > now),
    )
    .map(r => r.id)
    .sort();
  if (!ids.length) return null;
  return createHash('sha256')
    .update(JSON.stringify([workspaceScope(), kind, projectId || null, targetId, ids]))
    .digest('hex');
}
export async function protectDestination(before, after, write) {
  const allowed = consent.getStore();
  if (!allowed || process.env.SMENA_PUBLIC_LINKS_ENABLED === 'false') return write();
  const moves = destinations(before, after);
  if (!moves.length) return write();
  return publicLinksRegistry.withFolderLinks(workspaceScope(), records => {
    const pending = moves.map(m => ({ proof: folderExposure(after, m, records), count: m.count })).filter(m => m.proof && !allowed.has(m.proof));
    if (pending.length) throw Object.assign(new Error('Confirm public folder access.'), { code: 'PUBLIC_DESTINATION', statusCode: 428, exposure: pending });
    return write();
  });
}
