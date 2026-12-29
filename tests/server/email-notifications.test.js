import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createDailyDigestPlan,
  createRawEmail,
  dailyDigestMessage,
  deliverEmailNotifications,
  emailDeliveryConfig,
  emailAuthorizationStatus,
  emailNotificationMessage,
} from '../../src/server/email-notifications.js';

test('email authorization status is disabled without credentials', async () => {
  const previous = {
    clientId: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    refreshToken: process.env.GOOGLE_REFRESH_TOKEN,
    gmailRefreshToken: process.env.GMAIL_OAUTH_REFRESH_TOKEN,
  };
  delete process.env.GOOGLE_CLIENT_ID;
  delete process.env.GOOGLE_CLIENT_SECRET;
  delete process.env.GOOGLE_REFRESH_TOKEN;
  delete process.env.GMAIL_OAUTH_REFRESH_TOKEN;
  assert.deepEqual(await emailAuthorizationStatus(), { configured: false, authorized: false });
  if (previous.clientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
  else process.env.GOOGLE_CLIENT_ID = previous.clientId;
  if (previous.clientSecret === undefined) delete process.env.GOOGLE_CLIENT_SECRET;
  else process.env.GOOGLE_CLIENT_SECRET = previous.clientSecret;
  if (previous.refreshToken === undefined) delete process.env.GOOGLE_REFRESH_TOKEN;
  else process.env.GOOGLE_REFRESH_TOKEN = previous.refreshToken;
  if (previous.gmailRefreshToken === undefined) delete process.env.GMAIL_OAUTH_REFRESH_TOKEN;
  else process.env.GMAIL_OAUTH_REFRESH_TOKEN = previous.gmailRefreshToken;
});

test('digest weekday and identity use each recipient local calendar rather than the server day', () => {
  const data = {
    members: [
      { id: 'us', email: 'us@example.test', timeZone: 'America/Los_Angeles' },
      { id: 'ru', email: 'ru@example.test', timeZone: 'Europe/Saratov' },
    ],
    notifPrefs: { us: { email_digest: true }, ru: { email_digest: true } },
  };
  const plan = createDailyDigestPlan(data, { now: '2026-10-19T01:00:00Z' });
  assert.deepEqual(
    plan.recipients.map(member => [member.id, member.digestDate]),
    [['ru', '2026-10-19']],
  );
});

test('email delivery prefers a dedicated Gmail token while reusing the OAuth client', () => {
  const keys = [
    'GOOGLE_CLIENT_ID',
    'GOOGLE_CLIENT_SECRET',
    'GOOGLE_REFRESH_TOKEN',
    'GMAIL_OAUTH_CLIENT_ID',
    'GMAIL_OAUTH_CLIENT_SECRET',
    'GMAIL_OAUTH_REFRESH_TOKEN',
    'EMAIL_FROM',
  ];
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  Object.assign(process.env, {
    GOOGLE_CLIENT_ID: 'drive-client',
    GOOGLE_CLIENT_SECRET: 'drive-secret',
    GOOGLE_REFRESH_TOKEN: 'drive-token',
    GMAIL_OAUTH_REFRESH_TOKEN: 'gmail-token',
    EMAIL_FROM: 'sender@example.com',
  });
  const config = emailDeliveryConfig();
  assert.equal(config.clientId, 'drive-client');
  assert.equal(config.clientSecret, 'drive-secret');
  assert.equal(config.refreshToken, 'gmail-token');
  assert.equal(config.credentialMode, 'dedicated');
  for (const key of keys) {
    if (previous[key] === undefined) delete process.env[key];
    else process.env[key] = previous[key];
  }
});

const workspace = {
  ws: { url: 'smena-team' },
  members: [
    { id: 'actor', name: 'Alex', email: 'alex@example.com', status: 'active' },
    { id: 'member', name: 'Полина', email: 'polina@example.com', status: 'active' },
  ],
  tasks: [
    { id: 'task-1', title: 'Проверить макет', assignee: 'member', status: 'todo', due: '2026-10-16' },
    { id: 'task-2', title: 'Исправить API', assignee: 'member', status: 'progress', due: '2026-10-14' },
  ],
  notifPrefs: { member: { email_digest: true } },
};

test('notification email content supports Russian and English', () => {
  const notification = {
    id: 'notification-1',
    recipient: 'member',
    by: 'actor',
    task: 'task-1',
    text: 'mentioned you in',
    snippet: 'Посмотри комментарий',
  };
  const english = emailNotificationMessage(notification, workspace, 'en');
  const russian = emailNotificationMessage(notification, workspace, 'ru');
  assert.equal(english.to, 'polina@example.com');
  assert.match(english.subject, /Alex mentioned you · Проверить макет/u);
  assert.doesNotMatch(english.text, /mentioned you in/u);
  assert.match(emailNotificationMessage({ ...notification, text: 'commented on' }, workspace, 'en').text, /Alex left a comment/u);
  assert.match(russian.subject, /Вас упомянули · Alex/u);
  assert.match(russian.text, /Здравствуйте, Полина/u);
  assert.match(russian.text, /https:\/\/smena\.team\/smena-team\/task\/task-1/u);
});

test('raw Gmail messages encode Unicode and reject header injection', () => {
  const raw = createRawEmail({
    from: 'sender@example.com',
    to: 'member@example.com',
    subject: 'Новая задача',
    text: 'Проверьте макет',
  });
  const decoded = Buffer.from(raw, 'base64url').toString('utf8');
  assert.match(decoded, /Content-Type: text\/plain; charset=UTF-8/u);
  assert.match(decoded, /Subject: =\?UTF-8\?B\?/u);
  assert.throws(
    () => createRawEmail({ from: 'sender@example.com', to: 'member@example.com\r\nBcc: attacker@example.com', subject: 'x', text: 'x' }),
    /valid email/u,
  );
});

test('email delivery retries one transient provider failure', async () => {
  const keys = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GMAIL_OAUTH_REFRESH_TOKEN', 'EMAIL_FROM'];
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  Object.assign(process.env, {
    GOOGLE_CLIENT_ID: 'client',
    GOOGLE_CLIENT_SECRET: 'secret',
    GMAIL_OAUTH_REFRESH_TOKEN: 'refresh',
    EMAIL_FROM: 'sender@example.com',
  });
  let calls = 0;
  const data = structuredClone(workspace);
  data.notifPrefs.member.email_mention = true;
  const result = await deliverEmailNotifications(
    data,
    [{ id: 'retry-1', recipient: 'member', by: 'actor', task: 'task-1', type: 'mention', text: 'mentioned you in' }],
    {
      accessToken: 'token',
      retryDelayMs: 0,
      wait: async () => {},
      send: async () => {
        calls += 1;
        if (calls === 1) throw Object.assign(new Error('temporary'), { statusCode: 503 });
      },
    },
  );
  assert.deepEqual(
    { attempted: result.attempted, delivered: result.delivered, failed: result.failed, retried: result.retried },
    { attempted: 1, delivered: 1, failed: 0, retried: 1 },
  );
  for (const key of keys) {
    if (previous[key] === undefined) delete process.env[key];
    else process.env[key] = previous[key];
  }
});

test('weekday digest is idempotent per member and reports task deadlines in both languages', () => {
  const plan = createDailyDigestPlan(workspace, { today: '2026-10-16', weekday: 'Fri' });
  assert.deepEqual(
    plan.recipients.map(member => member.id),
    ['member'],
  );
  assert.match(dailyDigestMessage(workspace, plan.recipients[0], plan.today, 'ru').text, /Просрочено: 1/u);
  assert.match(dailyDigestMessage(workspace, plan.recipients[0], plan.today, 'en').text, /Due today: 1/u);
  assert.match(dailyDigestMessage(workspace, plan.recipients[0], plan.today, 'en').text, /\/smena-team\/mytasks/u);

  const sent = structuredClone(workspace);
  sent.notifPrefs.member.emailDigestLastDate = '2026-10-16';
  assert.equal(createDailyDigestPlan(sent, { today: '2026-10-16', weekday: 'Fri' }).recipients.length, 0);
  assert.equal(createDailyDigestPlan(workspace, { today: '2026-10-17', weekday: 'Sat' }).recipients.length, 0);
});

test('team email contains escaped HTML, actionable task links and a complete plain-text alternative', () => {
  const data = structuredClone(workspace);
  data.tasks[0].title = 'Макет <A> & B';
  const message = emailNotificationMessage(
    { recipient: 'member', by: 'actor', task: 'task-1', text: 'mentioned you in', snippet: '<img src=x>\nПривет' },
    data,
    'ru',
  );
  assert.match(message.subject, /Макет/);
  assert.match(message.html, /Макет &lt;A&gt; &amp; B/);
  assert.doesNotMatch(message.html, /<img/);
  assert.match(message.text, /Макет <A> & B/);
  assert.match(message.html, /\/smena-team\/settings\/notif-email/);
  const mime = Buffer.from(createRawEmail({ ...message, from: 'test@example.com' }), 'base64url').toString();
  assert.match(mime, /multipart\/alternative/);
  const parts = [...mime.matchAll(/Content-Transfer-Encoding: base64\r\n\r\n([a-z0-9+/=\r\n]+)/gi)];
  assert.deepEqual(
    parts.map(m => Buffer.from(m[1], 'base64').toString().replaceAll('\r\n', '\n')),
    [message.text, message.html],
  );
  const digest = dailyDigestMessage(data, data.members[1], '2026-10-16', 'en');
  assert.match(digest.html, /16 October 2026/);
  assert.match(digest.html, /Due today: 1/);
  assert.match(digest.html, /Email preferences/);
});

test('isolated mail check uses one recipient and real landing routes without mock task links', async () => {
  const { sampleMessages } = await import('../../scripts/check-team-email.js');
  assert.throws(() => sampleMessages('a@example.org,b@example.org', '2026-12-29'));
  const [note, digest] = sampleMessages('test@example.org', '2026-12-29');
  for (const m of [note, digest]) {
    assert.equal(m.to, 'test@example.org');
    assert.match(m.subject, /^\[TEST\]/);
    assert.match(m.html, /settings\/notif-email/);
    assert.doesNotMatch(m.text, /\/task\/sample/);
  }
  assert.match(note.text, /\/smena\/notifications/);
  assert.match(digest.text, /Due today: 1/);
});
