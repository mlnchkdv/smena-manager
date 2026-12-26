import { validWhiteboard, whiteboardBounds, whiteboardVisibleBoard } from './project-whiteboard.js';
import { whiteboardConnection } from './whiteboard-connect.js';
import { copyWhiteboardSelection, pasteWhiteboardSelection } from './whiteboard-selection.js';

// Keep the next step beside its source. Use parallel lanes for branches
// instead of placing new cards on top of an existing neighbour.
function nearby(board, box, direction, includeFrames = false) {
  const horizontal = direction === 'left' || direction === 'right';
  const sign = direction === 'left' || direction === 'up' ? -1 : 1;
  const obstacles = board.nodes.filter(n => includeFrames || n.type !== 'group');
  for (let distance = 1; distance <= 10; distance++) {
    for (let i = 0; i <= 20; i++) {
      const lane = Math.ceil(i / 2) * (i % 2 ? 1 : -1);
      const dx = (horizontal ? sign * distance : lane) * (box.width + 80);
      const dy = (horizontal ? lane : sign * distance) * (box.height + 80);
      const x = box.x + dx,
        y = box.y + dy;
      if (Math.abs(x) > 50000 || Math.abs(y) > 50000) continue;
      if (!obstacles.some(n => x < n.x + n.width + 16 && x + box.width + 16 > n.x && y < n.y + n.height + 16 && y + box.height + 16 > n.y)) return { dx, dy };
    }
  }
}

export function linkedWhiteboardStep(board, id, direction, makeId, title) {
  const source = whiteboardVisibleBoard(board).nodes.find(n => n.id === id);
  if (!source || !['shape', 'text'].includes(source.type) || !['up', 'down', 'right', 'left'].includes(direction)) return null;
  const offset = nearby(board, source, direction);
  if (!offset) return null;
  const { type, width, height, color } = source;
  const node = { id: makeId('wc'), type, width, height, color, x: source.x + offset.dx, y: source.y + offset.dy, title, text: '' };
  if (type === 'shape') node.shape = source.shape;
  const next = { ...board, nodes: [...board.nodes, node] };
  const link = whiteboardConnection(next, source.id, node.id, makeId('we'));
  if (!link?.created) return null;
  next.edges = [...board.edges, link.edge];
  return validWhiteboard(next) ? { board: next, node } : null;
}

export function duplicateWhiteboardSelection(board, ids, makeId) {
  const fragment = copyWhiteboardSelection(whiteboardVisibleBoard(board), ids);
  if (!fragment.nodes.length) return null;
  for (const item of [...fragment.nodes, ...(fragment.groups || [])]) delete item.locked;
  const bounds = whiteboardBounds(fragment);
  for (const dir of ['right', 'down', 'left', 'up']) {
    const offset = nearby(
      board,
      bounds,
      dir,
      fragment.nodes.some(n => n.type === 'group'),
    );
    if (!offset) continue;
    const pasted = pasteWhiteboardSelection(board, fragment, makeId, offset.dx, offset.dy);
    if (pasted) return pasted;
  }
  return null;
}
