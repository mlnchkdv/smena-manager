import { compareResearchRuns } from './research-comparison.js';
export function decisionDraft(runs, owner, choice, reason, ru) {
  const [base, ...others] = runs;
  if (
    !others.length ||
    others.length > 3 ||
    !owner?.id ||
    !['accept', 'repeat', 'reject'].includes(choice) ||
    !reason.trim() ||
    runs.some(
      r =>
        r.kind !== 'run' ||
        r.data.state !== 'completed' ||
        r.projectId !== base.projectId ||
        r.workspaceId !== base.workspaceId ||
        r.data.experimentId !== base.data.experimentId,
    )
  )
    throw new Error('Invalid comparison');
  const w = (en, rus) => (ru ? rus : en);
  const verdict = { accept: w('Accept', 'Принять'), repeat: w('Repeat', 'Повторить'), reject: w('Reject', 'Отклонить') }[choice];
  const version = v => (v?.ref?.sha256 ? [v.id, 'v' + v.revision, v.ref.sha256].join(' · ') : w('Unrecorded', 'Не зафиксировано'));
  const body = [verdict + ' — ' + reason.trim(), w('Owner', 'Ответственный') + ' · ' + owner.name + ' (' + owner.id + ')'];
  for (const run of runs) {
    const d = run.data;
    body.push(
      '## ' + (run === base ? w('Baseline', 'Базовый запуск') : w('Candidate', 'Сравниваемый запуск')) + ' · ' + run.title,
      run.id + ' · v' + run.revision,
      w('Dataset', 'Датасет') + ' · ' + version(d.datasetVersion),
      w('Protocol', 'Протокол') + ' · ' + version(d.protocolVersion),
      w('Code', 'Код') + ' · ' + (d.codeRevision || '—'),
      w('Evidence', 'Доказательства') +
        ' · ' +
        [...[d.evidence].flat().filter(Boolean), ...(d.artifacts || []).filter(Boolean)]
          .map(item =>
            typeof item === 'string' ? item : [item?.name, item.title, item.fileId, item.id, item.sha256, item.ref?.sha256].filter(Boolean).join(' '),
          )
          .filter(Boolean)
          .join(', '),
      d.conclusion || '',
    );
    if (run !== base) {
      const result = compareResearchRuns(base, run);
      for (const metric of result.metrics)
        body.push(
          '- ' +
            [metric.key, metric.scope, metric.unit, metric.comparable ? 'Δ ' + metric.delta : w('Not comparable', 'Несопоставимо')].filter(Boolean).join(' · '),
        );
    }
  }
  return {
    kind: 'article',
    title: (verdict + ' · ' + base.title).slice(0, 240),
    body: body.join('\n\n'),
    tags: ['comparison-' + choice],
    data: { ownerId: owner.id, experimentId: base.data.experimentId, baselineRunId: base.id, decision: verdict, conclusion: reason.trim() },
  };
}
