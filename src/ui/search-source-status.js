import { isRussian, t } from '../core/i18n.js';
import { A } from '../actions/actions.js';
import { S } from '../core/store.js';
import { retrySearchSource } from '../core/search.js';
import { workspaceSyncIsClean } from '../core/workspace-sync.js';
import { render } from '../shell/render.js';
import { esc } from '../core/utils.js';
import { toast } from './toast.js';
const sources = [
  ['files', 'fileStatus', 'Files'],
  ['knowledge', 'knowledgeStatus', 'Knowledge base'],
  ['whiteboards', 'whiteboardStatus', 'Whiteboards'],
  ['research', 'researchStatus', 'Research records'],
];
export const sourceSearchIncomplete = (result, scope = 'all') => sources.some(([key, status]) => result[status] && (scope === 'all' || scope === key));
export function sourceSearchStatus(result, scope = 'all') {
  return sources
    .filter(([key, status]) => result[status] && (scope === 'all' || scope === key))
    .map(([key, status, label]) => {
      const value = result[status],
        ru = isRussian();
      const text =
        key === 'research' && value === 'local'
          ? ru
            ? 'Для поиска по исследованиям подключитесь к сети.'
            : 'Connect to the internet to search research records.'
          : value === 'too-long'
            ? ru
              ? 'Сократите запрос до 500 символов для поиска по исследованиям.'
              : 'Shorten your query to 500 characters to search research records.'
            : key === 'files' && result.fileErrorCode === 'INVALID_SEARCH'
              ? ru
                ? 'Для поиска файлов используйте не более 500 символов.'
                : 'Use up to 500 characters for file search.'
              : value === 'error'
                ? ru
                  ? 'Поиск недоступен. Обновите данные и повторите.'
                  : 'Search unavailable. Refresh data and retry.'
                : value === 'local'
                  ? ru
                    ? 'Поиск только в загруженных материалах.'
                    : 'Search covers downloaded materials only.'
                  : ru
                    ? 'Поиск в полном каталоге…'
                    : 'Searching the complete catalog…';
      return `<p class="hint search-result-status" role="${value === 'error' ? 'alert' : 'status'}" translate="no"><strong>${esc(t(label))}</strong> · ${text}${value === 'error' ? ` <button class="btn btn-ghost btn-sm" data-a="retryRemoteSearchSources" data-source="${key}" data-consumer="${result.consumer === 'palette' ? 'palette' : 'page'}" data-conflict="${result[status.replace('Status', 'ErrorCode')] === 'REVISION_CONFLICT'}">${ru ? 'Повторить поиск' : 'Retry search'} · ${esc(t(label))}</button>` : ''}</p>`;
    })
    .join('');
}
A.retryRemoteSearchSources = async ({ dataset: { consumer, source, conflict } }) => {
  try {
    if (conflict === 'true' && workspaceSyncIsClean(S.data)) await (await import('../core/bootstrap.js')).refreshWorkspaceFromServer({ force: true });
  } catch {
    toast(isRussian() ? 'Не удалось обновить данные. Проверьте соединение.' : 'Unable to refresh data. Check your connection.', { kind: 'err' });
  }
  retrySearchSource(consumer, source);
  render();
};
