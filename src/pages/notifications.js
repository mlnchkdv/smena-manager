/* ---------- NOTIFICATIONS ---------- */
import { ago, dayBucket, esc } from '../core/utils.js';
import { ic } from '../core/icons.js';
import { S, myNotifications, proj, task } from '../core/store.js';
import { empty } from '../ui/helpers.js';
import { notifIcon, notifText, notifSnippet } from './inbox.js';
import { notificationReadButton, signInGroup } from '../ui/notification-controls.js';
import { segmentedControl } from '../ui/segmented-control.js';
import { inboxEventGroups } from '../shared/inbox-groups.js';
import { disclosureAttributes } from '../ui/disclosure.js';
import { notificationModes, notificationWorkflow } from '../ui/notification-workflow.js';
import { isRussian, t as tr } from '../core/i18n.js';

function notificationRow(n) {
  const t = n.task ? task(n.task) : null;
  const p = n.project ? proj(n.project) : t ? proj(t.project) : null;
  const contextId = `notification-${esc(n.id)}`;
  return `<div class="nrow notification-item ${n.read ? '' : 'unread'}"><button type="button" class="notification-open" data-a="openNotif" data-id="${esc(n.id)}">
    ${notifIcon(n)}<span class="grow notification-copy"><span class="notification-title" id="${contextId}">${notifText(n)}</span><span class="notification-snippet muted trunc" translate="no">${notifSnippet(n)}</span><span class="notification-meta faint">${p ? `<span translate="no">${esc(p.name)}</span> · ` : ''}${ago(n.at)}</span></span>
    ${n.read ? '' : '<span role="img" class="notification-unread-dot" aria-label="Unread"></span>'}
    </button>${notificationReadButton(n, contextId)}</div>`;
}

export function pageNotifications() {
  const f = S.ui.notifFilter;
  let ns = myNotifications()
    .slice()
    .sort((a, b) => b.at - a.at);
  const unread = ns.filter(n => !n.read).length;
  const read = ns.length - unread;
  if (f === 'unread') ns = ns.filter(n => !n.read);
  const buckets = {};
  inboxEventGroups(ns).forEach(group => (buckets[dayBucket(group.notification.at)] ||= []).push(group));
  return `<div class="page notifications-page layout-reading ${!unread && !read ? 'without-events' : ''}">${notificationModes(false)}
    <div class="ph compact-page-head"><div><div class="notification-heading"><h1 class="row" style="gap:10px"><span translate="no">${isRussian() ? 'Уведомления' : 'Notifications'}</span> ${unread ? `<span class="badge accent"><span class="sr">${esc(tr('Unread'))}: </span>${unread}</span>` : ''}</h1>${notificationWorkflow('notifications')}</div><p class="page-description" translate="no">${isRussian() ? 'Обзор событий. Для ответов на комментарии откройте «Входящие».' : 'Event overview. Open Inbox to reply to comments.'}</p></div>
      <div class="acts">${segmentedControl({
        label: 'Notification filter',
        key: 'notifFilter',
        value: f,
        items: [
          ['all', 'All', unread + read],
          ['unread', 'Unread', unread, isRussian() ? 'Новые' : 'Unread'],
        ],
      })}
      <details class="ui-menu notification-actions"><summary class="ibtn" aria-label="Notification actions" title="Notification actions">${ic('ellipsis', 16)}</summary><div><button class="btn btn-ghost" data-a="markAllRead" ${unread ? '' : 'disabled'}>${ic('check-check', 14)}Mark all as read</button>
      <button class="btn btn-ghost" data-a="clearReadNotifications" ${read ? '' : 'disabled'}>${ic('trash-2', 14)}Clear read</button></div></details>
      <button class="ibtn" data-a="go" data-r="settings" data-sec="notif-mentions" data-tip="Notification preferences" aria-label="Notification preferences">${ic('settings-2', 16)}</button></div></div>
    ${
      ns.length
        ? Object.entries(buckets)
            .map(
              ([b, list]) =>
                `<div class="day-h">${b}</div><div class="panel" style="overflow:hidden">${list
                  .map(({ notification, earlier, signIn }) =>
                    signIn && earlier.length
                      ? signInGroup(notification, earlier, notificationRow)
                      : `${notificationRow(notification)}${earlier.length ? `<details class="notification-system-history" ${disclosureAttributes(`notification-history:${notification.id}`)}><summary><span>Earlier system events</span><span class="num">${earlier.length}</span></summary>${earlier.map(notificationRow).join('')}</details>` : ''}`,
                  )
                  .join('')}</div>`,
            )
            .join('')
        : `<div class="panel">${empty('bell-off', read ? "You're all caught up." : isRussian() ? 'История пока пуста' : 'No notifications yet', read ? "No unread notifications. We'll let you know when something needs you." : isRussian() ? 'Здесь появятся новые и прочитанные уведомления.' : 'New and read notifications will appear here.', f === 'unread' && read ? `<button class="btn btn-secondary btn-sm" data-a="set" data-k="notifFilter" data-v="all">Show all</button>` : `<button class="btn btn-secondary btn-sm" data-a="go" data-r="settings" data-sec="notif-mentions">Notification preferences</button>`)}</div>`
    }
  </div>`;
}
