import test from 'node:test';
import assert from 'node:assert/strict';
import { compareSnapshotText } from '../../src/shared/snapshot-diff.js';
test('archive comparison preserves duplicate anchors and reports only changed blocks', () => {
  const diff = compareSnapshotText('a\nb\nc\na\nd', 'a\nnew\nb\na\nD');
  assert.deepEqual(
    diff.map(row => row.kind),
    ['added', 'removed', 'changed'],
  );
  assert.equal(diff.at(-1).before, 'd');
  assert.equal(compareSnapshotText('a   b', 'a b').length, 0);
});
