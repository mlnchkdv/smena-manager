import { esc } from '../core/utils.js';
import { rw, researchKind, researchProfile, researchState } from './research-copy.js';
import { RESEARCH_KINDS, RESEARCH_PROFILES, researchProfileRequiresSeed, researchProfileRequiresWeights } from '../shared/research.js';
import { researchEvidenceForm, researchDisclosure } from './research-evidence.js';
import { researchMetricsForm } from './research-metrics.js';

export function researchFormFields(m) {
  const invalid = key => (m.fieldErrors?.[key] ? ` aria-invalid="true" aria-describedby="research-error-${key}"` : '');
  const message = key => (m.fieldErrors?.[key] ? `<small class="research-field-error" id="research-error-${key}">${esc(m.fieldErrors[key])}</small>` : '');
  const field = (key, label, value = '', type = 'text') =>
    `<label class="field">${esc(label)}<input class="input" type="${type}" ${key === 'title' ? 'aria-required="true"' : ''} data-in="researchField" data-field="${key}" value="${esc(value ?? '')}" maxlength="${key === 'title' ? 240 : 8000}"${invalid(key)}>${message(key)}</label>`;
  const select = (key, label, value, options, searchable = false) =>
    `<label class="field">${esc(label)}<select class="select" data-in="researchField" data-field="${key}"${searchable ? ' data-searchable data-wrap-options' : ''}${invalid(key)}><option value="">${rw('Choose…', 'Выберите…')}</option>${options.map(([id, title, version]) => `<option value="${esc(id)}" ${value === id ? 'selected' : ''} ${version ? `data-context="${esc(version)}"` : ''}>${esc(title)}</option>`).join('')}</select>${message(key)}</label>`;
  const json = (key, label, value) =>
    `<label class="field">${esc(label)}<textarea class="textarea research-json" rows="4" data-in="researchRaw" data-field="${key}" spellcheck="false"${invalid(key)}>${esc(value || '{}')}</textarea>${message(key)}</label>`;
  const { record } = m,
    data = record.data,
    kind = record.kind;
  if (m.nextState === 'completed')
    return `<p class="research-completion-title" translate="no">${esc(record.title)}</p>${researchMetricsForm(m)}${researchEvidenceForm(m)}<div class="research-form-section">${field('conclusion', rw('Conclusion and limitations', 'Вывод и ограничения'), data.conclusion)}${field('decision', rw('Decision and next step', 'Решение и следующий шаг'), data.decision)}</div>`;
  const references = (k, key, label) => {
    const active = (m.references || []).filter(row => row.kind === k);
    const retained = m.selectedReferences?.find(row => row.id === data[key]);
    if (data[key] && !active.some(row => row.id === data[key])) active.unshift(retained || { id: data[key], title: rw('Current selection', 'Текущий выбор') });
    const choices = active.map(row => {
      const revision = (row.id === data[key] && data[k + 'Version']?.revision) || row.revision;
      return [row.id, row.title, revision ? `${rw('Revision', 'Редакция')} ${revision}` : ''];
    });
    return select(key, label, data[key], choices, true);
  };
  const template = !m.original
    ? `<label class="field">${rw('Template', 'Шаблон')}<select class="select" data-in="researchTemplate">${RESEARCH_KINDS.map(id => `<option value="${id}" ${kind === id ? 'selected' : ''}>${esc(researchKind(id))}</option>`).join('')}</select></label>`
    : '';
  let fields = '';
  if (kind === 'experiment')
    fields =
      field('hypothesis', rw('What are we testing?', 'Что проверяем?'), data.hypothesis) +
      field('criterion', rw('Success criterion', 'Критерий успеха'), data.criterion) +
      `<details ${researchDisclosure(m, 'experiment-comparison')}><summary>${rw('Comparison and variables', 'Сравнение и переменные')}</summary><div class="research-form-section">${field('baseline', rw('Baseline', 'С чем сравниваем?'), data.baseline)}${field('factor', rw('What changes?', 'Что изменяем?'), data.factor)}</div></details>`;
  if (kind === 'source')
    fields =
      field('sourceUrl', rw('Primary source URL', 'Адрес первоисточника'), data.sourceUrl, 'url') +
      field('sourceVersion', rw('Paper / repository version', 'Версия статьи / репозитория'), data.sourceVersion) +
      select('readDepth', rw('Reading depth', 'Глубина чтения'), data.readDepth, [
        ['not_read', rw('Not read', 'Не прочитано')],
        ['abstract', rw('Abstract only', 'Только аннотация')],
        ['full', rw('Full text', 'Полный текст')],
        ['supplement', rw('Text and supplement', 'Текст и дополнения')],
      ]) +
      field('license', rw('License / rights', 'Лицензия / права'), data.license);
  if (kind === 'dataset')
    fields =
      field('sourceVersion', rw('Dataset version label', 'Обозначение версии датасета'), data.sourceVersion) +
      field('split', rw('Split rule / manifest ID', 'Правило split / ID manifest'), data.split) +
      field('license', rw('License / rights', 'Лицензия / права'), data.license) +
      json('manifest', rw('Dataset manifest (JSON)', 'Manifest датасета (JSON)'), m.rawManifest);
  if (kind === 'protocol')
    fields =
      field('split', rw('Evaluation split', 'Разбиение оценки'), data.split) +
      field('evaluationResolution', rw('Evaluation resolution', 'Разрешение оценки'), data.evaluationResolution) +
      json('config', rw('Metric definitions and evaluation settings (JSON)', 'Определения метрик и настройки оценки (JSON)'), m.rawConfig) +
      `<p class="hint">${rw('List the metrics a run should capture in the JSON field.', 'Перечислите в JSON метрики, которые нужно собрать при запуске.')} <code>{"metrics":["ssim",{"key":"frame_time_p50","unit":"ms"}]}</code></p>`;
  if (kind === 'run') {
    const profile = select(
      'profile',
      rw('Run profile', 'Профиль запуска'),
      data.profile,
      RESEARCH_PROFILES.map(id => [id, researchProfile(id)]),
    );
    const weights = researchProfileRequiresWeights(data.profile) || data.weightsRevision;
    const seed = researchProfileRequiresSeed(data.profile) || data.seed != null;
    fields = `<section class="research-plan-section"><h3>${rw('Plan', 'План')}</h3>${references('experiment', 'experimentId', rw('Experiment', 'Эксперимент'))}${profile}</section><section class="research-plan-section"><h3>${rw('Inputs', 'Входы')}</h3>${references('dataset', 'datasetId', rw('Dataset version', 'Версия датасета'))}${references('protocol', 'protocolId', rw('Evaluation protocol', 'Протокол оценки'))}${field('codeRevision', rw('Code commit or release', 'Коммит или версия кода'), data.codeRevision)}${field('hardware', rw('Hardware and environment', 'Оборудование и среда'), typeof data.hardware === 'string' ? data.hardware : '')}${weights ? field('weightsRevision', rw('Weights revision or SHA-256', 'Версия или SHA-256 весов'), data.weightsRevision) : ''}${seed ? field('seed', rw('Random seed', 'Начальное число генератора (seed)'), data.seed, 'number') : ''}</section><details ${researchDisclosure(m, 'configuration')}><summary>${rw('Advanced configuration', 'Дополнительная конфигурация')}</summary><div class="research-form-section">${json('config', rw('Configuration (JSON)', 'Конфигурация (JSON)'), m.rawConfig)}</div></details>`;
  }
  if (kind === 'run' && m.original && data.state !== 'planned') fields = `<fieldset disabled>${fields}</fieldset>`;
  if (['failed', 'cancelled'].includes(m.nextState || data.state))
    fields += field('reason', rw('Why did this run stop?', 'Почему остановлен запуск?'), data.reason);
  if (m.nextState)
    fields = `<p role="status">${rw('Save to change the state to', 'Сохранение изменит состояние на')}: ${esc(researchState(m.nextState))}</p>` + fields;
  if (kind === 'review')
    fields =
      field('periodFrom', rw('Reporting period starts', 'Начало отчётного периода'), data.periodFrom, 'date') +
      field('periodTo', rw('Period ends, exclusive', 'Конец периода, не включительно'), data.periodTo, 'date') +
      field('timeZone', rw('Report time zone', 'Часовой пояс отчёта'), data.timeZone) +
      select('coverage', rw('Actual coverage', 'Фактический охват'), data.coverage, [
        ['not_run', rw('Not checked', 'Не проверено')],
        ['partial', rw('Partial', 'Частичный')],
        ['complete', rw('Complete for declared sources', 'Полный по заявленным источникам')],
        ['blocked', rw('Blocked', 'Проверка заблокирована')],
      ]);
  if (kind === 'article' || kind === 'handoff')
    fields =
      references('experiment', 'experimentId', rw('Related experiment', 'Связанный эксперимент')) +
      field('nextStep', rw('Next action', 'Следующий шаг'), data.nextStep);
  if (kind === 'run') {
    if (data.state === 'planned' && data.protocolId && !data.protocolVersion)
      fields += `<button class="btn btn-secondary" data-a="researchProtocolMetrics" ${m.protocolMetricRequest?.protocolId === data.protocolId ? 'disabled' : ''}>${m.protocolMetricRequest?.protocolId === data.protocolId ? rw('Loading metrics…', 'Загружаем метрики…') : rw('Add metrics from protocol', 'Добавить метрики из протокола')}</button>${m.protocolMetricMessage ? `<p class="hint" role="status">${esc(m.protocolMetricMessage)}</p>` : ''}`;
    fields += researchMetricsForm(m);
  }
  if (kind === 'run' && (data.datasetVersion || data.protocolVersion))
    fields += `<p class="hint">${rw('Inherited input revisions', 'Унаследованные редакции входов')}: dataset v${esc(data.datasetVersion?.revision || '?')} · protocol v${esc(data.protocolVersion?.revision || '?')}</p>${data.state === 'planned' ? `<button class="btn btn-secondary" data-a="researchLatestInputs">${rw('Use latest input revisions instead', 'Вместо этого взять последние редакции входов')}</button>` : ''}`;
  if (['experiment', 'article', 'handoff', 'run'].includes(kind))
    fields += `<details ${researchDisclosure(m, 'details:' + kind)}><summary>${rw('Conclusion and decision', 'Вывод и решение')}</summary><div class="research-form-section">${field('conclusion', rw('Conclusion and limitations', 'Вывод и ограничения'), data.conclusion)}${field('decision', rw('Decision and basis', 'Решение и основание'), data.decision)}</div></details>`;
  const referenceStatus = {
    loading: rw('Loading linked records…', 'Загружаем связанные записи…'),
    error: rw('Could not load linked records. Try the search again.', 'Не удалось загрузить связанные записи. Повторите поиск.'),
    empty: rw(
      'No linked records match. Clear the search to show recent records.',
      'Связанные записи не найдены. Очистите запрос, чтобы увидеть недавние записи.',
    ),
    ready: m.referenceQuery?.trim() ? `${rw('Records available in the fields above', 'Записей доступно в полях выше')} · ${m.references?.length || 0}` : '',
  }[m.referenceStatus];
  const referenceSearch =
    ['run', 'article', 'handoff'].includes(kind) && (m.referenceStatus !== 'ready' || m.referenceQuery || m.references?.length >= 100)
      ? `${referenceStatus ? `<p class="hint" role="status">${esc(referenceStatus)}</p>` : ''}<details ${researchDisclosure(m, 'references')}><summary>${rw('Find linked records', 'Найти связанные записи')}</summary><div class="research-form-section"><label class="field">${rw('Record title', 'Название записи')}<input class="input" type="search" data-in="researchReferenceQuery" value="${esc(m.referenceQuery || '')}" maxlength="200"></label><button class="btn btn-secondary" data-a="researchFindReferences">${rw('Find related records', 'Найти связанные записи')}</button></div></details>`
      : '';
  const reviewer = select(
    'reviewerId',
    rw('Reviewer, optional', 'Рецензент, необязательно'),
    data.reviewerId,
    (m.reviewers || []).map(member => [member.id, member.name]),
  );
  const notes = `<label class="field">${rw('Notes', 'Описание')}<textarea class="textarea" rows="6" data-in="researchField" data-field="body" maxlength="64000">${esc(record.body || '')}</textarea></label>`;
  const additionalNotes =
    kind === 'experiment'
      ? `<details ${researchDisclosure(m, 'experiment-notes')}><summary>${rw('Description', 'Описание')}</summary><div class="research-form-section">${notes}</div></details>`
      : notes;
  const amendment =
    m.original && kind === 'run' && ['completed', 'failed', 'cancelled'].includes(data.state)
      ? field('amendment', rw('Reason for this correction', 'Причина этого исправления'), data.amendment)
      : '';
  const tags = `<label class="field">${rw('Tags, separated by commas', 'Теги через запятую')}<input class="input" data-in="researchTags" value="${esc(m.rawTags ?? (record.tags || []).join(', '))}" maxlength="2400"></label>`;
  return `${field('title', rw('Title (required)', 'Название (обязательно)'), record.title)}${template}${kind === 'observation' ? notes : ''}${fields}${referenceSearch}${kind !== 'observation' ? additionalNotes : ''}${tags}${amendment}${researchEvidenceForm(m)}<details ${researchDisclosure(m, 'reviewer')}><summary>${rw('Review', 'Проверка')}</summary><div class="research-form-section">${reviewer}</div></details>`;
}
