import { randomUUID } from 'node:crypto';
import { renderTeamEmail } from './team-email.js';
import { OAuth2Client } from 'google-auth-library';
import { configureProviderTimeout, reportProviderError } from './provider-safety.js';
import { emailPreferenceForNotification, notificationPreferencesForMember } from '../shared/notification-model.js';
import { notificationUrl } from '../shared/notification-links.js';
import { notificationAction, notificationLocale, notificationSnippet } from '../shared/notification-copy.js';
import { getWorkspaceDatabase, mutateWorkspaceDatabase, RevisionConflictError } from './workspace-store.js';
import { enqueueDigestJobs, eligibleNotification } from './notification-outbox.js';
import { resolveTimeZone } from '../shared/calendar-time.js';

let authorizationCache = null;

function configuredLocale(value = process.env.NOTIFICATION_LOCALE) {
  return String(value || 'ru')
    .toLowerCase()
    .startsWith('ru')
    ? 'ru'
    : 'en';
}

export function emailDeliveryConfig() {
  const dedicatedRefreshToken = process.env.GMAIL_OAUTH_REFRESH_TOKEN?.trim();
  const clientId = process.env.GMAIL_OAUTH_CLIENT_ID?.trim() || process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GMAIL_OAUTH_CLIENT_SECRET?.trim() || process.env.GOOGLE_CLIENT_SECRET?.trim();
  const refreshToken = dedicatedRefreshToken || process.env.GOOGLE_REFRESH_TOKEN?.trim();
  const from = process.env.EMAIL_FROM?.trim() || 'avdeevandry1999@gmail.com';
  return {
    enabled: Boolean(clientId && clientSecret && refreshToken && from),
    credentialMode: dedicatedRefreshToken ? 'dedicated' : 'shared',
    clientId,
    clientSecret,
    refreshToken,
    from,
  };
}

export async function emailAuthorizationStatus() {
  const config = emailDeliveryConfig();
  const cacheKey = config.enabled ? `${config.clientId}:${config.from}:${config.credentialMode}` : 'disabled';
  if (authorizationCache?.key === cacheKey && authorizationCache.expiresAt > Date.now()) return authorizationCache.value;
  if (!config.enabled) {
    const value = { configured: false, authorized: false };
    authorizationCache = { key: cacheKey, expiresAt: Date.now() + 5 * 60_000, value };
    return value;
  }
  try {
    const auth = configureProviderTimeout(new OAuth2Client(config.clientId, config.clientSecret));
    auth.setCredentials({ refresh_token: config.refreshToken });
    const result = await auth.getAccessToken();
    if (!result?.token) {
      const value = { configured: true, authorized: false };
      authorizationCache = { key: cacheKey, expiresAt: Date.now() + 60_000, value };
      return value;
    }
    const info = await auth.getTokenInfo(result.token);
    const scopes = new Set(info.scopes || []);
    const value = {
      configured: true,
      authorized: scopes.has('https://www.googleapis.com/auth/gmail.send') || scopes.has('https://mail.google.com/'),
      credentialMode: config.credentialMode,
    };
    authorizationCache = { key: cacheKey, expiresAt: Date.now() + 5 * 60_000, value };
    return value;
  } catch {
    const value = { configured: true, authorized: false };
    authorizationCache = { key: cacheKey, expiresAt: Date.now() + 60_000, value };
    return value;
  }
}

function encodeHeader(value) {
  // Split on code point boundaries and fold long Unicode subjects.
  const chunks = [''];
  for (const char of String(value).replace(/[\r\n]+/g, ' ')) {
    if (Buffer.byteLength(chunks.at(-1) + char) > 42) chunks.push('');
    chunks[chunks.length - 1] += char;
  }
  return chunks.map(part => `=?UTF-8?B?${Buffer.from(part).toString('base64')}?=`).join('\r\n ');
}

function mimeBody(type, content) {
  const bytes = Buffer.from(content.replace(/\r?\n/g, '\r\n')).toString('base64');
  return [`Content-Type: text/${type}; charset=UTF-8`, 'Content-Transfer-Encoding: base64', '', ...(bytes.match(/.{1,76}/g) || [''])];
}

export function createRawEmail({ from, to, subject, text, html }) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(to) || /[\r\n]/u.test(from) || /[\r\n]/u.test(to)) {
    throw new TypeError('A valid email recipient is required.');
  }
  const boundary = 'smena-' + randomUUID();
  const body = html
    ? [
        `Content-Type: multipart/alternative; boundary="${boundary}"`,
        '',
        `--${boundary}`,
        ...mimeBody('plain', text),
        `--${boundary}`,
        ...mimeBody('html', html),
        `--${boundary}--`,
        '',
      ]
    : mimeBody('plain', text);
  const message = [`From: ${encodeHeader('smena.team')} <${from}>`, `To: ${to}`, `Subject: ${encodeHeader(subject)}`, 'MIME-Version: 1.0', ...body].join(
    '\r\n',
  );
  return Buffer.from(message).toString('base64url');
}

async function gmailAccessToken(config) {
  const auth = configureProviderTimeout(new OAuth2Client(config.clientId, config.clientSecret));
  auth.setCredentials({ refresh_token: config.refreshToken });
  const result = await auth.getAccessToken();
  if (!result?.token) throw new Error('Google did not issue an email access token.');
  return result.token;
}

async function sendGmail(accessToken, message) {
  const response = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    signal: AbortSignal.timeout(15000),
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ raw: createRawEmail(message) }),
  });
  if (!response.ok) {
    const details = await response.json().catch(() => ({}));
    const error = new Error(`Gmail rejected the notification (${response.status}).`);
    error.statusCode = response.status;
    error.providerReason = details.error?.status || details.error?.message;
    throw error;
  }
  return response.json();
}

const transientStatus = status => !status || status === 408 || status === 425 || status === 429 || status >= 500;
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

const mailEvents = new Map([
  ['assigned you', ['Вам назначили задачу', 'assigned you a task']],
  ['commented on', ['Новый комментарий', 'left a comment']],
  ['mentioned you in', ['Вас упомянули', 'mentioned you']],
  ['mentioned your team in', ['Вашу команду упомянули', 'mentioned your team']],
  ['mentioned everyone in', ['Упомянули всех', 'mentioned everyone']],
  ['completed', ['Задача выполнена', 'completed a task']],
]);

export function emailNotificationMessage(notification, data, locale = notificationLocale(data, notification.recipient, configuredLocale())) {
  const member = data.members?.find(item => item.id === notification.recipient);
  const actor = notification.by ? data.members?.find(item => item.id === notification.by)?.name : '';
  const task = notification.task ? data.tasks?.find(item => item.id === notification.task) : null;
  const action = notificationAction(notification, locale) || (locale === 'ru' ? 'Новое уведомление' : 'New notification');
  const title = task?.title?.trim();
  const copy = mailEvents.get(notification.text);
  const event = !actor ? action : copy ? (locale === 'ru' ? copy[0] + ' · ' + actor : actor + ' ' + copy[1]) : `${actor} ${action}`;
  const subject = title ? (actor ? `${event} · ${title}` : `${title} · ${action}`) : event;
  const snippet = notificationSnippet(notification, locale);
  return renderTeamEmail({
    data,
    member,
    locale,
    subject,
    title: title || event,
    intro: title ? event : '',
    lines: snippet && snippet !== title ? [snippet] : [],
    href: notificationUrl(data, notification),
    button: task ? (locale === 'ru' ? 'Открыть задачу' : 'Open task') : locale === 'ru' ? 'Открыть уведомления' : 'Open notifications',
  });
}

export async function deliverEmailNotifications(data, notifications = [], options = {}) {
  const config = emailDeliveryConfig();
  if (!config.enabled || !notifications.length) {
    return { configured: config.enabled, attempted: 0, delivered: 0, failed: 0, retried: 0, removed: 0 };
  }
  const deliveries = notifications.filter(notification => {
    const preference = emailPreferenceForNotification(notification);
    return preference && notificationPreferencesForMember(data, notification.recipient)[preference] === true;
  });
  if (!deliveries.length) return { configured: true, attempted: 0, delivered: 0, failed: 0, retried: 0, removed: 0 };
  const messages = deliveries
    .map(notification =>
      notification.type === 'digest'
        ? dailyDigestMessage(
            data,
            data.members.find(member => member.id === notification.recipient),
            notification.digestDate,
            options.locale,
          )
        : emailNotificationMessage(notification, data, options.locale),
    )
    .filter(message => message.to);
  let accessToken;
  try {
    accessToken = options.accessToken || (await gmailAccessToken(config));
  } catch (error) {
    reportProviderError('[Email] Authorization failed', error);
    return { configured: true, attempted: messages.length, delivered: 0, failed: messages.length, retried: 0, removed: 0 };
  }
  const sender = options.send || sendGmail;
  let delivered = 0;
  let failed = 0;
  let retried = 0;
  for (const message of messages) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        await sender(accessToken, { ...message, from: config.from });
        delivered += 1;
        break;
      } catch (error) {
        if (attempt === 0 && transientStatus(Number(error?.statusCode || error?.status || 0))) {
          retried += 1;
          await (options.wait || wait)(Number(options.retryDelayMs ?? 250));
          continue;
        }
        failed += 1;
        reportProviderError('[Email] Delivery failed', error);
      }
    }
  }
  return { configured: true, attempted: messages.length, delivered, failed, retried, removed: 0 };
}

function dateInTimeZone(value, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(value);
  const part = type => parts.find(item => item.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function createDailyDigestPlan(data, options = {}) {
  const timeZone = options.timeZone || process.env.REMINDER_TIME_ZONE || 'Europe/Saratov';
  const now = options.now ? new Date(options.now) : new Date();
  const today = options.today || dateInTimeZone(now, timeZone);
  const recipients = (data.members || [])
    .filter(member => member?.id && member.email && !['removed', 'deactivated'].includes(member.status))
    .map(member => ({ ...member, digestDate: options.today || dateInTimeZone(now, resolveTimeZone(member.timeZone || timeZone)) }))
    .filter(member => {
      const weekday =
        options.weekday ?? new Intl.DateTimeFormat('en-US', { timeZone: resolveTimeZone(member.timeZone || timeZone), weekday: 'short' }).format(now);
      if (['Sat', 'Sun'].includes(weekday)) return false;
      const preferences = notificationPreferencesForMember(data, member.id);
      return (
        preferences.email_digest === true &&
        preferences.emailDigestLastDate !== member.digestDate &&
        preferences.emailDigestLastQueuedDate !== member.digestDate
      );
    });
  return { today, recipients };
}

export function dailyDigestMessage(data, member, today, locale = notificationLocale(data, member.id, configuredLocale())) {
  const open = (data.tasks || []).filter(
    task => task.assignee === member.id && task.status !== 'done' && eligibleNotification(data, { recipient: member.id, task: task.id }),
  );
  const overdue = open.filter(task => task.due && String(task.due).slice(0, 10) < today).length;
  const dueToday = open.filter(task => String(task.due || '').slice(0, 10) === today).length;
  const lines =
    locale === 'ru'
      ? [`Открытых задач: ${open.length}`, `На сегодня: ${dueToday}`, `Просрочено: ${overdue}`]
      : [`Open tasks: ${open.length}`, `Due today: ${dueToday}`, `Overdue: ${overdue}`];
  const date = new Intl.DateTimeFormat(locale === 'ru' ? 'ru-RU' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(today + 'T12:00:00Z'),
  );
  const subject = locale === 'ru' ? `Сводка за ${date}` : `Daily digest for ${date}`;
  return renderTeamEmail({
    data,
    member,
    locale,
    subject,
    title: subject,
    lines,
    href: notificationUrl(data, 'mytasks'),
    button: locale === 'ru' ? 'Мои задачи' : 'My tasks',
  });
}

export async function runDailyEmailDigest(options = {}) {
  const config = emailDeliveryConfig();
  if (!config.enabled) return { delivered: 0, skipped: 'disabled' };
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const latest = await getWorkspaceDatabase();
    const plan = createDailyDigestPlan(latest, options);
    if (!plan.recipients.length) return { queued: 0, today: plan.today };
    try {
      let queued;
      await mutateWorkspaceDatabase(
        data => {
          queued = enqueueDigestJobs(data, plan, options.now ? new Date(options.now).getTime() : Date.now());
          return data;
        },
        latest.revision,
        { role: 'admin', outboxWorker: true },
      );
      // The shared worker claims the durable job before contacting Gmail.
      const { retryNotificationOutbox } = await import('./notification-delivery.js');
      const delivery = options.enqueueOnly ? { deferred: true } : await retryNotificationOutbox();
      return { queued: queued.length, today: plan.today, delivery };
    } catch (error) {
      if (!(error instanceof RevisionConflictError) || attempt === 2) throw error;
    }
  }
  throw new Error('Daily digest could not acquire the current workspace revision.');
}
