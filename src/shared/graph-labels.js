/** Keep overview labels apart in screen coordinates; selected material has priority. */
export function graphOverviewLabels(
  graph,
  points,
  { width, height, selected = '', compact = false, anchorsOnly = false, limit = Math.max(4, Math.min(18, Math.floor((width * height) / 20000))) } = {},
) {
  const degree = new Map(graph.nodes.map(node => [node.key, 0]));
  const neighbors = new Set();
  for (const edge of graph.edges) {
    degree.set(edge.from, (degree.get(edge.from) || 0) + 1);
    degree.set(edge.to, (degree.get(edge.to) || 0) + 1);
    if (edge.from === selected) neighbors.add(edge.to);
    if (edge.to === selected) neighbors.add(edge.from);
  }
  const candidates = graph.nodes
    .filter(node => !anchorsOnly || ['project', 'group'].includes(node.kind) || (degree.get(node.key) || 0) >= 2)
    .sort(
      (a, b) =>
        Number(b.key === selected) - Number(a.key === selected) ||
        (anchorsOnly ? Number(['project', 'group'].includes(b.kind)) - Number(['project', 'group'].includes(a.kind)) : 0) ||
        Number(neighbors.has(b.key)) - Number(neighbors.has(a.key)) ||
        (degree.get(b.key) || 0) - (degree.get(a.key) || 0) ||
        a.key.localeCompare(b.key),
    );
  // Spatial buckets avoid scanning every node for every label during pinch zoom.
  const cells = new Map();
  for (const [key, p] of points) {
    const cell = Math.floor(p.x / 64) + ':' + Math.floor(p.y / 64);
    if (!cells.has(cell)) cells.set(cell, []);
    cells.get(cell).push({ key, ...p });
  }
  function coversNode(box, key) {
    for (let x = Math.floor((box.left - 10) / 64); x <= Math.floor((box.right + 10) / 64); x++) {
      for (let y = Math.floor((box.top - 10) / 64); y <= Math.floor((box.bottom + 10) / 64); y++) {
        if (cells.get(x + ':' + y)?.some(p => p.key !== key && p.x >= box.left - 10 && p.x <= box.right + 10 && p.y >= box.top - 10 && p.y <= box.bottom + 10))
          return true;
      }
    }
    return false;
  }
  const boxes = [],
    keys = new Set();
  for (const node of candidates) {
    const point = points.get(node.key);
    if (!point) continue;
    const box = { left: point.x - 58, right: point.x + 58, top: point.y + 18, bottom: point.y + (compact ? 40 : 70) };
    if (
      node.key !== selected &&
      (coversNode(box, node.key) ||
        box.left < 6 ||
        box.right > width - 6 ||
        box.top < 6 ||
        box.bottom > height - 6 ||
        boxes.some(b => box.left < b.right + 8 && box.right > b.left - 8 && box.top < b.bottom + 8 && box.bottom > b.top - 8))
    )
      continue;
    boxes.push(box);
    keys.add(node.key);
    if (keys.size >= limit) break;
  }
  return keys;
}
