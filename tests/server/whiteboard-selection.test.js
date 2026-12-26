import test from 'node:test';
import assert from 'node:assert/strict';
import {
  copyWhiteboardSelection,
  pasteWhiteboardSelection,
  arrangeWhiteboardSelection,
  whiteboardSelectionInRect,
  whiteboardSelectionOffset,
  whiteboardSelectionNodes,
  expandWhiteboardSelection,
  groupWhiteboardSelection,
  ungroupWhiteboardSelection,
  movableWhiteboardNodes,
  setWhiteboardPositionLock,
  reorderWhiteboardLayers,
  whiteboardLayerUnits,
  moveWhiteboardLayer,
  setWhiteboardLayerHidden,
} from '../../src/shared/whiteboard-selection.js';
import {
  removeWhiteboardNode,
  validWhiteboard,
  whiteboardLockedIds,
  whiteboardPaintOrder,
  whiteboardVisibleBoard,
} from '../../src/shared/project-whiteboard.js';
import { resizeWhiteboardGroup } from '../../src/shared/whiteboard-group-resize.js';
import { jsonCanvasExportLosses } from '../../src/shared/whiteboard-portable.js';
import { compareWhiteboards } from '../../src/shared/whiteboard-comparison.js';
import { whiteboardDiffVisibleIds } from '../../src/shared/whiteboard-edge.js';
const card = (id, x, y, type = 'text') => ({
  id,
  type,
  x,
  y,
  width: type === 'group' ? 600 : 200,
  height: type === 'group' ? 500 : 120,
  color: 'neutral',
  title: id,
  text: '',
});
test('copy and paste regenerate connector identities and retain only internal edges', () => {
  let seq = 0;
  const board = {
    version: 1,
    nodes: [card('a', 0, 0), card('b', 350, 100), card('c', 900, 0)],
    edges: [
      { id: 'e', from: 'a', to: 'b', label: 'Plan', arrow: true, color: 'blue' },
      { id: 'f', from: 'a', to: 'c', label: 'Outside', arrow: false, color: 'neutral' },
    ],
  };
  const part = copyWhiteboardSelection(board, ['a', 'b']);
  assert.equal(part.edges.length, 1);
  const pasted = pasteWhiteboardSelection(board, part, prefix => prefix + seq++);
  assert.equal(pasted.board.nodes.length, 5);
  assert.equal(pasted.board.edges.length, 3);
  assert.equal(pasted.board.edges[2].from, pasted.ids[0]);
  assert.equal(pasted.board.edges[2].to, pasted.ids[1]);
  assert.equal(
    pasteWhiteboardSelection(board, { ...part, nodes: [{ ...part.nodes[0], x: 50000 }] }, prefix => prefix + seq++),
    null,
  );
});
test('alignment and distribution preserve edges and move contents with selected frames', () => {
  const board = { version: 1, nodes: [card('frame', 0, 0, 'group'), card('inside', 30, 30), card('other', 800, 200, 'group')], edges: [] };
  const next = arrangeWhiteboardSelection(board, ['frame', 'other'], 'top');
  assert.equal(next.nodes[2].y, 0);
  assert.equal(next.nodes[1].y, 30);
  const nodes = [card('a', 0, 30), card('b', 500, 80), card('c', 1000, 150)];
  assert.deepEqual(
    arrangeWhiteboardSelection({ version: 1, nodes, edges: [] }, ['a', 'b', 'c'], 'top').nodes.map(n => n.y),
    [30, 30, 30],
  );
  assert.equal(copyWhiteboardSelection(board, ['frame']).nodes.length, 2);
});

test('tidy produces stable grids, rows and columns, preserving groups and avoiding unselected cards', () => {
  const board = { version: 9, nodes: [card('a', 0, 0), card('b', 14, 20), card('c', 45, 47), card('d', 10, 55)], edges: [] };
  const ids = board.nodes.map(n => n.id);
  const grid = arrangeWhiteboardSelection(board, ids, 'grid');
  assert.deepEqual(
    grid.nodes.map(n => [n.x, n.y]),
    [
      [0, 0],
      [264, 0],
      [264, 184],
      [0, 184],
    ],
  );
  assert.deepEqual(arrangeWhiteboardSelection(grid, ids, 'grid'), grid);
  assert.equal(
    arrangeWhiteboardSelection(board, ids, 'row').nodes.every(n => n.y === 0),
    true,
  );
  assert.equal(
    arrangeWhiteboardSelection(board, ids, 'column').nodes.every(n => n.x === 0),
    true,
  );
  groupWhiteboardSelection(board, ['a', 'b'], 'g');
  const grouped = arrangeWhiteboardSelection(board, ids, 'row');
  assert.equal(grouped.nodes[1].y - grouped.nodes[0].y, 20);
  board.nodes.push(card('outside', 290, 0));
  assert.equal(arrangeWhiteboardSelection(board, ids, 'row'), board);
  board.nodes.pop();
  board.nodes[2].locked = true;
  assert.equal(arrangeWhiteboardSelection(board, ids, 'grid'), board);
});
test('selection rectangle picks intersecting cards and only fully contained frames', () => {
  const nodes = [card('frame', 0, 0, 'group'), card('inside', 30, 30), card('near', 240, 80), card('outside', 720, 40)];
  assert.deepEqual(whiteboardSelectionInRect(nodes, { left: 90, top: 20, right: 280, bottom: 130 }), ['inside', 'near']);
  assert.deepEqual(whiteboardSelectionInRect(nodes, { left: 0, top: 0, right: 600, bottom: 500 }), ['frame', 'inside', 'near']);
  assert.deepEqual(whiteboardSelectionInRect(nodes, { left: 600, top: 0, right: 720, bottom: 500 }), []);
  assert.deepEqual(whiteboardSelectionInRect(nodes, { left: 15, top: 50, right: 15, bottom: 100 }), []);
});

test('drag and keyboard offsets clamp a selection together at board boundaries', () => {
  const nodes = [card('a', 49980, -49985), card('b', 48000, -49600)];
  assert.deepEqual(whiteboardSelectionOffset(nodes, 90, -50), { dx: 20, dy: -15 });
  assert.deepEqual(whiteboardSelectionOffset(nodes, -30, 40), { dx: -30, dy: 40 });
  assert.deepEqual(whiteboardSelectionOffset([], 10, 10), { dx: 0, dy: 0 });
});

test('explicit membership persists independently of the cards inside a frame or group bounds', () => {
  const board = { version: 1, nodes: [card('frame', 0, 0, 'group'), card('a', 30, 40), card('b', 700, 200), card('other', 300, 10)], edges: [] };
  const nodes = structuredClone(board.nodes);
  groupWhiteboardSelection(board, ['a', 'frame'], 'ignored');
  assert.equal(board.groups, undefined);
  groupWhiteboardSelection(board, ['a', 'b'], 'pair');
  assert.equal(validWhiteboard(JSON.parse(JSON.stringify(board))), true);
  assert.deepEqual(board.nodes, nodes);
  const ungrouped = { ...board, nodes, groups: [] };
  const diff = compareWhiteboards(ungrouped, board);
  assert.deepEqual(
    diff.rows.map(({ id, kind, change }) => ({ id, kind, change })),
    [{ id: 'pair', kind: 'group', change: 'added' }],
  );
  assert.deepEqual([...whiteboardDiffVisibleIds(ungrouped, board, diff.rows)], ['a', 'b']);
  assert.deepEqual(expandWhiteboardSelection(board, ['b']), ['b', 'a']);
  assert.deepEqual(
    whiteboardSelectionNodes(board, ['a']).map(n => n.id),
    ['a', 'b'],
  );
  assert.deepEqual(
    whiteboardSelectionNodes(board, ['frame']).map(n => n.id),
    ['frame', 'a', 'b', 'other'],
  );

  const aligned = arrangeWhiteboardSelection(board, ['b', 'other'], 'top');
  assert.deepEqual(
    aligned.nodes.map(n => n.y),
    [0, 10, 170, 10],
  );
  assert.equal(arrangeWhiteboardSelection(board, ['a', 'b'], 'left'), board);
  const fragment = copyWhiteboardSelection(board, ['b']);
  assert.deepEqual(fragment.groups, [{ id: 'pair', members: ['a', 'b'] }]);
  assert.deepEqual(jsonCanvasExportLosses(fragment), ['cardGroups']);
  let seq = 0;
  const pasted = pasteWhiteboardSelection(board, fragment, prefix => prefix + seq++);
  assert.deepEqual(pasted.board.groups, [board.groups[0], { id: 'wg2', members: pasted.ids }]);

  groupWhiteboardSelection(board, ['a', 'other'], 'merged');
  assert.deepEqual(board.groups, [{ id: 'merged', members: ['a', 'other', 'b'] }]);
  removeWhiteboardNode(board, 'b');
  assert.deepEqual(board.groups[0].members, ['a', 'other']);
  const remaining = structuredClone(board.nodes);
  ungroupWhiteboardSelection(board, ['other']);
  assert.deepEqual(board.nodes, remaining);
  assert.equal(board.groups, undefined);
  assert.equal(validWhiteboard(board), true);
});

test('board validation rejects ambiguous and missing group members and deleting a member dissolves a pair', () => {
  const board = { version: 8, nodes: [card('frame', 0, 0, 'group'), ...['a', 'b', 'c', 'd'].map(id => card(id, 0, 0))], edges: [] };
  const group = { id: 'pair', members: ['a', 'b'] };
  for (const groups of [
    [{ ...group, members: ['a'] }],
    [{ ...group, members: ['a', 'a'] }],
    [{ ...group, members: ['a', 'unknown'] }],
    [{ ...group, members: ['a', 'frame'] }],
    [{ ...group, id: 'a' }],
    [group, { id: 'pair', members: ['c', 'd'] }],
    [group, { id: 'another', members: ['a', 'c'] }],
  ]) {
    assert.equal(validWhiteboard({ ...board, groups }), false);
  }
  board.groups = [group];
  assert.equal(validWhiteboard({ ...board, version: 7 }), false);
  removeWhiteboardNode(board, 'b');
  assert.equal(board.groups, undefined);
  assert.equal(validWhiteboard(board), true);
});

test('position locks apply to a card or entire saved group and block indirect geometry changes', () => {
  const board = {
    version: 8,
    nodes: [card('frame', 0, 0, 'group'), card('a', 30, 40), card('b', 700, 200), card('c', 300, 10), card('d', 960, 10)],
    edges: [],
    groups: [{ id: 'pair', members: ['a', 'b'] }],
  };
  setWhiteboardPositionLock(board, ['b'], true);
  assert.equal(board.version, 9);
  assert.deepEqual([...whiteboardLockedIds(board)], ['a', 'b']);
  assert.deepEqual(board.groups[0], { id: 'pair', members: ['a', 'b'], locked: true });
  assert.equal(board.nodes[1].locked, undefined);
  assert.deepEqual(movableWhiteboardNodes(board, ['b']), []);
  assert.deepEqual(movableWhiteboardNodes(board, ['frame', 'd']), []);
  assert.deepEqual(
    movableWhiteboardNodes(board, ['d']).map(node => node.id),
    ['d'],
  );
  assert.equal(arrangeWhiteboardSelection(board, ['frame', 'd'], 'left'), board);
  assert.equal(resizeWhiteboardGroup(board, ['a', 'c'], 'nw', 20, 30), board);
  assert.equal(resizeWhiteboardGroup(board, ['frame', 'c'], 'nw', 20, 30, { contents: true }), board);
  groupWhiteboardSelection(board, ['b', 'c'], 'invalid');
  ungroupWhiteboardSelection(board, ['a']);
  assert.equal(board.groups.length, 1);
  assert.equal(validWhiteboard(board), true);
  assert.equal(validWhiteboard({ ...board, version: 8 }), false);
  assert.equal(validWhiteboard({ ...board, groups: [{ ...board.groups[0], locked: 'true' }] }), false);
  const fragment = copyWhiteboardSelection(board, ['b']);
  assert.deepEqual(jsonCanvasExportLosses(fragment), ['cardGroups', 'positionLocks']);
  let seq = 0;
  const pasted = pasteWhiteboardSelection(board, fragment, prefix => prefix + seq++);
  assert.equal(pasted.board.groups[1].locked, true);
  assert.deepEqual(pasted.board.groups[1].members, pasted.ids);
  setWhiteboardPositionLock(board, ['a'], false);
  assert.deepEqual(
    movableWhiteboardNodes(board, ['b']).map(node => node.id),
    ['a', 'b'],
  );
  ungroupWhiteboardSelection(board, ['a']);
  setWhiteboardPositionLock(board, ['a'], true);
  assert.equal(board.nodes[1].locked, true);
  assert.deepEqual(movableWhiteboardNodes(board, ['a']), []);
  groupWhiteboardSelection(board, ['a', 'b'], 'invalid');
  assert.equal(board.groups, undefined);
  assert.equal(validWhiteboard(board), true);
  assert.equal(validWhiteboard({ ...board, version: 8 }), false);
});

test('the last member of a dissolved locked group retains its position lock', () => {
  const board = { version: 9, nodes: [card('a', 0, 0), card('b', 350, 0)], edges: [], groups: [{ id: 'pair', members: ['a', 'b'], locked: true }] };
  removeWhiteboardNode(board, 'b');
  assert.equal(board.groups, undefined);
  assert.equal(board.nodes[0].locked, true);
  assert.equal(validWhiteboard(board), true);
});

test('layer changes move all group members together and keep the order within each partition', () => {
  const board = {
    version: 8,
    nodes: [card('a', 20, 10), card('frame1', 0, 0, 'group'), card('b', 30, 10), card('frame2', 5, 5, 'group'), card('c', 40, 10), card('d', 50, 10)],
    edges: [{ id: 'edge', from: 'a', to: 'b', label: '', arrow: true, color: 'neutral' }],
    groups: [{ id: 'pair', members: ['c', 'a'] }],
  };
  const before = structuredClone(board);
  const front = reorderWhiteboardLayers(board, ['c'], 'front');
  const back = reorderWhiteboardLayers(board, ['a'], 'back');
  const ids = nodes => nodes.map(node => node.id);
  assert.deepEqual(ids(front), ['b', 'frame1', 'd', 'frame2', 'a', 'c']);
  assert.deepEqual(ids(back), ['a', 'frame1', 'c', 'frame2', 'b', 'd']);
  assert.deepEqual(ids(whiteboardPaintOrder(front)), ['frame1', 'frame2', 'b', 'd', 'a', 'c']);
  assert.equal(reorderWhiteboardLayers({ ...board, nodes: front }, ['c'], 'front'), front);
  assert.equal(reorderWhiteboardLayers(board, ['unknown'], 'back'), board.nodes);
  assert.deepEqual(ids(whiteboardPaintOrder(reorderWhiteboardLayers(board, ['frame1'], 'front'))), ['frame2', 'frame1', 'a', 'b', 'c', 'd']);
  assert.equal(validWhiteboard({ ...board, nodes: front }), true);
  assert.deepEqual(board, before);

  setWhiteboardPositionLock(board, ['c'], true);
  assert.equal(reorderWhiteboardLayers(board, ['a'], 'front'), board.nodes);
  assert.equal(reorderWhiteboardLayers(board, ['c', 'd'], 'back'), board.nodes);
  assert.notEqual(reorderWhiteboardLayers(board, ['b'], 'front'), board.nodes);
});

test('layer-only edits appear in version history without counting additions or removals as reorders', () => {
  const board = { version: 1, nodes: [card('a', 0, 0), card('frame', 0, 0, 'group'), card('b', 30, 0), card('c', 70, 0)], edges: [] };
  const moved = { ...board, nodes: reorderWhiteboardLayers(board, ['b'], 'front') };
  const diff = compareWhiteboards(board, moved);
  assert.deepEqual(diff.rows, []);
  assert.deepEqual(diff.layerIds, ['b', 'c']);
  assert.equal(diff.changed, 1);
  const added = { ...board, nodes: [card('new', 30, 50), ...board.nodes] };
  assert.deepEqual(compareWhiteboards(board, added).layerIds, []);
  const regroupedStorage = { ...board, nodes: whiteboardPaintOrder(board.nodes) };
  assert.deepEqual(compareWhiteboards(board, regroupedStorage).layerIds, []);
});

test('one-layer moves advance single cards, separate selections and frames by one neighbor', () => {
  const board = {
    version: 1,
    nodes: [card('a', 0, 0), card('frame1', 0, 0, 'group'), card('b', 0, 0), card('frame2', 0, 0, 'group'), ...['c', 'd', 'e'].map(id => card(id, 0, 0))],
    edges: [],
  };
  const ids = (selection, direction) =>
    reorderWhiteboardLayers(board, selection, direction)
      .map(node => node.id)
      .join(' ');
  assert.equal(ids(['b'], 'forward'), 'a frame1 c frame2 b d e');
  assert.equal(ids(['b'], 'backward'), 'b frame1 a frame2 c d e');
  assert.equal(ids(['b', 'd'], 'forward'), 'a frame1 c frame2 b e d');
  assert.equal(ids(['b', 'd'], 'backward'), 'b frame1 a frame2 d c e');
  assert.equal(ids(['frame1'], 'forward'), 'a frame2 b frame1 c d e');
  assert.equal(reorderWhiteboardLayers(board, ['a'], 'backward'), board.nodes);
  assert.equal(reorderWhiteboardLayers(board, ['e'], 'forward'), board.nodes);
  assert.equal(reorderWhiteboardLayers(board, ['b'], 'sideways'), board.nodes);
});

test('one-layer moves cross adjacent groups as units and retain internal order', () => {
  const board = {
    version: 8,
    nodes: ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map(id => card(id, 0, 0)),
    edges: [],
    groups: [
      { id: 'bc', members: ['c', 'b'] },
      { id: 'de', members: ['d', 'e'] },
    ],
  };
  const before = structuredClone(board);
  const move = (selection, direction) => reorderWhiteboardLayers(board, selection, direction);
  const ids = (selection, direction) =>
    move(selection, direction)
      .map(node => node.id)
      .join(' ');
  assert.equal(ids(['a'], 'forward'), 'b c a d e f g');
  assert.equal(ids(['f'], 'backward'), 'a b c f d e g');
  assert.equal(ids(['c'], 'forward'), 'a d e b c f g');
  assert.equal(ids(['d'], 'backward'), 'a d e b c f g');
  assert.equal(ids(['c', 'e'], 'forward'), 'a f b c d e g');
  assert.deepEqual(board, before);
  assert.equal(validWhiteboard({ ...board, nodes: move(['c', 'e'], 'forward') }), true);
  setWhiteboardPositionLock(board, ['c'], true);
  assert.equal(move(['b'], 'forward'), board.nodes);
  assert.equal(move(['c', 'f'], 'backward'), board.nodes);
  assert.equal(ids(['a'], 'forward'), 'b c a d e f g');
});

test('one-layer moves handle a group whose cards were interleaved before grouping', () => {
  const board = {
    version: 8,
    nodes: ['a', 'b', 'c', 'd', 'e', 'f'].map(id => card(id, 0, 0)),
    edges: [],
    groups: [{ id: 'ac', members: ['a', 'c'] }],
  };
  const ids = (selection, direction) =>
    reorderWhiteboardLayers(board, selection, direction)
      .map(node => node.id)
      .join(' ');
  assert.equal(ids(['c'], 'forward'), 'b d a c e f');
  assert.equal(ids(['c'], 'backward'), 'a c b d e f');
  assert.equal(ids(['d'], 'backward'), 'd a b c e f');
  assert.equal(ids(['a', 'e'], 'forward'), 'b d a c f e');
  assert.equal(ids(['a', 'b', 'c', 'd', 'e', 'f'], 'backward'), 'a b c d e f');
});

test('the layers panel moves cards and groups to the requested visible slot', () => {
  const board = {
    version: 8,
    nodes: [card('a', 0, 0), card('frame1', 0, 0, 'group'), card('b', 0, 0), card('c', 0, 0), card('frame2', 0, 0, 'group'), card('d', 0, 0)],
    groups: [{ id: 'ac', members: ['a', 'c'] }],
    edges: [],
  };
  const layerIds = nodes => whiteboardLayerUnits({ ...board, nodes }).map(layer => layer.id);
  assert.deepEqual(layerIds(board.nodes), ['d', 'ac', 'b', 'frame2', 'frame1']);
  assert.deepEqual(
    whiteboardLayerUnits(board)[1].nodes.map(node => node.id),
    ['c', 'a'],
  );
  const back = moveWhiteboardLayer(board, 'ac', 'b', 'after');
  assert.deepEqual(
    back.map(node => node.id),
    ['a', 'frame1', 'c', 'b', 'frame2', 'd'],
  );
  const front = moveWhiteboardLayer(board, 'ac', 'd', 'before');
  assert.deepEqual(layerIds(front), ['ac', 'd', 'b', 'frame2', 'frame1']);
  assert.deepEqual(
    whiteboardPaintOrder(front).filter(n => !['a', 'c'].includes(n.id)),
    whiteboardPaintOrder(board.nodes).filter(n => !['a', 'c'].includes(n.id)),
  );
  assert.equal(moveWhiteboardLayer(board, 'ac', 'd', 'after'), board.nodes);
  assert.equal(moveWhiteboardLayer(board, 'ac', 'frame2', 'after'), board.nodes);
  assert.deepEqual(layerIds(moveWhiteboardLayer(board, 'frame1', 'frame2', 'before')), ['d', 'ac', 'b', 'frame1', 'frame2']);
  setWhiteboardPositionLock(board, ['a'], true);
  assert.equal(whiteboardLayerUnits(board)[1].locked, true);
  assert.equal(moveWhiteboardLayer(board, 'ac', 'd', 'before'), board.nodes);
  assert.deepEqual(layerIds(moveWhiteboardLayer(board, 'b', 'ac', 'before')), ['d', 'b', 'ac', 'frame2', 'frame1']);
});

test('layer visibility preserves storage order, cards and connections while filtering the canvas', () => {
  const board = {
    version: 8,
    nodes: [card('frame', 0, 0, 'group'), card('a', 10, 10), card('b', 30, 40), card('c', 50, 60), card('d', 600, 640)],
    groups: [{ id: 'pair', members: ['a', 'b'] }],
    edges: [
      { id: 'inside', from: 'a', to: 'b', label: '', arrow: false, color: 'neutral' },
      { id: 'outside', from: 'b', to: 'c', label: '', arrow: false, color: 'neutral' },
      { id: 'visible', from: 'c', to: 'd', label: '', arrow: true, color: 'blue' },
    ],
  };
  const original = structuredClone(board);
  assert.equal(whiteboardVisibleBoard(board), board);
  setWhiteboardLayerHidden(board, 'a', true);
  assert.deepEqual(board, original);
  setWhiteboardLayerHidden(board, 'pair', true);
  setWhiteboardLayerHidden(board, 'd', true);
  assert.equal(validWhiteboard(board), true);
  assert.equal(validWhiteboard({ ...board, version: 9 }), false);
  const shown = whiteboardVisibleBoard(board);
  assert.deepEqual(
    shown.nodes.map(n => n.id),
    ['frame', 'c'],
  );
  assert.deepEqual(shown.edges, []);
  assert.deepEqual(shown.groups, []);
  assert.equal(whiteboardLayerUnits(board).find(layer => layer.id === 'pair').hidden, true);
  assert.deepEqual(
    movableWhiteboardNodes(board, ['frame']).map(n => n.id),
    ['frame', 'c'],
  );
  assert.deepEqual(jsonCanvasExportLosses(board), ['cardGroups', 'layerVisibility']);
  assert.deepEqual(board.edges, original.edges);
  let index = 0;
  const fragment = copyWhiteboardSelection(board, ['a']);
  const pasted = pasteWhiteboardSelection(board, fragment, prefix => prefix + ++index);
  assert.equal(pasted.board.groups[1].hidden, true);
  setWhiteboardLayerHidden(board, 'pair', false);
  setWhiteboardLayerHidden(board, 'd', false);
  assert.deepEqual(whiteboardVisibleBoard(board), { ...original, version: 10 });
});

test('locked hidden groups can be shown and their surviving member retains both flags', () => {
  const board = { version: 8, nodes: [card('a', 0, 0), card('b', 210, 0)], groups: [{ id: 'pair', members: ['a', 'b'] }], edges: [] };
  setWhiteboardPositionLock(board, ['a'], true);
  setWhiteboardLayerHidden(board, 'pair', true);
  assert.equal(whiteboardLayerUnits(board)[0].locked, true);
  assert.equal(whiteboardVisibleBoard(board).nodes.length, 0);
  assert.equal(validWhiteboard({ ...board, groups: [{ ...board.groups[0], hidden: false }] }), false);
  removeWhiteboardNode(board, 'b');
  assert.equal(board.nodes[0].locked, true);
  assert.equal(board.nodes[0].hidden, true);
  setWhiteboardLayerHidden(board, 'a', false);
  assert.equal(whiteboardVisibleBoard(board).nodes.length, 1);
  assert.equal(board.nodes[0].locked, true);
  assert.equal(validWhiteboard(board), true);
});
