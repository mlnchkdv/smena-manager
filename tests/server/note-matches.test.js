import test from 'node:test';
import assert from 'node:assert/strict';
import { matchParts } from '../../src/ui/note-matches.js';
test('match iterator retains the next match even when a batch ends mid-node', () => {
  for (const n of [299, 300, 301, 700]) {
    const iterator = matchParts([{ text: 'hit '.repeat(n) }], /hit/g);
    for (let index = 0; index < n; index++) assert.equal(iterator.next().value[0].from, index * 4);
    assert.ok(iterator.next().done);
  }
});
test('match phrases across inline text, links and breaks inside a single block', () => {
  const parts = [{ text: 'A ключевой' }, { text: '\n', break: true }, { text: 'ре' }, { text: 'зультат B' }];
  const pattern = /ключевой\s+результат/giu;
  const [hit] = matchParts(parts, pattern);
  assert.deepEqual(
    hit.map(({ part, from, to }) => part.text.slice(from, to)),
    ['ключевой', 'ре', 'зультат'],
  );
  assert.equal([...matchParts(parts.slice(0, 2), pattern)].length, 0);
  assert.equal([...matchParts(parts.slice(2), pattern)].length, 0);
});
