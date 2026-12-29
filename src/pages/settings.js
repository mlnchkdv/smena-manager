import { getActiveWorkspace } from '../core/api.js';
import { settingsSearch } from '../ui/settings-search.js';
import { integrationsPanel } from '../ui/integrations.js';
import { notificationOverview } from '../ui/notification-overview.js';
import { disclosureAttributes } from '../ui/disclosure.js';
import { deliveryStatusPanel } from '../ui/notification-delivery-loader.js';
import { helpGuides } from '../ui/help-guides.js';
/* =====================================================================
   SETTINGS · AUTH · ONBOARDING · DESIGN SYSTEM · SYSTEM STATES
   ===================================================================== */
import { refreshWorkspaces, workspaceSettingsFeedback } from '../ui/workspaces.js';
import { MOD, dOff, esc, fmtDate, fmtTimestamp } from '../core/utils.js';
import { ic, wsLogo } from '../core/icons.js';
import { D, S, me, myNotificationPreferences } from '../core/store.js';
import { viewStorageSettings } from '../ui/view-storage-settings.js';
import { av, fsize, pIcon } from '../ui/helpers.js';
import { permsTable, teamsWithActions } from './members.js';
import { page404 } from './errors.js';
import { shortcut } from '../ui/shortcut.js';
import { sessionDeviceLabel } from '../shared/session-device.js';
import { SHORTCUTS } from '../overlays/modals.js';
import { LANGUAGES, isRussian, t as tr } from '../core/i18n.js';
import { PRODUCT_NAME, productHost } from '../shared/product.js';
import { browserNotificationState } from '../core/browser-notifications.js';
import { webPushSupport } from '../core/push-subscriptions.js';
import { hasEnabledPushPreferences, pushDeviceState } from '../shared/push-client.js';
import { storageCapacityPanel } from '../ui/storage-capacity.js';
import { contentCounts } from '../shared/content-counts.js';
import { segmentedControl } from '../ui/segmented-control.js';
import { colorPalette, AVATAR_COLORS, WORKSPACE_COLORS } from '../ui/color-palette.js';
import { canCreateWorkspace } from '../shared/workspace-permissions.js';
import { workspaceRoleLabel } from '../core/i18n.js';
import { actionLabel } from '../ui/action-label.js';

export const SET_NAV = [
  [
    'Personal settings',
    [
      ['profile', 'Profile', 'user'],
      ['appearance', 'Appearance', 'palette'],
      ['language', 'Language', 'languages'],
      ['datetime', 'Date & time', 'clock'],
      ['preferences', 'Preferences', 'sliders-horizontal'],
      ['shortcuts', 'Keyboard shortcuts', 'keyboard'],
    ],
  ],
  [
    'Workspace settings',
    [
      ['workspace', 'Workspace', 'building-2'],
      ['members', 'Members', 'users'],
      ['teams', 'Teams', 'users-round'],
      ['projects', 'Projects', 'folder-kanban'],
      ['permissions', 'Permissions', 'shield'],
      ['integrations', 'Integrations', 'plug'],
      ['data-transfer', 'Data transfer', 'database-backup'],
    ],
  ],
  [
    'Notifications',
    [
      ['notif-mentions', 'Mentions', 'at-sign'],
      ['notif-assign', 'Task assignments', 'user-check'],
      ['notif-email', 'Email', 'mail'],
      [
        'notif-push',
        /SmenaAndroid/.test(globalThis.navigator?.userAgent) ? (isRussian() ? 'Уведомления Android' : 'Android notifications') : 'Browser notifications',
        'monitor-smartphone',
      ],
      ['notif-delivery', 'Delivery diagnostics', 'activity'],
    ],
  ],
  ['Account', [['security', 'Account security', 'shield-check']]],
  ['Help & resources', [['help', 'Help & resources', 'circle-help']]],
];
const ADMIN_SETTINGS = new Set(['workspace', 'data-transfer', 'members', 'teams', 'permissions', 'notif-delivery']);
export function srow(t, d, ctl) {
  ctl = ctl.replace(/data-setting-control aria-label="[^"]*"/gu, () => `aria-label="${esc(t)}"`);
  const toggleId = ctl.match(/id="(setting-toggle-[^"]+)"/)?.[1];
  if (toggleId)
    ctl = ctl.replace(`id="${toggleId}"`, `id="${toggleId}" aria-labelledby="${toggleId}-label" ${d ? `aria-describedby="${toggleId}-description"` : ''}`);
  return `<${toggleId ? `label for="${toggleId}"` : 'div'} class="srow${toggleId ? ' srow-toggle' : ''}"><div><div class="t" ${toggleId ? `id="${toggleId}-label"` : ''}>${t}</div>${d ? `<div class="d" ${toggleId ? `id="${toggleId}-description"` : ''}>${d}</div>` : ''}</div><div class="row">${ctl}</div></${toggleId ? 'label' : 'div'}>`;
}
export const tog = (k, on, src = 'pref') =>
  `<span class="toggle-target"><input id="setting-toggle-${src}-${esc(k)}" type="checkbox" class="toggle" data-in="${src}Toggle" data-k="${k}" ${on ? 'checked' : ''} data-setting-control aria-label="${k}"></span>`;
export const sel = (k, opts, v) =>
  `<select class="select settings-preference-select" data-in="prefSel" data-k="${k}" data-setting-control aria-label="${k}">${opts
    .map(o => {
      const [val, n] = Array.isArray(o) ? o : [o, o];
      return `<option value="${val}" ${String(v) === String(val) ? 'selected' : ''}>${n}</option>`;
    })
    .join('')}</select>`;

function settingsTimestamp(value) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return '—';
  return fmtTimestamp(date);
}

function backupDisplayLabel(value) {
  const label = String(value || 'Backup');
  const automaticPrefix = 'Automatic backup ';
  return label.startsWith(automaticPrefix) ? `${tr('Automatic backup')} ${label.slice(automaticPrefix.length)}` : tr(label);
}

function authSessionsPanel() {
  const sessions = S.ui.authSessions;
  const content = S.ui.authSessionsLoading
    ? `<div class="auth-sessions-state" role="status" aria-busy="true">${ic('loader', 16)}<span>Loading sessions…</span></div>`
    : S.ui.authSessionsError
      ? `<div class="alert warn auth-sessions-error" role="alert">${ic('triangle-alert', 16)}<span class="grow">${esc(S.ui.authSessionsError)}</span><button class="btn btn-secondary btn-sm" data-a="loadAuthSessions">Try again</button></div>`
      : Array.isArray(sessions) && sessions.length
        ? `<div class="auth-session-list">${[...sessions]
            .sort((a, b) => Number(b.current) - Number(a.current))
            .map(
              session => `<div class="auth-session-row" data-current="${session.current ? 'true' : 'false'}">
                <span class="ftype auth-session-icon">${ic(session.mobile ? 'smartphone' : 'monitor', 18)}</span>
                <div class="auth-session-copy"><div class="auth-session-title"><b>${esc(sessionDeviceLabel(session.device, isRussian()))}</b>${session.current ? '<span class="badge green">This device</span>' : ''}<span class="badge">${session.authMethod === 'google' ? 'Google' : session.authMethod === 'access_id' ? 'Access ID' : 'Existing session'}</span></div>
                <div class="auth-session-meta"><span>${ic('log-in', 13)}<span>Signed in</span> <time datetime="${esc(session.createdAt)}">${settingsTimestamp(session.createdAt)}</time></span><span>${ic('activity', 13)}${session.current ? '<span>Active now</span>' : `<span>Last active</span> <time datetime="${esc(session.lastSeenAt)}">${settingsTimestamp(session.lastSeenAt)}</time>`}</span></div></div>
                ${session.current ? '' : `<button class="btn btn-secondary btn-sm auth-session-signout" data-a="revokeAuthSession" data-id="${esc(session.id)}">${ic('log-out', 13)}Sign out</button>`}
              </div>`,
            )
            .join('')}</div>`
        : '<div class="auth-sessions-state"><span>No active sessions found.</span></div>';
  const otherCount = sessions?.filter(session => !session.current).length || 0;
  return `<div class="sblock auth-sessions-block"><div class="row between auth-sessions-head"><div><h2>Active sessions</h2><p class="muted">Devices currently signed in to your account.</p></div><button class="btn btn-secondary btn-sm" data-a="loadAuthSessions" ${S.ui.authSessionsLoading ? 'disabled' : ''}>${ic('refresh-cw', 13)}Refresh</button></div>${content}${otherCount ? `<div class="auth-sessions-actions"><button class="btn btn-danger-ghost btn-sm" data-a="revokeOtherAuthSessions">${ic('log-out', 13)}Sign out of all other sessions</button></div>` : ''}</div>`;
}
export function pageSettings() {
  const isAdmin = S.ui.currentUser?.role === 'admin';
  const navigation = SET_NAV.map(([group, items]) => [group, isAdmin ? items : items.filter(([key]) => !ADMIN_SETTINGS.has(key))]).filter(
    ([, items]) => items.length,
  );
  const requestedSection = S.ui.params.sec || S.ui.settings || 'appearance';
  const availableSections = new Set(navigation.flatMap(([, items]) => items.map(([key]) => key)));
  const restricted = !isAdmin && ADMIN_SETTINGS.has(requestedSection);
  const sec = restricted || availableSections.has(requestedSection) ? requestedSection : 'appearance';
  const title = SET_NAV.flatMap(g => g[1]).find(x => x[0] === sec) || ['appearance', 'Appearance'];
  return `<div class="set${S.ui.settingsQuery ? ' settings-is-searching' : ''}">
    <div class="settings-section-nav">${globalThis.SmenaSession && !S.ui.settingsQuery ? `<button class="ibtn" data-a="toggleSettingsSearch" aria-label="${isRussian() ? 'Поиск по настройкам' : 'Search settings'}" aria-expanded="${!!S.ui.settingsSearchOpen}">${ic(S.ui.settingsSearchOpen ? 'x' : 'search', 17)}</button>` : ''}${!globalThis.SmenaSession || S.ui.settingsQuery || S.ui.settingsSearchOpen ? settingsSearch(navigation, 'settings-find-mobile', true) : ''}<label class="sr" for="settings-section">Settings</label><select id="settings-section" class="settings-section-picker" data-in="settingsSection" title="${esc(tr(title[1]))}">${restricted ? `<option value="${esc(sec)}" selected disabled>${esc(tr(title[1]))}</option>` : ''}${navigation.map(([group, items]) => `<optgroup label="${esc(tr(group))}">${items.map(([key, name]) => `<option value="${key}" ${sec === key ? 'selected' : ''}>${esc(tr(name))}</option>`).join('')}</optgroup>`).join('')}</select></div>
    <nav class="set-nav" aria-label="Settings">${settingsSearch(navigation, 'settings-find-desktop')}${navigation.map(([g, items]) => `<div class="gh">${g}</div>${items.map(([k, n, i]) => `<button class="sitem ${sec === k ? 'on' : ''}" ${sec === k ? 'aria-current="page"' : ''} data-a="go" data-r="settings" data-sec="${k}">${ic(i, 15)}<span>${n}</span></button>`).join('')}`).join('')}</nav>
    <div class="set-body" data-keep="set:${sec}"><div class="set-in" data-panel="${esc(sec)}">${restricted ? `<section class="settings-access"><h1>${esc(tr(title[1]))}</h1><p class="muted"><span translate="no">${esc(D().ws.name)}</span> · ${esc(workspaceRoleLabel(S.ui.currentUser?.role))}</p><div class="panel"><div class="panel-h">${ic('lock', 18)}<h2>Administrator access required</h2></div><div class="panel-b"><p>These settings belong to the current workspace. Ask its owner or an administrator to make changes.</p><p>Switch to a workspace you own to manage its settings.</p><div class="settings-member-actions row"><button class="btn btn-secondary" data-a="pop" data-pop="ws">Switch workspace</button>${canCreateWorkspace(S.ui.currentUser?.role) ? '<button class="btn btn-primary" data-a="newWorkspace">Create workspace</button>' : ''}<button class="btn btn-ghost" data-a="go" data-r="settings" data-sec="appearance">Personal settings</button></div></div></div></section>` : settingsBody(sec, title[1])}</div></div>
  </div>`;
}
function androidTouchGuide() {
  if (!globalThis.SmenaSession) return '';
  const instructions = isRussian()
    ? [
        'Нажмите «Назад», чтобы скрыть клавиатуру. Ещё одно нажатие закроет активный поиск или панель.',
        'Для поиска по рабочему пространству нажмите лупу в верхней панели.',
        'В файлах, закладках и базе знаний нажмите «Выбрать» или значок списка с галочками, затем отметьте материалы.',
        'Чтобы осмотреть холст, выберите «Панорама» и проведите пальцем. Для перемещения карточек выберите «Карточки».',
      ]
    : [
        'Press Back to hide the keyboard. Press again to dismiss the active search or panel.',
        'Tap the magnifying glass in the top bar to search the workspace.',
        'In Files, Bookmarks or Knowledge base, tap Select or the checklist icon, then select items.',
        'To explore a whiteboard, choose Pan and drag. To move items, choose Cards.',
      ];
  return `<section class="sblock" translate="no"><h2>${isRussian() ? 'Управление касанием' : 'Touch controls'}</h2><ul>${instructions.map(step => `<li>${step}</li>`).join('')}</ul></section>`;
}
export function settingsBody(sec, title) {
  const P = S.prefs;
  const d = D();
  const np = myNotificationPreferences();
  const personal = !['workspace', 'data-transfer', 'members', 'teams', 'projects', 'permissions', 'integrations', 'security', 'notif-delivery'].includes(sec);
  const diagnosticsLink = () =>
    S.ui.currentUser?.role === 'admin'
      ? `<p><button class="btn btn-secondary btn-sm" data-a="go" data-r="settings" data-sec="notif-delivery">Delivery diagnostics</button></p>`
      : '';
  const scope =
    sec === 'projects'
      ? isRussian()
        ? 'Представление и показ завершённых задач — ваши личные настройки. Действия с архивом проектов общие для пространства.'
        : 'View and completed-task defaults are personal. Project archive actions affect the workspace.'
      : sec === 'security'
        ? isRussian()
          ? 'Сессии и безопасность относятся ко всему аккаунту во всех пространствах.'
          : 'Sessions and security apply to your account across all workspaces.'
        : personal
          ? isRussian()
            ? 'Личные настройки в этом пространстве. Синхронизируются между вашими устройствами и не меняют настройки коллег.'
            : 'Your personal settings in this workspace. Synced across your devices; other members are not affected.'
          : isRussian()
            ? 'Общие настройки текущего пространства. Изменения затрагивают его участников.'
            : 'Shared settings for the current workspace. Changes affect its members.';
  const scopeLabel =
    sec === 'security'
      ? tr('Account')
      : sec === 'projects'
        ? tr('Personal and shared settings')
        : personal
          ? tr('Personal settings')
          : tr('Workspace settings');
  const H = lead =>
    `<h1 tabindex="-1">${title}</h1><p class="lead">${lead}</p><details class="hint settings-scope" translate="no"><summary>${scopeLabel} · <b>${esc(d.ws.name)}</b>${!personal && sec !== 'security' ? ' · ' + esc(workspaceRoleLabel(String(me().role || S.ui.currentUser?.role || '').toLowerCase())) : ''}</summary><p>${scope}</p></details>${sec.startsWith('notif-') && sec !== 'notif-delivery' ? notificationOverview(np) : ''}`;
  const autoSave = `<p class="hint" translate="no">${isRussian() ? 'Изменения сохраняются автоматически.' : 'Changes save automatically.'}</p>`;
  switch (sec) {
    case 'integrations':
      return integrationsPanel(d.ws.name);
    case 'help':
      return `<h1>Help & resources</h1><p class="lead" translate="no">${isRussian() ? 'Короткие инструкции для повседневной работы.' : 'Short guides for everyday work.'}</p>${globalThis.SmenaSession ? `<section class="panel panel-b" translate="no"><h2>Android</h2><p>${isRussian() ? 'Кнопка «Назад» закрывает меню или открытый документ. Чтобы сохранить файл, нажмите «Скачать», укажите папку и дождитесь сообщения о сохранении.' : 'Back closes a menu or an open document. To save a file, tap Download, choose a folder and wait for confirmation.'}</p><button class="btn btn-secondary" data-a="go" data-r="files">${isRussian() ? 'Открыть файлы' : 'Open files'}</button></section>` : ''}${androidTouchGuide()}<div class="settings-help-links"><button class="btn btn-secondary" data-a="shortcuts">${ic('keyboard', 15)}Keyboard shortcuts</button><button class="btn btn-secondary" data-a="openPalette">${ic('command', 15)}Command menu ${shortcut([MOD, 'K'])}</button></div>${helpGuides()}<div class="sblock"><h2>Access</h2><p>Sign in with an approved Google Account. Contact a workspace administrator if you need access.</p><b translate="no">${esc(D().ws.name)}</b></div><div class="settings-help-links"><a class="btn btn-secondary" href="${isRussian() ? '/product.html' : '/product-en.html'}" translate="no">${isRussian() ? '\u0412\u043e\u0437\u043c\u043e\u0436\u043d\u043e\u0441\u0442\u0438' : 'Features'}</a><a class="btn btn-secondary" href="${isRussian() ? '/privacy.html' : '/privacy-en.html'}">Privacy policy</a><a class="btn btn-secondary" href="${isRussian() ? '/terms.html' : '/terms-en.html'}">Terms of service</a></div>`;
    case 'workspace': {
      void refreshWorkspaces(false);
      const copy = (en, ru) => (isRussian() ? ru : en);
      if (!S.ui.workspaceSettingsDirty) {
        S.ui.workspaceSettingsDraft = { ...d.ws };
        S.ui.workspaceSettingsBase = { ...d.ws };
      }
      const draft = S.ui.workspaceSettingsDraft;
      const w = { ...d.ws, ...draft };
      const feedback = workspaceSettingsFeedback();
      return (
        H('Workspace name, address and appearance are shared with every member.') +
        `
      <form class="workspace-settings-form" data-submit="saveWorkspace">
      ${S.ui.workspaceSettingsConflicts?.length ? `<section class="alert info" style="display:block;overflow-wrap:anywhere" aria-label="${copy('Review changed settings', 'Проверка изменённых настроек')}" translate="no"><h2>${copy('These settings also changed in another session', 'Эти настройки также изменились в другой сессии')}</h2>${S.ui.workspaceSettingsConflicts.map(key => `<div style="margin-block:10px"><b>${tr({ name: 'Workspace name', description: 'Description', url: 'Workspace URL', c: 'Color' }[key])}</b><p style="margin:4px 0">${copy('Current value', 'Актуальное значение')}: ${esc(S.ui.workspaceSettingsConflictLatest?.[key] || '—')}</p><p style="margin:4px 0">${copy('Your change', 'Ваше изменение')}: ${esc(draft[key] || '—')}</p></div>`).join('')}<div class="row" style="flex-wrap:wrap;gap:8px"><button type="button" class="btn btn-secondary" data-a="cancelWorkspaceSettings">${copy('Use current values', 'Использовать актуальные значения')}</button><button type="button" class="btn btn-secondary" data-a="keepWorkspaceSettingsDraft">${copy('Keep my draft for saving', 'Оставить мой черновик для сохранения')}</button></div></section>` : ''}
      <div class="sblock" style="margin-top:0"><div class="row" style="gap:14px;margin-bottom:18px">${wsLogo(w, 52)}<div><div class="label" style="margin-bottom:6px">Workspace icon</div>${colorPalette({ label: 'Workspace icon', value: w.c, colors: WORKSPACE_COLORS, action: 'wsColor' })}</div></div>
      <div class="col" style="gap:14px;max-width:440px"><div class="field"><label class="label" for="ws-name">Workspace name</label><input class="input" id="ws-name" data-in="workspaceSettings" data-k="name" maxlength="100" required value="${esc(w.name)}"></div>
      <div class="field"><label class="label" for="ws-description">Description</label><textarea class="textarea workspace-description" id="ws-description" aria-describedby="ws-description-hint" data-in="workspaceSettings" data-k="description" maxlength="500" rows="3">${esc(w.description || '')}</textarea><small class="hint" id="ws-description-hint" data-description-count>${(w.description || '').length} / 500</small></div>
      <div class="field"><label class="label" for="ws-url">Workspace URL</label><div class="workspace-url"><span class="hint workspace-url-prefix" id="ws-url-domain" translate="no">${productHost()}/</span><input class="input" id="ws-url" aria-describedby="ws-url-domain ws-url-hint" data-in="workspaceSettings" data-k="url" value="${esc(w.url)}" ${S.ui.activeWorkspace && S.ui.activeWorkspace !== 'default' ? 'readonly' : ''}></div><span class="hint" id="ws-url-hint">${S.ui.activeWorkspace && S.ui.activeWorkspace !== 'default' ? 'The permanent address keeps shared links working when the workspace is renamed.' : 'Changing the URL will break existing links.'}</span><button type="button" class="btn btn-ghost btn-sm workspace-copy-link" data-a="copyText" data-text="${esc(`${location.origin}/${encodeURIComponent(d.ws.url)}`)}" translate="no">${ic('copy', 14)}${copy('Copy current link', 'Копировать текущую ссылку')}</button></div>
      <div class="workspace-settings-actions"><p class="hint" id="workspace-settings-status" role="status" aria-live="polite" data-state="${feedback.state}" translate="no">${esc(feedback.text)}</p>
      <div class="row" style="flex-wrap:wrap;gap:8px"><button class="btn btn-primary" data-a="saveWorkspace" id="ws-save" ${S.ui.workspaceSettingsDirty ? '' : 'disabled'}>Save</button><button type="button" class="btn btn-secondary" data-a="cancelWorkspaceSettings">Cancel</button></div></div></div></div></form>
      <div class="sblock"><h2>${copy('Workspace lifecycle', 'Управление пространством')}</h2>
      ${S.ui.activeWorkspace !== 'default' ? srow(copy('Archive workspace', 'Архивировать пространство'), copy('Retain all content and restore it later from these settings.', 'Сохранить все материалы и вернуть пространство позднее через эти настройки.'), `<button class="btn btn-secondary" data-a="archiveWorkspace">${tr('Archive')}</button>`) : ''}
      ${srow(copy('Clear workspace content', 'Очистить содержимое пространства'), copy('A safety backup is created. Workspace name and access are retained.', 'Создаётся резервная копия. Название пространства и доступ участников сохраняются.'), `<button class="btn btn-danger-ghost" data-a="delWorkspace">${copy('Clear content', 'Очистить содержимое')}</button>`)}
      ${(S.ui.availableWorkspaces || [])
        .filter(item => item.archived)
        .map(item =>
          srow(
            esc(item.name),
            copy('Archived workspace', 'Архивное пространство'),
            `<button class="btn btn-secondary" data-a="restoreArchivedWorkspace" data-id="${esc(item.id)}">${tr('Restore')}</button>`,
          ),
        )
        .join('')}</div>`
      );
    }
    case 'appearance':
      return (
        H(isRussian() ? 'Оформление вашего интерфейса в текущем пространстве.' : 'Customize your interface in the current workspace.') +
        `
      <div class="sblock" style="margin-top:0"><h2>Theme</h2><p class="hint" translate="no">${isRussian() ? 'Личные настройки оформления. Не меняют вид у других участников.' : 'Personal appearance settings. Other members keep their own preferences.'}</p><div class="themecards" style="margin-top:12px" role="radiogroup" aria-label="Theme">${[
        ['light', 'Light'],
        ['dark', 'Dark'],
        ['system', 'System'],
      ]
        .map(([k, n]) => {
          const L = { bg: '#FBFAF8', s: '#F2F1EE', t: '#1D1C1A', b: '#E3E1DC', a: '#4B5BD6' },
            Dk = { bg: '#1D1D1C', s: '#151514', t: '#ECEAE5', b: '#333230', a: '#8E9AF3' };
          const pv = c =>
            `<div class="s" style="background:${c.s}"><i style="background:${c.b};width:70%"></i><i style="background:${c.a};width:55%"></i><i style="background:${c.b};width:80%"></i><i style="background:${c.b};width:60%"></i></div><div class="m" style="background:${c.bg}"><i style="background:${c.t};width:45%;height:7px"></i><i style="background:${c.b}"></i><i style="background:${c.b};width:80%"></i><i style="background:${c.a};width:30%;height:10px;margin-top:4px"></i></div>`;
          return `<button class="tcard ${P.theme === k ? 'on' : ''}" role="radio" aria-checked="${P.theme === k}" data-a="setTheme" data-v="${k}"><div class="tprev" style="${k === 'system' ? 'grid-template-columns:1fr 1fr;display:grid' : ''}">${k === 'system' ? `<div style="display:grid;grid-template-columns:30% 1fr">${pv(L)}</div><div style="display:grid;grid-template-columns:30% 1fr">${pv(Dk)}</div>` : pv(k === 'light' ? L : Dk)}</div><span class="row" style="font-weight:500;font-size:13px;gap:6px">${ic(k === 'light' ? 'sun' : k === 'dark' ? 'moon' : 'monitor', 14)}${n}${P.theme === k ? `<span class="sp"></span><span style="color:var(--accent)">${ic('circle-check', 15)}</span>` : ''}</span></button>`;
        })
        .join('')}</div></div>
      <div class="sblock"><h2>Density</h2>
        ${srow(
          'Sidebar density',
          'Compact fits more projects on screen.',
          segmentedControl({
            label: 'Sidebar density',
            key: 'side',
            value: P.side,
            action: 'setPref',
            items: [
              ['comfortable', 'Comfortable'],
              ['compact', 'Compact'],
            ],
          }),
        )}
        ${srow('Content density', 'Spacing in tasks, notes, files and bookmarks. Touch targets stay accessible.', `<div class="seg" role="group" aria-label="Content density">${['comfortable', 'compact'].map(k => `<button class="${P.density === k ? 'on' : ''}" aria-pressed="${P.density === k}" data-a="setPref" data-k="density" data-v="${k}">${k[0].toUpperCase() + k.slice(1)}</button>`).join('')}</div>`)}
        <div class="spacing-example" data-spacing="${P.density}" translate="no"><span>${ic('file-text', 15)}${isRussian() ? 'Заметка' : 'Note'}</span><span>${ic('circle-check', 15)}${isRussian() ? 'Задача' : 'Task'}</span></div>
${srow(
  'Motion',
  'Reduce animations for drawers, modals, and transitions.',
  sel(
    'motion',
    [
      ['system', 'Follow system'],
      ['reduce', 'Reduce motion'],
    ],
    P.motion,
  ),
)}
      </div>
      <div class="sblock"><h2>Accent color</h2>${srow(
        'Accent',
        'Used for primary buttons, focus rings, and selection.',
        colorPalette({
          label: 'Accent color',
          value: P.accent,
          colors: [
            ['indigo', 'indigo', '#4B5BD6'],
            ['blue', 'blue', '#2F6CD4'],
            ['violet', 'violet', '#7348CC'],
            ['teal', 'teal', '#1A7F7A'],
            ['rose', 'rose', '#B93D68'],
            ['graphite', 'graphite', '#34332F'],
          ],
          action: 'setPref',
          key: 'accent',
          size: 26,
        }),
      )}</div>
      <div class="sblock"><h2>Customize menu</h2><p class="hint">${isRussian() ? 'Видимые разделы, порядок и счётчики — только для вас.' : 'Visible sections, order and counters — just for you.'}</p><button class="btn btn-secondary" data-a="customizeSidebar">${ic('sliders-horizontal', 14)}Customize menu</button></div>` +
        viewStorageSettings()
      );
    case 'language':
      return (
        H(
          globalThis.SmenaSession
            ? isRussian()
              ? 'Язык рабочего пространства и стартового экрана приложения.'
              : 'Language for the workspace and app start screen.'
            : 'Language and regional formats.',
        ) +
        srow('Language', '', sel('lang', LANGUAGES, P.lang === 'Русский' ? 'Русский' : 'English (US)')) +
        autoSave +
        srow('Spellcheck', 'Check spelling in descriptions and comments.', tog('spell', P.spell !== false))
      );
    case 'datetime':
      return (
        H('How dates and times appear across the workspace.') +
        autoSave +
        srow(
          'Time zone',
          'Used for due dates and reminders.',
          sel(
            'tz',
            [
              '(GMT-08:00) Pacific Time',
              '(GMT-05:00) Eastern Time',
              '(GMT+00:00) London',
              '(GMT+01:00) Berlin',
              '(GMT+04:00) Saratov',
              '(GMT+08:00) Singapore',
            ],
            P.tz,
          ),
        ) +
        srow(
          'Date format',
          `Preview: <b>${fmtDate(dOff(8))}</b>`,
          sel(
            'dateFmt',
            [
              ['MMM d', 'Oct 1'],
              ['d/M', '1/10'],
              ['M/d', '10/1'],
              ['yyyy-MM-dd', '2026-10-01'],
            ],
            P.dateFmt,
          ),
        ) +
        srow(
          'Start week on',
          'Affects calendars and the timeline.',
          sel(
            'weekStart',
            [
              ['1', 'Monday'],
              ['0', 'Sunday'],
              ['6', 'Saturday'],
            ],
            P.weekStart,
          ),
        ) +
        srow(
          'Time format',
          '',
          sel(
            'timeFmt',
            [
              ['12', '12-hour (2:30 PM)'],
              ['24', '24-hour (14:30)'],
            ],
            P.timeFmt || '24',
          ),
        )
      );
    case 'data-transfer':
      return (
        H(isRussian() ? 'Резервные копии, восстановление и перенос данных.' : 'Back up, restore and transfer workspace data.') +
        `<div class="sblock settings-backups"><div class="row between settings-backup-head"><h2 translate="no">${isRussian() ? 'Копии и восстановление' : 'Backups and restore'}</h2><div class="row settings-backup-actions"><button class="btn btn-secondary" data-a="loadWorkspaceBackups">${ic('refresh-cw', 14)}Refresh</button><button class="btn btn-primary" data-a="createWorkspaceBackup">${ic('database-backup', 14)}Create backup</button></div></div>${!S.ui.backupsLoading && !S.ui.backupsError && S.ui.backups?.length ? `<p class="hint" translate="no">${isRussian() ? 'Последняя доступная копия' : 'Latest available backup'} · ${settingsTimestamp([...S.ui.backups].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0].createdAt)}</p>` : ''}<p class="muted settings-backup-description">Automatic backups require a working daily schedule. Check the copies below to confirm successful runs. The latest 30 automatic copies are retained; manual copies are not removed automatically.</p>
        ${S.ui.backupsLoading ? `<div class="muted" style="padding:18px 0">${ic('loader', 14)} Loading…</div>` : S.ui.backupsError ? `<div class="alert warn" role="alert" style="margin-top:14px">${ic('triangle-alert', 15)}<span>${esc(tr(S.ui.backupsError))}</span></div>` : Array.isArray(S.ui.backups) ? (S.ui.backups.length ? `<div style="margin-top:14px">${S.ui.backups.map(backup => srow(esc(backupDisplayLabel(backup.label)), `${settingsTimestamp(backup.createdAt)} · ${fsize(backup.size || 0)}`, `<button class="btn btn-secondary btn-sm" data-a="restoreWorkspaceBackup" data-id="${esc(backup.id)}">${ic('history', 13)}Restore</button>`)).join('')}</div>` : '<p class="faint" style="padding:16px 0 0">No backups yet.</p>') : '<p class="faint" style="padding:16px 0 0">Select Refresh to show available backups.</p>'}
        </div>
        ${`<details class="sblock settings-data-option" ${disclosureAttributes('settings-storage-inspection')}><summary><strong translate="no">${isRussian() ? 'Проверка хранилища знаний' : 'Knowledge storage check'}</strong><small translate="no">${isRussian() ? 'Тексты, версии и резервные копии' : 'Note bodies, versions and backups'}</small></summary><div class="settings-data-option-body" translate="no"><p class="lead">${isRussian() ? 'Проверяем ссылки и целостность объектов небольшими порциями, без изменения заметок и файлов.' : 'Inspect references and object integrity in bounded steps without changing notes or files.'}</p><button class="btn btn-secondary" data-a="knowledgeStorageInspection">${ic('database', 14)}${isRussian() ? 'Открыть проверку' : 'Open check'}</button></div></details>`}
        <details class="sblock settings-data-option" ${disclosureAttributes('settings-recovery-export')}><summary><strong>Independent recovery export</strong><small translate="no">${isRussian() ? 'Данные пространства и вложения · до 100 МБ' : 'Workspace data and attachments · up to 100 MB'}</small></summary><div class="settings-data-option-body"><p class="lead">Includes workspace data and attachments up to 100 MB total. Store this confidential export outside Google Drive.</p><a class="btn btn-secondary" href="/api/recovery/export?account=${encodeURIComponent(S.ui.currentUser?.id || '')}&workspace=${encodeURIComponent(S.ui.activeWorkspace || 'default')}" download>${ic('download', 14)}Download recovery bundle</a></div></details>
        <details class="sblock settings-data-option" ${disclosureAttributes('settings-kms-transfer')}><summary><strong>KMS Brain data transfer</strong><small translate="no">${isRussian() ? 'Заметки, папки и закладки · JSON' : 'Notes, folders and bookmarks · JSON'}</small></summary><div class="settings-data-option-body"><p class="lead">The JSON file includes knowledge notes, folders, and bookmarks. Existing items are preserved and duplicates are skipped.</p>
        <div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn btn-secondary" data-a="exportPortableWorkspace">${ic('download', 14)}Export JSON</button><label class="btn btn-primary" style="cursor:pointer">${ic('upload', 14)}Import JSON<input type="file" accept="application/json,.json" hidden data-in="importPortableWorkspace"></label></div>
        ${S.ui.migrationStatus ? `<div class="callout info" role="status" style="margin-top:16px">${ic('info', 15)}<span>${esc(S.ui.migrationStatus)}</span></div>` : ''}
        <h3>Included data</h3>
          ${srow('Knowledge base', contentCounts(d.knowledgeNotes?.length || 0, d.knowledgeFolders?.length || 0, 'note'), `<span class="badge">${ic('library-big', 12)}KMS compatible</span>`)}
          ${srow('Bookmarks', contentCounts(d.links?.length || 0, d.linkFolders?.length || 0, 'bookmark'), `<span class="badge">${ic('bookmark', 12)}KMS compatible</span>`)}
        </div></details>` +
        storageCapacityPanel()
      );
    case 'members':
      return (
        H(`${d.members.length} people have access to ${esc(d.ws.name)}.`) +
        `<div class="row settings-member-actions" style="margin-bottom:12px"><button class="btn btn-primary" data-a="invite">${ic('user-plus', 14)}Add access</button><button class="btn btn-secondary" data-a="go" data-r="members">Open member directory</button></div>
      <div class="panel" style="overflow:hidden">${d.members.map(m => `<div class="mini settings-member" style="min-height:52px;cursor:default" data-ctx="member" data-id="${m.id}">${av(m.id, 'md', false)}<div class="grow"><div style="font-weight:500">${esc(m.name)}</div><div class="faint" style="font-size:12px">${esc(m.email)}</div></div>${m.status === 'invited' ? '<span class="badge amber">Invited</span>' : ''}${m.role === 'Owner' ? `<span class="pillbtn">${ic('crown', 13)}Owner</span>` : `<button class="pillbtn bordered" data-a="pop" data-pop="role" data-id="${m.id}">${esc(workspaceRoleLabel(m.role))}${ic('chevron-down', 12)}</button>`}<button class="ibtn ibtn-sm" data-a="ctxBtn" data-ctx="member" data-id="${m.id}" aria-label="${actionLabel('Member options', m.name, m.email)}">${ic('ellipsis', 14)}</button></div>`).join('')}</div>`
      );
    case 'teams':
      return H('Teams group people and projects.') + teamsWithActions();
    case 'projects': {
      const arch = d.projects.filter(p => p.archived);
      return (
        H('Defaults for new projects and archived work.') +
        `<div class="sblock"><h2 translate="no">${isRussian() ? 'Личный вид проектов' : 'Personal project view'}</h2></div>` +
        srow(
          'Default project view',
          'The tab that opens when you open a project.',
          sel(
            'defaultTab',
            [
              ['board', 'Board'],
              ['list', 'List'],
              ['table', 'Table'],
              ['overview', 'Overview'],
              ['timeline', 'Timeline'],
            ],
            P.defaultTab || 'board',
          ),
        ) +
        srow('Show completed tasks on boards', '', tog('showDoneBoard', P.showDoneBoard !== false)) +
        `<div class="sblock"><h2>Archived projects</h2><p class="hint" translate="no">${isRussian() ? 'Восстановление и удаление меняют архив для всего пространства.' : 'Restoring or deleting a project changes the workspace archive.'}</p>${arch.length ? arch.map(p => `<div class="srow"><div class="row">${pIcon(p, '', 14)}<b style="font-weight:500">${esc(p.name)}</b></div><div class="row"><button class="btn btn-secondary btn-sm" data-a="restoreProject" data-id="${p.id}">Restore</button><button class="btn btn-danger-ghost btn-sm" data-a="delProject" data-id="${p.id}">Delete</button></div></div>`).join('') : `<p class="faint" style="padding:12px 0">No archived projects. Archived projects are hidden from the sidebar but keep all their tasks.</p>`}<div style="margin-top:12px"><button class="btn btn-secondary btn-sm" data-a="go" data-r="archive">${ic('archive', 13)}Open archive</button></div></div>`
      );
    }
    case 'permissions':
      return (
        H('Control what each role can do.') +
        `<div class="sblock"><h2>Role permissions</h2>${permsTable()}</div>` +
        srow('Members can create projects', '', tog('createProjects', d.ws.permissions?.createProjects !== false, 'workspacePerm')) +
        srow('Manage sign-in access', 'Only workspace administrators can add sign-in access.', '') +
        srow('Project links', 'Project links require sign-in.', '')
      );
    case 'notif-email':
      return (
        H('Choose which emails you receive.') +
        diagnosticsLink() +
        srow('Mentions', 'When someone @mentions you.', tog('email_mention', np.email_mention, 'np')) +
        srow('Assignments', 'When a task is assigned to you.', tog('email_assign', np.email_assign, 'np')) +
        srow('Comments', 'On tasks you created or are assigned.', tog('email_comment', np.email_comment, 'np')) +
        srow('Task status changes', '', tog('email_update', np.email_update, 'np')) +
        srow('Due date reminders', 'One day before a task is due and when it becomes overdue.', tog('email_due', np.email_due, 'np')) +
        srow('Security alerts', 'When a new device signs in to your account.', tog('email_security', np.email_security !== false, 'np')) +
        srow(
          'Daily digest',
          'A summary of your open tasks after the daily scheduled run, on weekdays in your time zone.',
          tog('email_digest', np.email_digest, 'np'),
        )
      );
    case 'notif-push': {
      if (globalThis.SmenaInbox) requestAnimationFrame(refreshInboxState);
      if (/SmenaAndroid/.test(globalThis.navigator?.userAgent)) {
        const ru = isRussian();
        return (
          H(
            ru
              ? 'Проверка новых непрочитанных событий в выбранном пространстве. Android определяет время проверки, возможна задержка от 15 минут. После перезагрузки проверьте состояние ниже.'
              : 'Checks for new unread events in this workspace. Android schedules checks, which may take 15 minutes or more. Check the status below after reboot.',
          ) +
          '<div class="col" style="gap:12px">' +
          (globalThis.SmenaInbox
            ? `<span class="hint" role="status" data-inbox-state></span><button class="btn btn-primary" data-a="connectPush">${ru ? 'Включить и проверить' : 'Enable and test'}</button><button class="btn btn-secondary" data-a="connectPush" data-mode="off">${ru ? 'Отключить на устройстве' : 'Disable on device'}</button><button class="btn btn-secondary" data-a="connectPush" data-mode="settings" hidden>${ru ? 'Настройки Android' : 'Android settings'}</button><button type="button" class="btn btn-secondary" data-inbox-retry hidden>${ru ? 'Проверить сейчас' : 'Check now'}</button>`
            : ru
              ? 'Обновите приложение для системных уведомлений.'
              : 'Update the app for Android notifications.') +
          '<button class="btn btn-secondary" data-a="go" data-r="inbox">Inbox</button><button class="btn btn-secondary" data-a="go" data-r="settings" data-sec="notif-email">Email</button></div>'
        );
      }
      const permission = browserNotificationState();
      const pushState = pushDeviceState(permission, S.ui.pushState, webPushSupport());
      const state = {
        ready: ['Browser notifications are connected to this device.', 'ok'],
        idle: ['Browser notifications are allowed. Turn on the types you need below.', 'info'],
        checking: ['Checking the browser notification connection…', 'info'],
        unavailable: ['Background notifications are not configured on the server yet.', 'danger'],
        error: ['The browser notification connection needs attention.', 'danger'],
        granted: ['Browser notifications are allowed. Reconnect this device to finish setup.', 'info'],
        denied: ['Browser notifications are blocked. Allow them in your browser site settings.', 'danger'],
        default: ['Choose notification types below, then connect this device to allow browser alerts.', 'info'],
        unsupported: ['This browser does not support system notifications.', 'danger'],
      }[pushState] || ['The browser notification status is unavailable.', 'danger'];
      const retry = ['default', 'idle', 'error', 'granted'].includes(pushState)
        ? `<button class="btn btn-secondary btn-sm" data-a="connectPush" ${hasEnabledPushPreferences(np) ? '' : 'disabled'}>${ic('bell-ring', 13)}Connect this device</button>`
        : '';
      return (
        H(`Receive system alerts even when ${PRODUCT_NAME} is closed.`) +
        `<div class="col" style="gap:8px;margin-bottom:14px"><div class="alert ${state[1]}">${ic(pushState === 'ready' ? 'circle-check' : ['default', 'idle', 'checking'].includes(pushState) ? 'bell-ring' : 'circle-alert', 16)}<span class="grow">${state[0]}</span></div>${retry ? `<div>${retry}</div><p class="hint">Selected types are saved separately from this device connection.</p>` : ''}${diagnosticsLink()}</div>` +
        srow('Mentions', '', tog('push_mention', np.push_mention, 'np')) +
        srow('Assignments', '', tog('push_assign', np.push_assign, 'np')) +
        srow('Comments', '', tog('push_comment', np.push_comment, 'np')) +
        srow('Task status changes', '', tog('push_update', np.push_update, 'np')) +
        srow('Due date reminders', 'One day before a task is due and when it becomes overdue.', tog('push_due', np.push_due, 'np')) +
        srow('Security alerts', 'When a new device signs in to your account.', tog('push_security', np.push_security !== false, 'np'))
      );
    }
    case 'notif-delivery':
      if (globalThis.SmenaInbox || /SmenaAndroid/.test(navigator.userAgent)) {
        return (
          H(
            isRussian()
              ? 'Здесь проверяются почта и Web Push для браузеров. Уведомления этого устройства настраиваются отдельно.'
              : 'These checks cover email and browser push. Android alerts are managed separately.',
          ) +
          `<button class="btn btn-secondary" translate="no" data-a="go" data-r="settings" data-sec="notif-push">${isRussian() ? 'Открыть уведомления Android' : 'Open Android notifications'}</button>` +
          deliveryStatusPanel({ standalone: true })
        );
      }
      return (
        H(
          isRussian()
            ? 'Проверка доставки для всего пространства. Настройки вашего устройства находятся в разделе уведомлений браузера.'
            : 'Delivery checks for the workspace. Your device settings are under Browser notifications.',
        ) + deliveryStatusPanel({ standalone: true })
      );
    case 'notif-mentions':
      return (
        H('Decide which mentions reach you.') +
        srow('@mentions in comments and descriptions', '', tog('mention_all', np.mention_all, 'np')) +
        srow('@team mentions', 'When your team is mentioned, e.g. @Product.', tog('mention_team', np.mention_team !== false, 'np')) +
        srow('@workspace mentions', 'Announcements to everyone.', tog('mention_ws', !!np.mention_ws, 'np'))
      );
    case 'notif-assign':
      return (
        H('Updates about tasks assigned to you.') +
        srow("When I'm assigned a task", '', tog('assign_self', np.assign_self, 'np')) +
        srow('When my task changes status', '', tog('assign_status', np.assign_status !== false, 'np')) +
        srow('When someone comments on my task', '', tog('comment_assigned', np.comment_assigned !== false, 'np')) +
        srow('When my task is overdue', '', tog('assign_over', np.assign_over !== false, 'np'))
      );
    case 'profile': {
      const err = S.ui.errors.pname2;
      return (
        H('How you appear to others in the workspace.') +
        `<form data-submit="saveProfile" class="col" style="gap:16px;max-width:440px">
      <div class="row" style="gap:14px">${av(d.me, 'xl', false)}<div><div class="label" style="margin-bottom:6px">Avatar color</div>${colorPalette({ label: 'Avatar color', value: me().c, colors: AVATAR_COLORS, action: 'avColor' })}</div></div>
      <div class="field"><label class="label" for="pf-name">Full name</label><input class="input ${err ? 'is-error' : ''}" id="pf-name" autocomplete="name" ${err ? 'aria-invalid="true" aria-describedby="pf-name-error"' : ''} value="${esc(P.name)}">${err ? `<span class="err" id="pf-name-error" role="alert">${ic('circle-alert', 12)}${err}</span>` : ''}</div>
      <div class="field"><label class="label" for="pf-title">Title</label><input class="input" id="pf-title" autocomplete="organization-title" value="${esc(P.title)}"></div>
      <div class="field"><label class="label" for="pf-email">Email</label><input class="input" id="pf-email" value="${esc(me().email)}" disabled><span class="hint">Contact a workspace owner to change your sign-in email.</span></div>
      <div><button class="btn btn-primary" data-a="saveProfile" id="pf-save">Save profile</button></div></form>`
      );
    }
    case 'preferences':
      return (
        H('Personal defaults for how you work.') +
        srow(
          'Open on launch',
          `The page you see when ${PRODUCT_NAME} opens.`,
          sel(
            'home',
            [
              ['home', 'Home'],
              ['mytasks', 'My Tasks'],
              ['inbox', 'Inbox'],
            ],
            P.home,
          ),
        ) +
        srow(
          'Open tasks in',
          'Side panel keeps your place in the list.',
          sel(
            'openTasks',
            [
              ['drawer', 'Side panel'],
              ['full', 'Full page'],
            ],
            P.openTasks,
          ),
        ) +
        srow('Confirm before deleting tasks', '', tog('confirmDel', P.confirmDel !== false))
      );
    case 'shortcuts':
      return (
        H(
          globalThis.SmenaSession
            ? isRussian()
              ? 'Управление касанием и внешней клавиатурой.'
              : 'Touch and external keyboard controls.'
            : 'Move faster with the keyboard.',
        ) +
        androidTouchGuide() +
        SHORTCUTS.map(
          ([g, list]) =>
            `<div class="sblock shortcut-reference"><h2>${g}</h2>${list.map(([n, k]) => `<div class="shortcut-reference-row"><span>${n}</span>${shortcut(k)}</div>`).join('')}</div>`,
        ).join('')
      );
    case 'security':
      return (
        H('Sign-in security is managed by your Google Account.') +
        authSessionsPanel() +
        `<div class="panel account-security-card"><span class="ftype account-security-icon">${ic('shield-check', 20)}</span><div class="grow"><h2>Google Account security</h2><p class="muted">Change your password, configure two-step verification, and review signed-in devices in Google Account settings.</p><div class="account-security-email">${ic('mail', 14)}<span>${esc(me()?.email || '')}</span></div><a class="btn btn-primary account-security-action" href="https://myaccount.google.com/security" target="_blank" rel="noopener noreferrer">Open Google security${ic('external-link', 14)}</a></div></div><p class="hint account-security-hint">smena.team never stores your Google password or recovery codes.</p>`
      );
  }
  return page404();
}

function refreshInboxState() {
  const panel = document.querySelector('[data-inbox-state]');
  const bridge = globalThis.SmenaInbox;
  if (!panel || !bridge || !S.ui.currentUser) return;
  const scope = getActiveWorkspace() + ':' + encodeURIComponent(S.ui.currentUser.id);
  const ru = isRussian();
  bridge.onmessage = event => {
    if (!panel.isConnected) return;
    if (event.data === 'refresh') return refreshInboxState();
    const [state, at, result] = event.data.split(':');
    const on = state === 'on';
    const paused = state === 'paused';
    const blocked = state === 'blocked' || paused;
    const label = (en, russian) => (ru ? russian : en);
    panel.textContent =
      (on
        ? label('Enabled for this workspace', 'Включено для этого пространства')
        : paused
          ? label('Checks are scheduled, but Android has blocked notifications', 'Проверка запланирована, но Android заблокировал уведомления')
          : blocked
            ? label('Notifications not permitted by Android', 'Уведомления не разрешены в Android')
            : state === 'other'
              ? label('Enabled for another workspace or account', 'Включено для другого пространства или аккаунта')
              : label('Disabled on this device', 'Отключено на устройстве')) +
      (Number(at) ? label(' · Last checked ', ' · Проверено ') + new Date(Number(at)).toLocaleString(ru ? 'ru' : 'en') : '');
    const buttons = panel.parentElement.querySelectorAll('[data-a="connectPush"]');
    buttons[0].hidden = on || paused;
    buttons[1].hidden = !on && !paused && state !== 'other';
    buttons[2].hidden = !blocked;
    const retry = panel.parentElement.querySelector('[data-inbox-retry]');
    if (!retry) return;
    retry.hidden = !on || !result;
    retry.disabled = false;
    if (on && result) {
      const reason = {
        offline: label('Network unavailable. Will retry.', 'Нет сети. Повторим проверку.'),
        auth: label('Sign in again', 'Войдите снова'),
        failed: label('Server check failed', 'Сервер не подтвердил проверку'),
        waiting: label('First check pending', 'Ожидаем первую проверку'),
        ok: label('Check passed', 'Проверка успешна'),
      }[result];
      if (reason) panel.textContent += ' · ' + reason;
      retry.onclick = () => {
        retry.disabled = true;
        panel.textContent = label('Checking…', 'Проверяем…');
        bridge.postMessage('check:' + scope);
      };
    }
  };
  bridge.postMessage('status:' + scope);
}
globalThis.addEventListener?.('focus', refreshInboxState);
