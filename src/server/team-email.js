import { notificationUrl } from '../shared/notification-links.js';

const escape = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

export function renderTeamEmail({ data, member, locale, subject, title, intro, lines, href, button }) {
  const ru = locale === 'ru';
  const greeting = (ru ? 'Здравствуйте' : 'Hello') + (member?.name?.trim() ? ', ' + member.name.trim() : '') + '!';
  const prefs = ru ? 'Настроить письма' : 'Email preferences';
  const settings = notificationUrl(data, 'settings') + '/notif-email';
  const workspace = data.ws?.name || '';
  const text = [greeting, workspace, intro, title, ...lines, button + '\n' + href, prefs + '\n' + settings].filter(Boolean).join('\n\n');
  const html = `<!doctype html><html lang="${ru ? 'ru' : 'en'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#f6f6f8;color:#23232b;font:16px/1.5 Arial,sans-serif">
<div style="max-width:540px;margin:16px auto;padding:24px 20px;background:#fff;border:1px solid #e6e5ec;border-radius:16px;overflow-wrap:anywhere;word-break:break-word">
<strong style="font-size:20px;letter-spacing:-.7px">smena.team</strong>${workspace ? ' <span style="color:#5c5b67"> / ' + escape(workspace) + '</span>' : ''}
<p style="margin:24px 0 8px">${escape(greeting)}</p>
${intro ? '<div style="color:#535262">' + escape(intro) + '</div>' : ''}
<h1 style="font-size:22px;line-height:1.28;margin:6px 0 16px">${escape(title)}</h1>
${lines.map(line => `<div style="margin:5px 0;padding:10px 12px;border-left:3px solid #777fe9;background:#f4f4fb">${escape(line).replace(/\r?\n/g, '<br>')}</div>`).join('')}
<a href="${escape(href)}" style="display:inline-block;margin:18px 0 24px;padding:12px 18px;font-weight:bold;color:white;background:#454fc7;text-decoration:none;border-radius:8px">${escape(button)}</a>
<div style="border-top:1px solid #e6e5ec;padding-top:16px;font-size:14px"><a style="color:#494d74" href="${escape(settings)}">${prefs}</a></div>
</div></body></html>`;
  return { to: member?.email || '', subject: '[smena.team] ' + subject, text, html };
}
