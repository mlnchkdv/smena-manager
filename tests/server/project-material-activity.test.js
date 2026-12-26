import test from 'node:test';
import assert from 'node:assert/strict';
import { projectMaterialActivity } from '../../src/shared/project-material-activity.js';

test('project activity differentiates files and whiteboards and excludes inaccessible names', () => {
  const project = { id: 'p', access: 'private', members: ['member'] };
  const shared = { id: 'a', project: 'p', by: 'author', at: 1234, name: 'File' };
  const data = {
    me: 'member',
    files: [shared, { ...shared, project: 'other' }, { ...shared, archived: true }],
    whiteboards: [
      { ...shared, id: 'b', name: 'Board', at: new Date(5432).toISOString() },
      { ...shared, legacyProject: 'p' },
    ],
  };
  assert.deepEqual(
    projectMaterialActivity(data, project, 'viewer').map(e => [e.kind, e.name, e.at]),
    [
      ['file', 'File', 1234],
      ['whiteboard', 'Board', 5432],
    ],
  );
  assert.deepEqual(projectMaterialActivity({ ...data, me: 'outsider' }, project, 'viewer'), []);
});
