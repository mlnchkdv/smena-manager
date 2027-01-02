import test from 'node:test';
import assert from 'node:assert/strict';
import { decisionDraft } from '../../src/shared/research-decision.js';
import { validateResearchDraft } from '../../src/shared/research.js';
test('decisions keep the baseline and revisions when inputs change and suppress incompatible deltas', () => {
  const v = { id: 'd', revision: 2, ref: { sha256: 'checksum' } };
  const base = {
    kind: 'run',
    title: 'Reference',
    id: 'r1',
    revision: 1,
    data: {
      profile: '3dgs',
      experimentId: 'e1',
      state: 'completed',
      datasetVersion: v,
      protocolVersion: v,
      metrics: [{ key: 'test', status: 'measured', value: 1, n: 1 }],
    },
  };
  const next = structuredClone(base);
  next.id = 'r2';
  next.data.metrics[0].value = 3;
  const draft = decisionDraft([base, next], { id: 'm1', name: 'A' }, 'repeat', 'Needs work', false);
  assert.equal(validateResearchDraft(draft).data.baselineRunId, 'r1');
  v.ref.sha256 = 'updated';
  assert.match(draft.body, /checksum/);
  assert.match(draft.body, /Δ 2/);
  assert.match(decisionDraft([base, next], { id: 'm1', name: 'A' }, 'reject', 'нет', true).body, /Несопоставимо/);
});
