import { canReadProject } from './project-access.js';

// Derive these entries from visible metadata. Do not copy private names into the shared activity log.
export function projectMaterialActivity(data, project, role) {
  if (!project?.id || !canReadProject(project, data.me, role)) return [];
  const entries = [];
  function add(items, kind) {
    for (const item of items || []) {
      if (item.project !== project.id || !item.id || !item.name || !item.by || item.archived || item.legacyProject) continue;
      const at = typeof item.at === 'number' ? item.at : Date.parse(item.at);
      if (!Number.isFinite(at) || at <= 0) continue;
      entries.push({ at, by: item.by, kind, id: item.id, name: item.name });
    }
  }
  add(data.files, 'file');
  add(data.whiteboards, 'whiteboard');
  return entries;
}
