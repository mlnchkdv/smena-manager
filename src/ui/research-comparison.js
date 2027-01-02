import { esc } from '../core/utils.js';
import { rw, researchState } from './research-copy.js';
import { compareResearchRuns } from '../shared/research-comparison.js';

const reason = code =>
  ({
    scope: rw('Different projects', 'Разные проекты'),
    state: rw('Both runs must be completed', 'Оба запуска должны быть выполнены'),
    profile: rw('Different profiles', 'Разные профили'),
    experimentId: rw('Different experiments', 'Разные эксперименты'),
    datasetVersion: rw('Dataset versions differ', 'Версии датасета различаются'),
    protocolVersion: rw('Protocol versions differ', 'Версии протокола различаются'),
    conditions: rw('Evaluation conditions differ', 'Условия оценки различаются'),
    missing: rw('Measurement missing', 'Нет измерения'),
    sample: rw('Sample count differs', 'Разное число образцов'),
    author: rw('Author claim: kept separate', 'Утверждение автора: отдельно'),
    hardware: rw('Different hardware', 'Разное оборудование'),
  })[code] || code;
const number = value => new Intl.NumberFormat(rw('en', 'ru'), { maximumSignificantDigits: 8 }).format(value);
const value = metric => (metric?.status === 'measured' ? esc(number(metric.value) + ' ' + metric.unit) : esc(metric?.reason || rw('Missing', 'Нет данных')));
const configValue = value => esc(value == null ? '—' : typeof value === 'string' ? value : JSON.stringify(value));

function comparisonReason(code, base, candidate) {
  if (!['datasetVersion', 'protocolVersion'].includes(code)) return reason(code);
  const missing = [base, candidate].filter(run => !run.data[code]?.ref?.sha256);
  if (!missing.length) return reason(code);
  const label = code === 'datasetVersion' ? rw('Dataset version', 'Версия датасета') : rw('Protocol version', 'Версия протокола');
  return `${label} · ${missing.every(run => run.data.state === 'planned') ? rw('Recorded when the run starts', 'Будет зафиксирована при запуске') : rw('Version was not recorded', 'Версия не зафиксирована')}`;
}

export function researchComparisonHtml(m) {
  const [base, ...candidates] = m.ids.map(id => m.records.get(id));
  const loading = m.loadingRows || (m.rows === null && !m.error) || m.ids.some(id => m.requests.has(id));
  const options = (m.rows || [])
    .map(row => {
      const index = m.ids.indexOf(row.id);
      const eligible = row.state === 'completed';
      return `<div class="research-compare-row"><button class="btn btn-secondary research-compare-option" data-a="researchPickCompare" data-id="${esc(row.id)}" aria-pressed="${index !== -1}" ${!eligible || (index === -1 && m.ids.length === 4) ? 'disabled' : ''}>${index === -1 ? '' : `<span class="badge">${index === 0 ? rw('A · Baseline', 'A · Базовый') : String.fromCharCode(65 + index)}</span>`}<span class="research-compare-title" translate="no">${esc(row.title)}</span><small>${esc(researchState(row.state))}</small></button>${index > 0 ? `<button class="btn btn-ghost research-compare-baseline" data-a="researchSetCompareBaseline" data-id="${esc(row.id)}">${rw('Use as baseline', 'Сделать базовым')}</button>` : ''}</div>`;
    })
    .join('');
  const breakdown = !base
    ? ''
    : candidates
        .map((candidate, index) => {
          if (!candidate) return '';
          const comparison = compareResearchRuns(base, candidate);
          const reasons = comparison.reasons.map(code => comparisonReason(code, base, candidate));
          return `<section class="research-comparison-result"><h3>A · ${esc(base.title)} → ${String.fromCharCode(66 + index)} · ${esc(candidate.title)}</h3><p>${comparison.compatible ? rw('Same evaluation conditions', 'Одинаковые условия оценки') : reasons.map(esc).join(' · ')}</p>${comparison.metrics.map(metric => `<dl class="research-properties"><div><dt>${esc(metric.key)} · ${esc(metric.scope || '')}</dt><dd>${value(metric.before)} → ${value(metric.after)}<br>${metric.comparable ? rw('Difference', 'Разница') + ' · ' + esc(number(metric.delta) + ' ' + metric.unit) : esc(reason(metric.reason))}</dd></div></dl>`).join('')}${comparison.configDiff.length ? `<details><summary>${rw('Configuration differences', 'Различия конфигурации')} · ${comparison.configDiff.length}</summary><dl class="research-properties">${comparison.configDiff.map(diff => `<div><dt><code>${esc(diff.key)}</code></dt><dd>${configValue(diff.before)} → ${configValue(diff.after)}</dd></div>`).join('')}</dl></details>` : ''}</section>`;
        })
        .join('');
  const guidance = m.ids.length
    ? rw('Choose up to three more completed runs.', 'Выберите до трёх завершённых запусков для сравнения.')
    : rw('Choose a completed run as the baseline.', 'Выберите завершённый запуск как базовый.');
  return `<div class="modal-b research-form" translate="no"><p>${guidance}</p>${breakdown}
${m.canDecide && m.ids.length >= 2 && m.ids.every(id => m.records.has(id)) ? `<details ${m.decisionOpen ? 'open' : ''}><summary>${rw('Record team decision', 'Зафиксировать решение команды')}</summary><form data-submit="researchDecision"><label class="field">${rw('Decision', 'Решение')}<select class="select" name="choice" required><option value="">—</option><option value="accept">${rw('Accept', 'Принять')}</option><option value="repeat">${rw('Repeat', 'Повторить')}</option><option value="reject">${rw('Reject', 'Отклонить')}</option></select></label><label class="field">${rw('Owner', 'Ответственный')}<select name="owner" class="select" required>${m.owners.map(o => `<option value="${esc(o.id)}">${esc(o.name)}</option>`).join('')}</select></label><label class="field">${rw('Reason and evidence', 'Основание и доказательства')}<textarea name="reason" class="textarea" required maxlength="2000"></textarea></label><p class="hint">${rw('Review the frozen comparison before saving it in the journal.', 'Проверьте снимок сравнения перед сохранением в журнале.')}</p><button class="btn btn-primary">${rw('Review decision', 'Проверить решение')}</button></form></details>` : ''}${options ? `<div class="research-compare-options" role="group" aria-label="${rw('Runs to compare', 'Запуски для сравнения')}">${options}</div>` : ''}${m.loaded < m.total ? `<button class="btn btn-secondary" data-a="researchMoreCompare" ${m.loadingRows ? 'disabled' : ''}>${rw('More runs', 'Ещё запуски')}</button>` : ''}${m.error ? `<div role="alert">${esc(m.error)} <button class="btn btn-secondary" data-a="researchRetryCompare">${rw('Retry', 'Повторить')}</button></div>` : ''}${loading ? `<p role="status">${rw('Loading runs…', 'Загружаем запуски…')}</p>` : ''}</div><div class="modal-f"><button class="btn btn-secondary" data-a="closeModal">${rw('Close', 'Закрыть')}</button></div>`;
}
