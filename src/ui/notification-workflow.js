import { A } from '../actions/actions.js';
import { S } from '../core/store.js';
A.notificationRequests = () => {
  Object.assign(S.ui, { inboxCat: 'actionable', inboxQuery: '', inboxUnread: false, inboxSel: null });
  A.go({ dataset: { r: 'inbox' } });
};
A.notificationEvents = () => {
  S.ui.notifFilter = 'all';
  A.go({ dataset: { r: 'notifications' } });
};
export function notificationModes(requests) {
  return `<div class="seg event-modes" role="group" translate="no" aria-label="${isRussian() ? 'Центр событий' : 'Event center'}"><button data-a="notificationRequests" class="${requests ? 'on' : ''}" aria-pressed="${requests}">${isRussian() ? 'Обращения' : 'Requests'}</button><button data-a="notificationEvents" class="${!requests ? 'on' : ''}" aria-pressed="${!requests}">${isRussian() ? 'Все события' : 'All events'}</button></div>`;
}
import { pageIntroduction } from './page-introduction.js';
import { isRussian } from '../core/i18n.js';
export function notificationWorkflow(view) {
  const text = isRussian()
    ? 'Во «Входящих» разбирайте обращения и отвечайте на комментарии. В «Уведомлениях» просматривайте историю событий. Статус прочтения общий для обоих представлений.'
    : 'Use Inbox to handle requests and reply to comments. Use Notifications to review event history. Read status is shared between both views.';
  return pageIntroduction(
    `<span translate="no">${text}</span> <button class="btn btn-ghost btn-sm" data-a="go" data-r="${view === 'inbox' ? 'notifications' : 'inbox'}" translate="no">${isRussian() ? (view === 'inbox' ? 'Открыть уведомления' : 'Открыть входящие') : view === 'inbox' ? 'Open notifications' : 'Open inbox'}</button>`,
  );
}
