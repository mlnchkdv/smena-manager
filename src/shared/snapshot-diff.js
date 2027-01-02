// Monotonic anchors keep repeated lines in order without a quadratic text matrix.
export function compareSnapshotText(before, after) {
  const lines = text =>
    String(text || '')
      .split(/\r?\n+/)
      .map(s => s.trim().replace(/\s+/gu, ' '))
      .filter(Boolean);
  const a = lines(before),
    b = lines(after),
    positions = new Map(),
    rows = [];
  for (let j = 0; j < b.length; j++) {
    if (!positions.has(b[j])) positions.set(b[j], { next: 0, indices: [] });
    positions.get(b[j]).indices.push(j);
  }
  let i = 0,
    j = 0;
  function flush(x, y) {
    while (i < x || j < y) {
      const left = i < x ? a[i++] : '',
        right = j < y ? b[j++] : '';
      rows.push({ before: left, after: right, kind: left && right ? 'changed' : left ? 'removed' : 'added' });
    }
  }
  for (let x = 0; x < a.length; x++) {
    const hits = positions.get(a[x]);
    if (!hits) continue;
    while (hits.indices[hits.next] < j) hits.next++;
    const y = hits.indices[hits.next];
    if (y == null) continue;
    flush(x, y);
    i++;
    j++;
  }
  flush(a.length, b.length);
  return rows;
}
