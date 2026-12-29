// Manual smoke check. No workspace reads, queue processing or automatic retries.
import { pathToFileURL } from 'node:url';
import { OAuth2Client } from 'google-auth-library';
import { createRawEmail, emailDeliveryConfig, emailNotificationMessage, dailyDigestMessage } from '../src/server/email-notifications.js';
import { configureProviderTimeout } from '../src/server/provider-safety.js';

export function sampleMessages(email, date) {
  if (!/^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email)) throw new Error('Specify one test inbox.');
  const recipient = { id: 'demo', status: 'active', email };
  const data = {
    ws: { url: 'smena', name: 'Демо · Test workspace' },
    members: [recipient, { id: 'author', name: 'Анна' }],
    tasks: [{ id: 'sample', title: 'Example', status: 'todo', assignee: recipient.id, due: date }],
  };
  const note = emailNotificationMessage(
    {
      by: 'author',
      recipient: recipient.id,
      text: 'mentioned you in',
      snippet: 'Пример уведомления. Проверяем, как выглядит длинное сообщение на телефоне. Отвечать и выполнять задачу не нужно.',
    },
    data,
    'ru',
  );
  const digest = dailyDigestMessage(data, recipient, date, 'en');
  return [note, digest].map(message => ({ ...message, subject: '[TEST] ' + message.subject }));
}
async function run() {
  const send = process.argv.includes('--send-test');
  const messages = sampleMessages(send ? process.env.SMENA_TEST_INBOX || '' : 'demo@example.test', new Date().toISOString().slice(0, 10));
  if (!send) {
    console.log(
      'Dry run. No messages sent.',
      messages.map(m => m.subject),
    );
    return;
  }
  const cfg = emailDeliveryConfig();
  if (!cfg.enabled || cfg.credentialMode !== 'dedicated') throw new Error('Dedicated Gmail sender required.');
  const auth = configureProviderTimeout(new OAuth2Client(cfg.clientId, cfg.clientSecret));
  auth.setCredentials({ refresh_token: cfg.refreshToken });
  const { token } = await auth.getAccessToken();
  if (!token) throw new Error('Authorization failed.');
  for (const [index, message] of messages.entries()) {
    const response = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ raw: createRawEmail({ ...message, from: cfg.from }) }),
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok || !(await response.json()).id) throw new Error('No receipt.');
    console.log('Gmail accepted sample', index + 1);
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  run().catch(() => {
    console.error('Check the inbox and sender configuration before retrying.');
    process.exitCode = 1;
  });
