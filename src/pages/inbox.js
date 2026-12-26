/* ---------- INBOX ---------- */
import { deviceDraft } from '../core/device-drafts.js';
import { MOD, ago, fmtTimestamp, esc } from '../core/utils.js';
import { ic } from '../core/icons.js';
import { S, commentsOf, mem, myNotification, myNotifications, pColor, proj, task } from '../core/store.js';
import { av, empty, fmtComment } from '../ui/helpers.js';
import { cellAssignee, cellDue, cellPrio, cellStatus } from '../components/task-list.js';
import { commentHtml, mentionPicker } from '../overlays/drawer-content.js';
import { isRussian, t as tr } from '../core/i18n.js';
import { searchTerms } from '../shared/search-query.js';
import { notificationAction, notificationSnippet } from '../shared/notification-copy.js';
import { systemIncidentBadge, systemIncidentDetails } from '../ui/system-incident.js';
import { inboxConversation } from '../shared/inbox-conversation.js';
import { inboxEventGroups } from '../shared/inbox-groups.js';
import { readLayoutPreference, writeLayoutPreference } from '../core/view-layout-preferences.js';
import { A, IN } from '../actions/actions.js';
IN.inboxCategory = el => A.set({ dataset: { k: 'inboxCat', v: el.value } });
import { render } from '../shell/render.js';
import { notificationReadButton, signInGroup } from '../ui/notification-controls.js';
import { notificationModes, notificationWorkflow } from '../ui/notification-workflow.js';
import { segmentedControl } from '../ui/segmented-control.js';
import { inboxCategoryMatches } from '../shared/notification-workflow.js';

IN.inboxQuery = el => {
  S.ui.inboxQuery = el.value.slice(0, 500);
  render();
};
A.clearInboxQuery = () => {
  S.ui.inboxQuery = '';
  render();
  document.querySelector('[data-in="inboxQuery"]')?.focus();
};
A.toggleInboxPreview = () => {
  writeLayoutPreference('inboxPreview', !readLayoutPreference('inboxPreview', true));
  render();
};

A.inboxHistory = el => {
  const n = myNotification(S.ui.inboxSel);
  if (!n || !task(n.task)) return;
  S.ui.inboxWindow = { id: n.id, start: Number(el.dataset.start), end: Number(el.dataset.end) };
  render();
};
export function pageInbox() {
  const cats = [
    ['all', 'All'],
    ['actionable', isRussian() ? 'Обращения' : 'Requests'],
    ['mention', 'Mentions'],
    ['assign', 'Assignments'],
    ['comment', 'Comments'],
    ['due', 'Due dates'],
    ['update', 'Updates'],
    ['security', 'Security'],
    ['system', 'System status'],
  ];
  const cat = S.ui.inboxCat;
  let ns = myNotifications()
    .slice()
    .sort((a, b) => b.at - a.at);
  const hasEvents = ns.length > 0;
  const count = k => ns.filter(n => inboxCategoryMatches(n, k) && !n.read).length;
  ns = ns.filter(n => inboxCategoryMatches(n, cat));
  const total = ns.length;
  const unread = ns.filter(n => !n.read).length;
  if (S.ui.inboxUnread) ns = ns.filter(n => !n.read);
  const query = (S.ui.inboxQuery || '').trim();
  const terms = searchTerms(query).slice(0, 16);
  if (terms.length)
    ns = ns.filter(n => {
      const target = n.task ? task(n.task) : null;
      const project = proj(n.project || target?.project);
      const haystack = [
        mem(n.by)?.name,
        target?.title,
        target?.key,
        project?.name,
        notificationSnippet(n, isRussian() ? 'ru' : 'en'),
        tr(notificationAction(n, isRussian() ? 'ru' : 'en')),
        tr(cats.find(([type]) => type === n.type)?.[1] || ''),
        n.type,
      ]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase();
      return terms.every(term => haystack.includes(term));
    });
  const sel = ns.some(n => n.id === S.ui.inboxSel) ? myNotification(S.ui.inboxSel) : null;
  const preview = readLayoutPreference('inboxPreview', true);
  const narrow = innerWidth <= 900 || (document.querySelector('.main')?.clientWidth || innerWidth - (S.ui.collapsed ? 56 : 252)) < 760;
  return `<div class="page flush">
    <div class="inbox-grid ${narrow ? 'inbox-narrow' : ''} ${sel ? 'has-selection' : ''} ${preview ? '' : 'preview-hidden'}">
      <div class="inbox-feed ${!hasEvents && !query ? 'without-events' : ''}" ${narrow && sel ? 'inert' : ''} style="border-right:1px solid var(--border);display:flex;flex-direction:column;min-height:0">
        ${notificationModes(true)}<div class="inbox-heading"><h1>Inbox</h1>${notificationWorkflow('inbox')}<div class="inbox-heading-actions">
          ${segmentedControl({
            label: tr('Notification filter'),
            key: 'inboxUnread',
            action: 'toggleUnreadOnly',
            value: S.ui.inboxUnread ? 'unread' : 'all',
            items: [
              ['all', 'All', total],
              ['unread', 'Unread', unread],
            ],
          })}
          <button class="ibtn ibtn-sm" data-a="toggleInboxPreview" aria-label="Preview pane" title="Preview pane" aria-pressed="${preview}">${ic(preview ? 'panel-right-close' : 'panel-right-open', 15)}</button><button class="ibtn ibtn-sm" data-a="markAllRead" data-tip="Mark all as read" aria-label="Mark all as read">${ic('check-check', 15)}</button></div></div>
        <div class="inbox-search inwrap">${ic('search', 14)}<input class="input" data-in="inboxQuery" aria-label="${isRussian() ? 'Поиск во входящих' : 'Search inbox'}" placeholder="${isRussian() ? 'Поиск событий' : 'Search events'}" value="${esc(S.ui.inboxQuery || '')}">${query ? `<button class="ibtn" data-a="clearInboxQuery" aria-label="Clear search">${ic('x', 14)}</button>` : ''}</div><div class="inbox-category-picker"><select class="select" data-in="inboxCategory" aria-label="Inbox category">${cats.map(([k, n]) => `<option value="${k}" ${cat === k ? 'selected' : ''}>${tr(n)}${count(k) ? ` · ${count(k)}` : ''}</option>`).join('')}</select></div><div class="tabs inbox-tabs" role="tablist" aria-label="Inbox categories">${cats.map(([k, n]) => `<button role="tab" class="tab ${cat === k ? 'on' : ''}" data-a="set" data-k="inboxCat" data-v="${k}">${n}${count(k) ? `<span class="cnt">${count(k)}</span>` : ''}</button>`).join('')}</div>
        <div class="inbox-list" data-keep="inbox-list">
          ${
            ns.length
              ? inboxEventGroups(ns)
                  .map(({ notification, earlier, securityHistory, signIn }) =>
                    signIn && earlier.length
                      ? signInGroup(notification, earlier, n => inboxItem(n, sel?.id === n.id), sel?.id)
                      : securityHistory
                        ? `<details class="inbox-system-history" ${[notification, ...earlier].some(n => sel?.id === n.id) ? 'open' : ''}><summary>${isRussian() ? 'Прочитанная история входов' : 'Read sign-in history'} · ${earlier.length + 1}</summary>${[notification, ...earlier].map(n => inboxItem(n, sel?.id === n.id)).join('')}</details>`
                        : inboxItem(notification, sel?.id === notification.id) +
                          (earlier.length
                            ? `<details class="inbox-system-history" ${earlier.some(n => sel?.id === n.id) ? 'open' : ''}><summary><span>Earlier system events</span> · ${earlier.length}${earlier.some(n => !n.read) ? ' · <span>Unread</span>' : ''}</summary>${earlier.map(n => inboxItem(n, sel?.id === n.id)).join('')}</details>`
                            : ''),
                  )
                  .join('')
              : empty(
                  'inbox',
                  query ? 'No results found' : "You're all caught up.",
                  query
                    ? 'Try another category or a broader search term.'
                    : S.ui.inboxUnread
                      ? 'No unread notifications in this category.'
                      : 'New mentions, assignments, and comments will show up here.',
                  !hasEvents && !query
                    ? '<button class="btn btn-secondary btn-sm" data-a="go" data-r="settings" data-sec="notif-mentions">Notification preferences</button>'
                    : '',
                  'sm',
                )
          }
        </div>
      </div>
      <div class="inbox-prev" ${narrow && sel ? `role="dialog" aria-modal="true" aria-label="${tr('Conversation')}" tabindex="-1"` : ''}>${sel ? inboxPreview(sel) : `<div class="fullstate"><div class="box"><div class="empty-state" style="padding:0"><div class="glyph">${ic('mail-open', 20)}</div><h2 class="es-h">Select a notification</h2><p>Read the conversation and reply without leaving your inbox.</p></div></div></div>`}</div>
    </div>
  </div>`;
}
export function notifText(n) {
  const t = n.task ? task(n.task) : null;
  const p = n.project ? proj(n.project) : t ? proj(t.project) : null;
  const who = n.by ? `<b style="font-weight:600" translate="no">${esc(mem(n.by)?.name)}</b>` : '';
  const action = tr(notificationAction(n, isRussian() ? 'ru' : 'en'));
  if (!n.by && p && !t) return `<b style="font-weight:600">${esc(action)}</b>`;
  if (!n.by && t) return `<b style="font-weight:600" translate="no">${esc(t.title)}</b> <span class="muted">${esc(action)}</span>`;
  return `${who} <span class="muted">${esc(action)}</span> ${t ? `<b style="font-weight:500" translate="no">${esc(t.title)}</b>` : ''}${systemIncidentBadge(n)}`;
}
export const notifSnippet = n => fmtComment(notificationSnippet(n, isRussian() ? 'ru' : 'en'));
export function notifIcon(n) {
  if (n.by) return av(n.by, 'md', false, true);
  const i =
    n.type === 'security'
      ? 'shield-alert'
      : n.type === 'system'
        ? n.incident?.state === 'resolved'
          ? 'circle-check'
          : 'triangle-alert'
        : n.type === 'due'
          ? 'clock-alert'
          : n.type === 'update' && n.project
            ? 'triangle-alert'
            : 'clock';
  return `<span class="av md" style="--c:${n.incident?.state === 'resolved' ? 'var(--green)' : n.project ? 'var(--red)' : 'var(--amber)'}">${ic(i, 13)}</span>`;
}
export function inboxItem(n, on) {
  const t = n.task ? task(n.task) : null;
  const p = n.project ? proj(n.project) : t ? proj(t.project) : null;
  const typeIc = {
    mention: 'at-sign',
    assign: 'user-plus',
    comment: 'message-square',
    due: 'clock-alert',
    update: 'refresh-cw',
    security: 'shield-alert',
    system: 'triangle-alert',
  }[n.type];
  const contextId = `inbox-notification-${esc(n.id)}`;
  return `<div class="notification-item inbox-item ${on ? 'selected' : ''}">
    <button type="button" class="notification-open" data-a="selNotif" data-id="${esc(n.id)}" ${on ? 'aria-current="true"' : ''}>
    ${!n.read ? '<span class="notification-unread-dot" aria-label="Unread"></span>' : ''}
    ${notifIcon(n)}
    <span class="grow notification-copy">
      <span class="notification-title" id="${contextId}">${notifText(n)}</span>
      <span class="notification-snippet trunc muted" translate="no">${notifSnippet(n)}</span>
      <span class="notification-meta row">${ic(typeIc, 11)}${p ? `<span class="pdot" style="--c:${pColor(p)};width:6px;height:6px"></span><span translate="no">${esc(p.name)}</span>` : ''}<span>·</span><span>${ago(n.at)}</span></span>
    </span></button>
    ${notificationReadButton(n, contextId)}
  </div>`;
}
export function inboxPreview(n) {
  const t = n.task ? task(n.task) : null;
  const p = n.project ? proj(n.project) : t ? proj(t.project) : null;
  if (n.type === 'security' || n.type === 'system') {
    const isSystem = n.type === 'system';
    const channel = n.snippet?.includes('Email digest delivery failed')
      ? 'Digest channel: email.'
      : n.snippet?.includes('Notification delivery failed')
        ? 'The event does not identify a delivery channel.'
        : '';
    const incidentExplanation = `${systemIncidentDetails(n)}<p class="hint">This is a recorded event, not a live health status. Open diagnostics for current checks; configuration readiness does not confirm delivery.</p>${channel ? `<p class="hint">${esc(tr(channel))}</p>` : ''}`;
    return `<div class="inbox-preview-body"><button class="btn btn-sm btn-ghost" data-a="set" data-k="inboxSel" data-v="" style="margin:-4px 0 12px -8px">${ic('arrow-left', 14)}Back</button><div class="alert ${isSystem && n.incident?.state === 'resolved' ? 'info' : 'warn'}">${ic(isSystem ? (n.incident?.state === 'resolved' ? 'circle-check' : 'triangle-alert') : 'shield-alert', 16)}<div><b>${esc(isSystem ? notificationAction(n, isRussian() ? 'ru' : 'en') : tr(n.text))}</b>${n.snippet ? `<div class="muted" style="margin-top:2px" translate="no">${esc(notificationSnippet(n, isRussian() ? 'ru' : 'en'))}</div>` : ''}<p class="hint" translate="no">${fmtTimestamp(n.at)}</p>${isSystem ? incidentExplanation : ''}</div></div><div style="margin-top:14px"><button class="btn btn-secondary" data-a="go" data-r="settings" data-sec="${isSystem ? 'notif-push' : 'security'}">${ic(isSystem ? 'activity' : 'monitor-smartphone', 14)}${isSystem ? 'Open diagnostics' : 'Review active sessions'}</button></div></div>`;
  }
  if (!t) {
    const missing = n.task ? 'The related task is no longer available.' : p ? '' : 'The related project is no longer available.';
    return `<div class="inbox-preview-body"><button class="btn btn-sm btn-ghost" data-a="set" data-k="inboxSel" data-v="" style="margin:-4px 0 12px -8px">${ic('arrow-left', 14)}Back</button><div class="alert ${missing ? 'warn' : 'info'}">${ic(missing ? 'archive' : 'info', 16)}<div><b>${esc(missing || tr(n.text))}</b>${n.snippet ? `<div class="muted" style="margin-top:2px">${esc(n.snippet)}</div>` : ''}</div></div>${p ? `<div style="margin-top:14px"><button class="btn btn-secondary" data-a="go" data-r="project" data-id="${p.id}" data-tab="overview">Open project</button></div>` : ''}</div>`;
  }
  if (!p)
    return `<div class="inbox-preview-body"><button class="btn btn-sm btn-ghost" data-a="set" data-k="inboxSel" data-v="" style="margin:-4px 0 12px -8px">${ic('arrow-left', 14)}Back</button><div class="alert warn">${ic('archive', 16)}<div><b>The task's project is no longer available.</b>${n.snippet ? `<div class="muted" style="margin-top:2px">${esc(n.snippet)}</div>` : ''}</div></div></div>`;
  const context = inboxConversation(commentsOf(t.id), n, S.ui.inboxWindow);
  const history = (start, end, label) =>
    `<button class="btn btn-secondary btn-sm" data-a="inboxHistory" data-start="${start}" data-end="${end}">${label}</button>`;
  return `<div class="inbox-conversation-header">
      <button class="ibtn ibtn-sm" data-a="set" data-k="inboxSel" data-v="" aria-label="Back">${ic('arrow-left', 15)}</button>
      <div class="inbox-conversation-context"><span class="pdot" style="--c:${pColor(p)}"></span><span class="muted trunc" title="${esc(p.name)}" translate="no">${esc(p.name)}</span><span class="faint mono inbox-conversation-key" title="${esc(t.key)}" translate="no">${esc(t.key)}</span></div>
      <button class="btn btn-sm btn-secondary" data-a="openTask" data-id="${t.id}" aria-label="${esc(tr('Open task'))}" title="${esc(tr('Open task'))}">${ic('panel-right-open', 14)}<span class="hide-m">Open task</span></button></div>
    <div class="inbox-preview-body">
      <h2 style="font-size:var(--fs-xl);margin:0 0 10px;font-weight:600;letter-spacing:-.015em" translate="no">${esc(t.title)}</h2>
      <div class="row" style="flex-wrap:wrap;gap:4px;margin-bottom:18px">${cellStatus(t)}${cellAssignee(t)}${cellPrio(t)}${cellDue(t)}</div>
      <div class="eyebrow" style="margin-bottom:4px">Conversation</div>
      ${!context.target && n.snippet ? `<blockquote class="alert info" translate="no">${notifSnippet(n)}</blockquote><p class="hint">${isRussian() ? 'Отрывок выбранного уведомления. Точное сообщение недоступно; ниже последние комментарии.' : 'Selected notification excerpt. The exact message is unavailable; recent comments appear below.'}</p>` : ''}
      ${context.start ? history(Math.max(0, context.start - 8), context.end, isRussian() ? 'Предыдущие сообщения' : 'Earlier messages') : ''}
      ${context.items.map(c => `<section class="inbox-comment ${c.id === context.target ? 'is-target' : ''}" ${c.id === context.target ? `aria-label="${isRussian() ? 'Сообщение из уведомления' : 'Message from notification'}"` : ''}>${commentHtml(c)}</section>`).join('')}
      ${context.end < context.total ? history(context.start, Math.min(context.total, context.end + 8), isRussian() ? 'Следующие сообщения' : 'Later messages') : ''}
      <div style="margin-top:10px;position:relative"><div class="cbox"><textarea id="inbox-reply" data-in="draft" data-id="${t.id}" data-key-mod-enter="postComment" placeholder="Reply… use @ to mention" aria-label="Reply">${esc(deviceDraft('comment', t.id)?.text || '')}</textarea>
      <div class="row"><button class="ibtn ibtn-xs" data-a="insertAt" data-id="${t.id}" data-tip="Mention someone" aria-label="Mention">${ic('at-sign', 14)}</button><span class="sp"></span><span class="faint" style="font-size:11.5px">${MOD}+Enter to send</span><button class="btn btn-primary btn-sm" data-a="postComment" data-id="${t.id}">Reply</button></div></div>${mentionPicker(t.id)}</div>
    </div>`;
}
