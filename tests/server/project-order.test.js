import test from 'node:test';
import assert from 'node:assert/strict';
import { orderedProjects } from '../../src/shared/project-access.js';
import { searchWorkspace } from '../../src/shared/workspace-search.js';
test('project order cannot hide permitted projects or expose private and archived entries', () => {
  const projects = [{ id: 'a' }, { id: 'b' }, { id: 'c', private: true }, { id: 'd', archived: true }].map(p => ({ ...p, name: 'match' }));
  for (const [projOrder, expected] of [
    [[], ['a', 'b']],
    [
      ['b', 'b', 'missing', 'c', 'd'],
      ['b', 'a'],
    ],
  ]) {
    const data = { me: 'member', projects, projOrder };
    assert.deepEqual(
      orderedProjects(data, 'member', 'editor').map(p => p.id),
      expected,
    );
    assert.deepEqual(
      searchWorkspace(data, 'match').projects.map(p => p.id),
      expected,
    );
  }
});
