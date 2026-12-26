// Pure geometry shared by the live diagram and its version comparison.
export function whiteboardCurve(from, to) {
  const dx = to.x + to.width / 2 - (from.x + from.width / 2);
  const dy = to.y + to.height / 2 - (from.y + from.height / 2);
  // Route between facing sides. Normalising by the combined size keeps
  // wide, vertically stacked cards connected through their top and bottom.
  if (Math.abs(dy) * (from.width + to.width) > Math.abs(dx) * (from.height + to.height)) {
    const x1 = from.x + from.width / 2,
      x2 = to.x + to.width / 2;
    const y1 = from.y + (dy > 0 ? from.height : 0),
      y2 = to.y + (dy > 0 ? 0 : to.height);
    const mid = (y1 + y2) / 2;
    return { x1, y1, x2, y2, d: `M${x1},${y1} C${x1},${mid} ${x2},${mid} ${x2},${y2}` };
  }
  const right = dx >= 0;
  const x1 = from.x + (right ? from.width : 0),
    y1 = from.y + from.height / 2,
    x2 = to.x + (right ? 0 : to.width),
    y2 = to.y + to.height / 2;
  const bend = (x2 - x1) / 2;
  return { x1, y1, x2, y2, d: `M${x1},${y1} C${x1 + bend},${y1} ${x2 - bend},${y2} ${x2},${y2}` };
}
export function whiteboardShapeSvg(node, attributes = '') {
  const { x = 0, y = 0, width: w, height: h } = node;
  if (node.shape === 'ellipse') return `<ellipse cx="${x + w / 2}" cy="${y + h / 2}" rx="${w / 2 - 2}" ry="${h / 2 - 2}" ${attributes}/>`;
  if (node.shape === 'diamond')
    return `<polygon points="${x + w / 2},${y + 2} ${x + w - 2},${y + h / 2} ${x + w / 2},${y + h - 2} ${x + 2},${y + h / 2}" ${attributes}/>`;
  const polygon = points => `<polygon points="${points.map(([px, py]) => `${x + 2 + px * (w - 4)},${y + 2 + py * (h - 4)}`).join(' ')}" ${attributes}/>`;
  if (node.shape === 'triangle')
    return polygon([
      [0.5, 0],
      [1, 1],
      [0, 1],
    ]);
  if (node.shape === 'pentagon')
    return polygon([
      [0.5, 0],
      [1, 0.38],
      [0.81, 1],
      [0.19, 1],
      [0, 0.38],
    ]);
  if (node.shape === 'hexagon')
    return polygon([
      [0.25, 0],
      [0.75, 0],
      [1, 0.5],
      [0.75, 1],
      [0.25, 1],
      [0, 0.5],
    ]);
  if (node.shape === 'parallelogram')
    return polygon([
      [0.2, 0],
      [1, 0],
      [0.8, 1],
      [0, 1],
    ]);
  if (node.shape === 'trapezoid')
    return polygon([
      [0.2, 0],
      [0.8, 0],
      [1, 1],
      [0, 1],
    ]);
  if (node.shape === 'arrow-right')
    return polygon([
      [0, 0.23],
      [0.65, 0.23],
      [0.65, 0],
      [1, 0.5],
      [0.65, 1],
      [0.65, 0.77],
      [0, 0.77],
    ]);
  if (node.shape === 'star')
    return polygon(
      Array.from({ length: 10 }, (_, i) => {
        const angle = -Math.PI / 2 + (i * Math.PI) / 5,
          radius = i % 2 ? 0.23 : 0.5;
        return [0.5 + Math.cos(angle) * radius, 0.5 + Math.sin(angle) * radius];
      }),
    );
  if (node.shape === 'cylinder')
    return `<path d="M${x + 2},${y + h * 0.16} C${x + 2},${y - h * 0.025} ${x + w - 2},${y - h * 0.025} ${x + w - 2},${y + h * 0.16} L${x + w - 2},${y + h * 0.84} C${x + w - 2},${y + h * 1.025} ${x + 2},${y + h * 1.025} ${x + 2},${y + h * 0.84} Z M${x + 2},${y + h * 0.16} C${x + 2},${y + h * 0.34} ${x + w - 2},${y + h * 0.34} ${x + w - 2},${y + h * 0.16}" ${attributes}/>`;
  if (node.shape === 'document')
    return `<path d="M${x + 2},${y + 2} H${x + w - 2} V${y + h * 0.86} C${x + w * 0.65},${y + h * 0.62} ${x + w * 0.35},${y + h * 1.08} ${x + 2},${y + h * 0.86} Z" ${attributes}/>`;
  return `<rect x="${x + 2}" y="${y + 2}" width="${w - 4}" height="${h - 4}" rx="8" ${attributes}/>`;
}

export function whiteboardShapeInsets(shape) {
  if (shape === 'star') return { x: 0.3, y: 0.3 };
  if (shape === 'triangle') return { x: 0.27, y: 0.3 };
  if (shape === 'arrow-right') return { x: 0.23, y: 0.27 };
  if (shape === 'diamond') return { x: 0.22, y: 0.22 };
  if (['pentagon', 'hexagon', 'parallelogram', 'trapezoid'].includes(shape)) return { x: 0.2, y: 0.17 };
  return { x: 0.12, y: shape === 'cylinder' ? 0.22 : 0.12 };
}

// A corridor runs between the cards or around their outside edges.
// Offsets are relative to the pair, so copying a branch preserves its bends.
export function whiteboardRoute(a, b, edge, nodes) {
  if (!edge.route) return whiteboardCurve(a, b);
  const blocks = nodes.filter(n => n.id !== a.id && n.id !== b.id && n.type !== 'group' && !n.hidden);
  let best,
    score = Infinity;
  for (const axis of ['x', 'y']) {
    if (edge.route !== 'auto' && axis !== edge.route) continue;
    const vertical = axis === 'x';
    const dim = vertical ? 'width' : 'height';
    const middle = (a[axis] + a[dim] / 2 + b[axis] + b[dim] / 2) / 2;
    const low = Math.min(a[axis], b[axis]),
      high = Math.max(a[axis] + a[dim], b[axis] + b[dim]);
    const lanes = new Set([middle, low - 20, high + 20]);
    if (edge.route === 'auto') {
      for (const n of blocks) {
        if (n[axis] > high + 400 || n[axis] + n[dim] < low - 400) continue;
        lanes.add(n[axis] - 16);
        lanes.add(n[axis] + n[dim] + 16);
      }
    } else {
      lanes.clear();
      lanes.add(middle + edge.bend);
    }
    for (const requested of lanes) {
      let lane = requested;
      // Never place a bend inside either endpoint.
      if ([a, b].some(n => lane >= n[axis] - 2 && lane <= n[axis] + n[dim] + 2)) {
        lane = lane - low < high - lane ? low - 20 : high + 20;
      }
      const cross = vertical ? 'y' : 'x',
        span = vertical ? 'height' : 'width';
      if ((lane < low || lane > high) && Math.abs(a[cross] + a[span] / 2 - b[cross] - b[span] / 2) < Math.max(a[span], b[span]) / 2) {
        if (edge.route === 'auto') continue;
        // A manual outside bend on aligned cards needs two extra legs.
        // Leave via opposite sides rather than retracing through the nearer card.
        const point = (along, across) => (vertical ? [along, across] : [across, along]);
        const left = Math.min(a[cross], b[cross]) - 16,
          right = Math.max(a[cross] + a[span], b[cross] + b[span]) + 16;
        const forward = a[cross] + a[span] / 2 <= b[cross] + b[span] / 2;
        const leg = (n, lower) => {
          const center = n[axis] + n[dim] / 2;
          const side = lower ? left : right;
          return [point(center, n[cross] + (lower ? 0 : n[span])), point(center, side), point(lane, side)];
        };
        const steps = [...leg(a, forward), ...leg(b, !forward).reverse()];
        const [labelX, labelY] = point(lane, (left + right) / 2);
        return { x1: steps[0][0], y1: steps[0][1], x2: steps.at(-1)[0], y2: steps.at(-1)[1], labelX, labelY, d: 'M' + steps.join(' L') };
      }
      const exit = n => n[axis] + (lane > n[axis] ? n[dim] : 0);
      const p = n => (vertical ? [exit(n), n.y + n.height / 2] : [n.x + n.width / 2, exit(n)]);
      const turn = ([x, y]) => (vertical ? [lane, y] : [x, lane]);
      const start = p(a),
        end = p(b),
        first = turn(start),
        last = turn(end);
      const points = [start, first, last, end];
      let cost = 0;
      for (let i = 1; i < points.length; i++) {
        const [x, y] = points[i - 1],
          [u, v] = points[i];
        cost += Math.abs(u - x) + Math.abs(v - y);
      }
      if (cost >= score) continue;
      for (const n of blocks) {
        if (
          points
            .slice(1)
            .some(
              ([x, y], i) =>
                Math.min(x, points[i][0]) < n.x + n.width + 5 &&
                Math.max(x, points[i][0]) > n.x - 5 &&
                Math.min(y, points[i][1]) < n.y + n.height + 5 &&
                Math.max(y, points[i][1]) > n.y - 5,
            )
        )
          cost += 1000000;
        if (cost >= score) break;
      }
      if (cost >= score) continue;
      score = cost;
      best = {
        x1: start[0],
        y1: start[1],
        x2: end[0],
        y2: end[1],
        labelX: (first[0] + last[0]) / 2,
        labelY: (first[1] + last[1]) / 2,
        d: 'M' + points.join(' L'),
      };
    }
  }
  return best || (edge.route === 'auto' ? whiteboardCurve(a, b) : whiteboardRoute(a, b, { route: 'auto' }, nodes));
}
