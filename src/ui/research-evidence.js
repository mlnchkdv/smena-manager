import { esc } from '../core/utils.js';
import { rw } from './research-copy.js';
import { disclosureAttributes } from './disclosure.js';

export const researchDisclosure = (model, key) =>
  disclosureAttributes('research:' + (model.project || model.projectId) + ':' + (model.record?.id || model.draftId || model.id || 'draft') + ':' + key);

export function researchEvidenceForm(m) {
  const selected = m.record.data.artifacts || [];
  const completing = m.nextState === 'completed';
  const heading = `${rw('Files and evidence', 'Файлы и доказательства')} · ${selected.length}`;
  const upload = completing
    ? `<label class="field">${rw('Upload evidence to this project', 'Загрузить файл-основание в проект')}<input type="file" class="input" data-in="researchUploadEvidence" multiple ${m.evidenceUploading ? 'disabled' : ''}></label>${m.evidenceUploading ? `<p role="status">${rw('Waiting for the upload to finish…', 'Ждём завершения загрузки…')}</p>` : ''}`
    : '';
  return `${completing ? `<section class="research-completion-evidence"><h3>${heading}</h3>` : `<details ${researchDisclosure(m, 'evidence')}><summary>${heading}</summary>`}<div class="research-form-section">${upload}<label class="field">${rw('Find a file in this project', 'Найти файл в этом проекте')}<input class="input" data-in="researchFileQuery" value="${esc(m.fileQuery || '')}" maxlength="200"></label><button class="btn btn-secondary" data-a="researchFindFiles" ${m.filesLoading ? 'disabled' : ''}>${rw('Find files', 'Найти файлы')}</button>${selected.map(item => `<button class="btn btn-ghost" data-a="researchAttachFile" data-id="${esc(item.fileId)}">${esc(item.name || item.fileId)} · ${rw('Remove link', 'Убрать связь')}</button>`).join('')}${m.filesLoading ? `<p role="status">${rw('Finding files…', 'Ищем файлы…')}</p>` : ''}${(m.files || []).map(file => `<button class="btn btn-secondary" data-a="researchAttachFile" data-id="${esc(file.id)}" aria-pressed="${selected.some(item => item.fileId === file.id)}">${esc(file.name)} · ${file.bytes} B${selected.some(item => item.fileId === file.id) ? ' ✓' : ''}</button>`).join('')}${m.files && !m.files.length ? `<p role="status">${rw('No matching files in this project.', 'Подходящих файлов в проекте нет.')}</p>` : ''}</div>${completing ? '</section>' : '</details>'}`;
}
export function researchEvidenceHtml(record) {
  const items = record.data.artifacts || [];
  if (!items.length) return '';
  const slug = location.pathname.split('/')[1];
  return `<details class="research-technical" ${researchDisclosure(record, 'evidence')}><summary>${rw('Files and evidence', 'Файлы и доказательства')} · ${items.length}</summary><ul>${items.map(item => `<li><a href="/${encodeURIComponent(slug)}/file/${encodeURIComponent(item.fileId)}" data-a="previewFile" data-id="${esc(item.fileId)}">${esc(item.name || item.fileId)}</a> · ${item.bytes} B<small class="hint">${item.sha256 ? ` SHA-256: ${esc(item.sha256)}` : rw(' · Checksum unavailable', ' · Контрольная сумма недоступна')}</small></li>`).join('')}</ul></details>`;
}
