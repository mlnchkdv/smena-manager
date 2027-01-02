import test from 'node:test';
import assert from 'node:assert/strict';
import { graphView } from '../../src/shared/graph-view.js';
test('graph pages expose neighbors outside the bounded map without loading their edges', () => {
  for (const count of [249, 250, 251, 301]) {
    const nodes = Array.from({ length: count }, (_, i) => ({ key: 'note:' + i, title: 'n' + i, kind: 'note' }));
    const graph = { nodes, edges: [{ from: nodes[0].key, to: nodes.at(-1).key }], unresolved: [] };
    const initial = graphView(graph),
      last = graphView(graph, { page: 1 });
    assert.ok(initial.neighborKeys.includes(nodes[0].key));
    assert.ok(last.neighborKeys.includes(nodes.at(-1).key));
    assert.equal(initial.edges.length, Number(count <= 250));
    assert.equal(new Set([...initial.nodes, ...last.nodes]).size, count);
    assert.ok(initial.nodes.length <= 250);
  }
});
