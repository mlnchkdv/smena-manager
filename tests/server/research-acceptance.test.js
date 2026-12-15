import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { researchFixture } from '../fixtures/research.js';

test('research review request links its reviewer and preserves the exact approved content revision', async () => {
  const f = researchFixture();
  await f.enable();
  const id = randomUUID();
  const { record } = await f.command({
    action: 'create',
    id,
    record: { kind: 'observation', title: 'Review', body: 'Synthetic observation', data: { reviewerId: f.owner.id } },
  });
  const { record: requested } = await f.command({ action: 'requestReview', id, expectedRevision: record.revision });
  assert.equal(requested.review.status, 'requested');
  await assert.rejects(f.command({ action: 'review', id, expectedRevision: requested.revision }), { code: 'RESEARCH_REVIEW_FORBIDDEN' });
  const { record: reviewed } = await f.command({ action: 'review', id, expectedRevision: requested.revision }, f.owner);
  assert.equal(reviewed.review.by, f.owner.id);
  assert.equal(reviewed.review.revision, record.revision);
  assert.equal(reviewed.review.sourceHash, requested.review.sourceHash);
  const { record: amended } = await f.update(reviewed, { conclusion: 'Updated' });
  assert.equal(amended.review.status, 'draft');
});

test('research list combines search terms, run status, experiment and update dates', async () => {
  const f = researchFixture();
  await f.enable();
  const { record: experiment } = await f.create('experiment');
  const id = randomUUID();
  await f.command({
    action: 'create',
    id,
    record: { kind: 'run', title: 'Geometry', body: 'Проверили объём сцены', tags: ['comparison'], data: { experimentId: experiment.id } },
  });
  const result = await f.store.read('3dgs', f.editor, [], {
    kind: 'run',
    experimentId: experiment.id,
    runState: 'planned',
    query: 'объем Comparison',
    updatedFrom: '2000-01-01',
    updatedTo: '2100-01-01',
  });
  assert.deepEqual(
    result.items.map(item => item.id),
    [id],
  );
  assert.equal((await f.store.read('3dgs', f.editor, [], { kind: 'run', runState: 'completed', query: 'comparison' })).total, 0);
});

test('started runs retain their input revisions when the original records are archived', async () => {
  const f = researchFixture();
  await f.enable();
  const experiment = (await f.create('experiment', { hypothesis: 'Synthetic', baseline: 'A', criterion: 'No claims' })).record;
  const dataset = (await f.create('dataset')).record;
  const protocol = (await f.create('protocol')).record;
  const plan = {
    profile: 'scene_optimization',
    experimentId: experiment.id,
    datasetId: dataset.id,
    protocolId: protocol.id,
    codeRevision: 'synthetic',
    hardware: 'synthetic',
    config: {},
    seed: 0,
  };
  const first = (await f.create('run', plan, 'Fail')).record;
  const second = (await f.create('run', plan, 'Cancel')).record;
  const planned = (await f.create('run', plan, 'Keep planned')).record;
  const running = await f.update(first, { state: 'running' });
  const cancelling = await f.update(second, { state: 'running' });
  for (const { id, revision } of [experiment, dataset, protocol]) {
    await f.command({ action: 'archive', id, expectedRevision: revision });
  }
  const failed = await f.update(running.record, { state: 'failed', reason: 'Synthetic failure' });
  const cancelled = await f.update(cancelling.record, { state: 'cancelled', reason: 'Synthetic cancellation' });
  assert.deepEqual(failed.record.plan, running.record.plan);
  assert.deepEqual(cancelled.record.plan, cancelling.record.plan);
  const frozen = await f.store.launchInput('3dgs', running.record.id, 'protocol', f.editor);
  assert.equal(frozen.record.id, protocol.id);
  assert.equal(frozen.record.revision, protocol.revision);
  await assert.rejects(f.store.launchInput('3dgs', planned.id, 'protocol', f.editor), { code: 'RESEARCH_NOT_FOUND' });
  await assert.rejects(f.store.launchInput('3dgs', running.record.id, 'protocol', { id: 'outsider' }));
  await assert.rejects(f.update(planned, { state: 'running' }), { code: 'RESEARCH_REFERENCE_UNAVAILABLE' });
  await assert.rejects(f.create('run', { ...plan, datasetVersion: running.record.plan.dataset }), { code: 'RESEARCH_REFERENCE_UNAVAILABLE' });
});

test('research acceptance rejects secret configuration, validates profile readiness, preserves timestamps and recovers archives', async () => {
  const f = researchFixture();
  await f.enable();
  await assert.rejects(f.create('protocol', { config: { api_key: 'synthetic-secret' } }), { code: 'RESEARCH_SECRET_BLOCKED' });
  await assert.rejects(f.create('source', { sourceUrl: 'javascript:alert(1)' }), { code: 'RESEARCH_SOURCE_INVALID' });
  await assert.rejects(f.create('review', { periodFrom: '2026-11-18', periodTo: '2026-11-17', timeZone: 'UTC' }), { code: 'RESEARCH_PERIOD_INVALID' });
  const experiment = (await f.create('experiment', { hypothesis: 'Synthetic', baseline: 'A', criterion: 'No claims' })).record,
    dataset = (await f.create('dataset')).record,
    protocol = (await f.create('protocol')).record;
  let run = (
    await f.create('run', {
      profile: 'scene_optimization',
      experimentId: experiment.id,
      datasetId: dataset.id,
      protocolId: protocol.id,
      codeRevision: 'synthetic',
      hardware: 'synthetic',
      config: {},
      state: 'planned',
      startedAt: '1900-01-01',
    })
  ).record;
  assert.equal(run.data.startedAt, undefined);
  await assert.rejects(f.update(run, { state: 'running' }), { code: 'RESEARCH_SEED_REQUIRED' });
  run = (await f.update(run, { state: 'running', seed: 0 })).record;
  const started = run.data.startedAt;
  run = (await f.update(run, { startedAt: '1900-01-01' })).record;
  assert.equal(run.data.startedAt, started);
  const archive = await f.command({ action: 'archive', id: run.id, expectedRevision: run.revision });
  assert.equal((await f.store.read('3dgs', f.editor, [], { kind: 'run' })).total, 0);
  assert.equal((await f.store.read('3dgs', f.editor, [], { kind: 'run', archived: true })).total, 1);
  await f.command({ action: 'restore', id: run.id, expectedRevision: archive.revision });
  assert.equal((await f.store.read('3dgs', f.editor, [], { kind: 'run' })).total, 1);
  assert.equal((await f.store.operation('3dgs', randomUUID(), f.editor)).state, 'not_found');
  const operation = await f.create('observation', {}, 'Retry');
  assert.equal((await f.store.operation('3dgs', operation.operationId, f.editor)).record.title, 'Retry');
  const parent = randomUUID(),
    commands = [
      { operationId: randomUUID(), action: 'create', id: randomUUID(), record: { kind: 'observation', title: 'Import A', body: 'Synthetic', data: {} } },
      { operationId: randomUUID(), action: 'create', id: randomUUID(), record: { kind: 'observation', title: '', body: 'Synthetic', data: {} } },
    ];
  const batch = await f.store.importBatch('3dgs', parent, commands, f.editor);
  assert.equal(batch.completed.length, 1);
  assert.equal(batch.failed.index, 1);
  const partial = await f.store.operation('3dgs', parent, f.editor);
  assert.equal(partial.state, 'partial');
  assert.deepEqual(partial.pending, [commands[1].operationId]);
  const retry = await f.store.importBatch('3dgs', parent, commands, f.editor);
  assert.equal(retry.completed[0].replayed, true);
});
