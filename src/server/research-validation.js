import { researchError, researchRef } from '../shared/research.js';
import { isActiveMember } from '../shared/workspace-membership.js';
import { workspaceMemberRole } from '../shared/workspace-access.js';
import { canReadProject } from '../shared/project-access.js';

export async function validateResearchRecord({ record, before, book, database, context, readObject }) {
  const data = record.data;
  const secrets = /^(?:password|authorization|access[_-]?token|refresh[_-]?token|client[_-]?secret|private[_-]?key|api[_-]?key|secret)$/iu;
  const inspect = value => {
    if (typeof value === 'string' && /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|Bearer\s+[A-Za-z0-9._-]{20,}/u.test(value))
      throw researchError('RESEARCH_SECRET_BLOCKED');
    if (value && typeof value === 'object')
      for (const [key, item] of Object.entries(value)) {
        if (secrets.test(key)) throw researchError('RESEARCH_SECRET_BLOCKED');
        inspect(item);
      }
  };
  inspect({ body: record.body, data });
  if (data.sourceUrl) {
    try {
      const url = new URL(data.sourceUrl);
      if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw Error();
    } catch {
      throw researchError('RESEARCH_SOURCE_INVALID');
    }
  }
  if (data.readDepth && !['not_read', 'abstract', 'full', 'supplement'].includes(data.readDepth)) throw researchError();
  if (
    record.kind === 'review' &&
    data.periodFrom &&
    data.periodTo &&
    (data.periodFrom > data.periodTo || !/^\d{4}-\d{2}-\d{2}$/u.test(data.periodFrom) || !/^\d{4}-\d{2}-\d{2}$/u.test(data.periodTo))
  )
    throw researchError('RESEARCH_PERIOD_INVALID');
  if (data.timeZone) {
    try {
      new Intl.DateTimeFormat('en', { timeZone: data.timeZone });
    } catch {
      throw researchError('RESEARCH_PERIOD_INVALID');
    }
  }
  for (const key of ['ownerId', 'reviewerId']) {
    if (!data[key]) continue;
    const member = database.members.find(member => member.id === data[key]);
    if (!isActiveMember(member) || !canReadProject(context.project, member.id, workspaceMemberRole(member))) throw researchError('RESEARCH_MEMBER_UNAVAILABLE');
  }
  async function reference(id, kind, frozen, fromLaunch = false) {
    const row = book.records.find(row => row.id === id && row.kind === kind && (fromLaunch || !row.archived));
    if (!row) throw researchError('RESEARCH_REFERENCE_UNAVAILABLE');
    const ref = frozen?.ref || row.ref;
    if (!researchRef(ref)) throw researchError('RESEARCH_REFERENCE_UNAVAILABLE');
    const linked = await readObject(ref, record.projectId);
    if (linked.id !== id || linked.kind !== kind || (frozen && linked.revision !== frozen.revision)) throw researchError('RESEARCH_REFERENCE_UNAVAILABLE');
    return { record: linked, version: { id, revision: linked.revision, ref } };
  }
  async function checkInput(id, kind, selectedVersion) {
    if (!id) return;
    const launchVersion = before?.plan?.[kind];
    if (launchVersion?.id === id && researchRef(launchVersion.ref)) await reference(id, kind, launchVersion, true);
    else await reference(id, kind, selectedVersion);
  }
  await checkInput(data.experimentId, 'experiment');
  await checkInput(data.datasetId, 'dataset', data.datasetVersion);
  await checkInput(data.protocolId, 'protocol', data.protocolVersion);
  if (record.kind !== 'run') return;
  for (const key of ['startedAt', 'finishedAt']) {
    if (before?.data[key]) data[key] = before.data[key];
    else delete data[key];
  }
  data.state ||= 'planned';
  if (!before && data.state !== 'planned') throw researchError('RESEARCH_STATE_TRANSITION', 409);
  if (data.state === 'running' && before?.data.state !== 'running') {
    if (
      !data.profile ||
      !data.experimentId ||
      !data.datasetId ||
      !data.protocolId ||
      !data.codeRevision?.trim() ||
      !data.hardware ||
      !data.config ||
      Array.isArray(data.config) ||
      typeof data.config !== 'object'
    )
      throw researchError('RESEARCH_PLAN_INCOMPLETE');
    const experiment = await reference(data.experimentId, 'experiment');
    if (!experiment.record.data.hypothesis?.trim() || !experiment.record.data.baseline?.trim() || !experiment.record.data.criterion?.trim())
      throw researchError('RESEARCH_CRITERION_REQUIRED');
    if (['scene_optimization', 'finetuning', 'foundation_training'].includes(data.profile) && !Number.isSafeInteger(data.seed))
      throw researchError('RESEARCH_SEED_REQUIRED');
    if (['pretrained_inference', 'finetuning'].includes(data.profile) && !data.weightsRevision?.trim()) throw researchError('RESEARCH_WEIGHTS_REQUIRED');
    const dataset = await reference(data.datasetId, 'dataset', data.datasetVersion),
      protocol = await reference(data.protocolId, 'protocol', data.protocolVersion);
    data.datasetVersion = dataset.version;
    data.protocolVersion = protocol.version;
    data.startedAt = new Date().toISOString();
    record.plan = {
      experiment: experiment.version,
      dataset: dataset.version,
      protocol: protocol.version,
      config: structuredClone(data.config),
      codeRevision: data.codeRevision,
      profile: data.profile,
      fixedAt: data.startedAt,
    };
  }
  if (data.state === 'completed' && (!Array.isArray(data.metrics) || !data.metrics.length)) throw researchError('RESEARCH_METRICS_REQUIRED');
  if (['completed', 'failed', 'cancelled'].includes(data.state) && before?.data.state !== data.state) data.finishedAt = new Date().toISOString();
}
