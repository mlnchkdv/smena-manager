import test from 'node:test';
import assert from 'node:assert/strict';
import { duplicateWhiteboardSelection, linkedWhiteboardStep } from '../../src/shared/whiteboard-quick.js';

const ids = () => {
  let index = 0;
  return prefix => prefix + ++index;
};
const card = {
  id: 'a',
  type: 'shape',
  shape: 'diamond',
  x: 0,
  y: 0,
  width: 240,
  height: 160,
  color: 'amber',
  text: 'private details',
  title: 'Review',
  locked: true,
};
const start = () => ({ version: 10, nodes: [{ ...card }], edges: [] });

test('one connected step preserves appearance without copying content or locking the new card', () => {
  const b = start();
  for (const [direction, x, y] of [
    ['up', 0, -240],
    ['down', 0, 240],
    ['left', -320, 0],
    ['right', 320, 0],
  ]) {
    const { board, node } = linkedWhiteboardStep(b, 'a', direction, ids(), 'Далее');
    assert.deepEqual([node.x, node.y, node.shape, node.color, node.title, node.text, node.locked], [x, y, 'diamond', 'amber', 'Далее', '', undefined]);
    assert.deepEqual(
      board.edges.map(e => [e.from, e.to, e.arrow]),
      [['a', node.id, true]],
    );
    assert.deepEqual(b, start());
  }
});
test('occupied lanes, hidden sources, unknown directions and full boards', () => {
  const b = start();
  b.nodes.push({ ...card, id: 'b', x: 320, hidden: true });
  assert.equal(linkedWhiteboardStep(b, 'a', 'right', ids(), 'Next').node.y, 240);
  assert.equal(linkedWhiteboardStep(b, 'b', 'right', ids(), 'Next'), null);
  assert.equal(linkedWhiteboardStep(b, 'a', 'bad', ids(), 'Next'), null);
  while (b.nodes.length < 200) b.nodes.push({ ...card, id: 'c' + b.nodes.length });
  assert.equal(linkedWhiteboardStep(b, 'a', 'left', ids(), 'Next'), null);
  assert.equal(duplicateWhiteboardSelection(b, ['a'], ids()), null);
  assert.equal(b.edges.length, 0);
});
test('duplicate remaps only internal edges and groups and leaves source locks intact', () => {
  const b = start();
  delete b.nodes[0].locked;
  b.nodes.push({ ...card, id: 'b', y: 240, locked: undefined }, { ...card, id: 'c', y: 480 });
  delete b.nodes[1].locked;
  b.groups = [{ id: 'g', members: ['a', 'b'], locked: true }];
  const edge = { id: 'e', from: 'a', to: 'b', label: 'OK', color: 'blue', arrow: true };
  b.edges = [edge, { ...edge, id: 'outside', to: 'c' }];
  const { board, ids: copies } = duplicateWhiteboardSelection(b, ['a'], ids());
  assert.equal(board.edges.length, 3);
  assert.deepEqual([board.edges[2].from, board.edges[2].to], copies);
  assert.deepEqual(board.groups[1].members, copies);
  assert.equal(board.groups[1].locked, undefined);
  assert.equal(b.groups[0].locked, true);
  assert.equal(b.nodes.length, 3);
});
