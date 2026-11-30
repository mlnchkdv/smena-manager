/* ---------- small render helpers ---------- */
import { TODAY, diffD, esc, fmtDate, parse, relDate } from '../core/utils.js';
import { ic } from '../core/icons.js';
import { LB, PR, projectStatus, ST } from '../core/constants.js';
import { D, S, mem, pColor } from '../core/store.js';
import { canLoadThumbnail } from '../shared/file-preview-policy.js';
import { locale, t } from '../core/i18n.js';
import { projectImageData } from '../shared/project-appearance.js';
import { calendarDate } from '../shared/calendar-time.js';
import { projectDeadlineOverdue } from '../shared/portfolio-work.js';

export function av(id, cls = '', tip = true, decorative = false) {
  const m = mem(id);
  if (!m) return `<span class="av empty ${cls}" ${tip ? 'data-tip="Unassigned"' : ''}>${ic('user', 11)}</span>`;
  const ini = m.name
    .split(' ')
    .map(x => x[0])
    .join('')
    .slice(0, 2);
  return `<span class="av ${cls}" style="--c:${m.c}" ${tip ? `data-tip="${esc(m.name)}"` : ''} ${decorative ? 'aria-hidden="true"' : `role="img" aria-label="${esc(m.name)}"`} translate="no">${ini}</span>`;
}
export function avStack(ids, max = 4, cls = 'sm', decorative = false) {
  const v = ids.slice(0, max);
  return `<span class="avs" ${decorative ? 'aria-hidden="true"' : ''}>${v.map(i => av(i, cls, true, decorative)).join('')}${ids.length > max ? `<span class="av ${cls} more" style="--c:var(--gray)">+${ids.length - max}</span>` : ''}</span>`;
}
export function stIcon(st, s = 14) {
  const c = `var(--st-${st})`;
  const r = 5.4;
  let inner = '';
  if (st === 'backlog') inner = `<circle cx="7" cy="7" r="${r}" fill="none" stroke="${c}" stroke-width="1.5" stroke-dasharray="1.9 2.1"/>`;
  else if (st === 'todo') inner = `<circle cx="7" cy="7" r="${r}" fill="none" stroke="${c}" stroke-width="1.5"/>`;
  else if (st === 'progress')
    inner = `<circle cx="7" cy="7" r="${r}" fill="none" stroke="${c}" stroke-width="1.5"/><path d="M7 3.4A3.6 3.6 0 0 1 7 10.6Z" fill="${c}"/>`;
  else if (st === 'review')
    inner = `<circle cx="7" cy="7" r="${r}" fill="none" stroke="${c}" stroke-width="1.5"/><path d="M7 3.4A3.6 3.6 0 1 1 3.4 7L7 7Z" fill="${c}"/>`;
  else
    inner = `<circle cx="7" cy="7" r="6.2" fill="${c}"/><path d="M4.4 7.2 6.2 9 9.7 5.3" fill="none" stroke="var(--surface)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`;
  return `<svg width="${s}" height="${s}" viewBox="0 0 14 14" aria-hidden="true" style="flex-shrink:0">${inner}</svg>`;
}
export function prIcon(p, s = 14) {
  if (p === 'urgent')
    return `<svg width="${s}" height="${s}" viewBox="0 0 14 14" aria-hidden="true" style="flex-shrink:0"><rect x="1" y="1" width="12" height="12" rx="3" fill="var(--red)"/><path d="M7 3.8v4" stroke="#fff" stroke-width="1.7" stroke-linecap="round"/><circle cx="7" cy="10.1" r=".95" fill="#fff"/></svg>`;
  if (!p || p === 'none')
    return `<svg width="${s}" height="${s}" viewBox="0 0 14 14" aria-hidden="true" style="flex-shrink:0"><path d="M2.5 7h2M6 7h2M9.5 7h2" stroke="var(--text-3)" stroke-width="1.5" stroke-linecap="round"/></svg>`;
  const w = PR[p].w;
  const bar = (x, h, on) => `<rect x="${x}" y="${12 - h}" width="2.6" height="${h}" rx="1" fill="${on ? 'var(--text-2)' : 'var(--border-strong)'}"/>`;
  return `<svg width="${s}" height="${s}" viewBox="0 0 14 14" aria-hidden="true" style="flex-shrink:0">${bar(1.8, 4.5, w >= 1)}${bar(5.7, 7.5, w >= 2)}${bar(9.6, 10.5, w >= 3)}</svg>`;
}
export const stPill = st => `${stIcon(st)}<span>${ST[st].name}</span>`;
export const prPill = p => `${prIcon(p)}<span>${PR[p || 'none'].name}</span>`;
export const lbl = id => (LB[id] ? `<span class="lbl" style="--c:${LB[id].c}" translate="no"><i></i>${esc(LB[id].name)}</span>` : '');
export function projectIconContent(project, size = 15) {
  const image = projectImageData(project?.iconImage);
  return image ? `<img class="project-logo" src="${esc(image)}" alt="" decoding="async">` : ic(project?.icon, size);
}
export const pIcon = (p, cls = '', s = 15) => `<span class="picon ${cls}" style="--c:${pColor(p)}">${projectIconContent(p, s)}</span>`;
export const pStatus = s => `<span class="pstatus" style="--c:${projectStatus(s).c}"><i></i>${projectStatus(s).name}</span>`;
export function projectDueHtml(project, { icon = false } = {}) {
  const date = /^\d{4}-\d{2}-\d{2}$/u.test(project.due || '') ? fmtDate(project.due) : '';
  if (!date) return `<span class="hint">${t('No due date')}</span>`;
  const overdue = projectDeadlineOverdue(project, calendarDate(new Date(), S.prefs.tz));
  return `<span class="project-deadline ${overdue ? 'bad' : ''}">${overdue ? ic('clock-alert', 12) + `<span class="sr">${t('Overdue')} </span>` : icon ? ic('calendar', 12) : ''}<time datetime="${esc(project.due)}" translate="no">${esc(date)}</time></span>`;
}
export function dueHtml(t, withIcon = true) {
  if (!t.due) return '';
  const n = diffD(parse(t.due), TODAY);
  const cls = t.status === 'done' ? '' : n < 0 ? 'over' : n <= 1 ? 'soon' : '';
  return `<span class="due ${cls}">${withIcon ? ic('calendar', 12) : ''}${relDate(t.due)}</span>`;
}
export function progBar(v, cls = '') {
  return `<span class="prog ${cls}" role="progressbar" aria-label="${t('Progress')}: ${v}%" aria-valuenow="${v}" aria-valuemin="0" aria-valuemax="100"><i style="--p:${v / 100}"></i></span>`;
}
export function empty(icon, title, text, btn = '', cls = '', level = 2) {
  return `<div class="empty-state ${cls}"><div class="glyph">${ic(icon, 20)}</div><h${level} class="es-h">${esc(title)}</h${level}><p>${esc(text)}</p>${btn}</div>`;
}
export function hl(text, q) {
  if (!q) return esc(text);
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return esc(text);
  return esc(text.slice(0, i)) + '<mark>' + esc(text.slice(i, i + q.length)) + '</mark>' + esc(text.slice(i + q.length));
}
export function fmtComment(txt, references = []) {
  const source = String(txt || '');
  const names = [
    ...D().members.map(member => member.name),
    ...(D().teams || []).map(team => team.name),
    ...references.map(reference => reference.label).filter(label => typeof label === 'string'),
    'workspace',
    'пространство',
    'все',
  ]
    .filter(Boolean)
    .filter((value, index, items) => items.findIndex(item => item.toLocaleLowerCase() === value.toLocaleLowerCase()) === index)
    .sort((a, b) => b.length - a.length);
  if (!names.length) return esc(source);

  const escapedNames = names.map(value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const matcher = new RegExp(`(^|[\\s([{])@(${escapedNames.join('|')})(?=$|[\\s.,!?;:)\\]}…])`, 'giu');
  let html = '';
  let lastIndex = 0;
  for (const match of source.matchAll(matcher)) {
    html += esc(source.slice(lastIndex, match.index)) + esc(match[1]) + `<span class="mention">@${esc(match[2])}</span>`;
    lastIndex = match.index + match[0].length;
  }
  return html + esc(source.slice(lastIndex));
}
export const FT = {
  fig: { c: '#8662C9', i: 'pen-tool', n: 'Figma' },
  pdf: { c: '#C4473A', i: 'file-text', n: 'PDF' },
  zip: { c: '#6B7280', i: 'folder-archive', n: 'Archive' },
  img: { c: '#23918A', i: 'image', n: 'Image' },
  video: { c: '#8662C9', i: 'film', n: 'Video' },
  audio: { c: '#C48A1E', i: 'music', n: 'Audio' },
  sheet: { c: '#3D8E5F', i: 'file-spreadsheet', n: 'Spreadsheet' },
  doc: { c: '#3B82C4', i: 'file-text', n: 'Document' },
  html: { c: '#C48A1E', i: 'file-code', n: 'HTML' },
  code: { c: '#C48A1E', i: 'file-code', n: 'Code' },
  other: { c: '#6B7280', i: 'file', n: 'File' },
};
export function fileType(name) {
  const e = (name.split('.').pop() || '').toLowerCase();
  if (['mp4', 'mov', 'm4v', 'webm', 'mkv', 'avi', 'mts', 'm2ts'].includes(e)) return 'video';
  if (['mp3', 'm4a', 'wav', 'ogg', 'flac', 'aac'].includes(e)) return 'audio';
  if (['avif', 'heif'].includes(e)) return 'img';
  if (e === 'fig') return 'fig';
  if (e === 'pdf') return 'pdf';
  if (['zip', 'rar', '7z'].includes(e)) return 'zip';
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'heic'].includes(e)) return 'img';
  if (['xlsx', 'xls', 'csv', 'numbers'].includes(e)) return 'sheet';
  if (['doc', 'docx', 'txt', 'md', 'pages', 'rtf'].includes(e)) return 'doc';
  if (['js', 'ts', 'json', 'html', 'css', 'py'].includes(e)) return 'code';
  return 'other';
}
const fileSizeUnits = ['B', 'KB', 'MB', 'GB', 'TB'];
const fileSizeFormats = new Map();
export function fsize(bytes, fallback = '—') {
  let amount = typeof bytes === 'number' ? bytes : Number(String(bytes ?? '').trim() || NaN);
  let unit = 0;
  if (!Number.isFinite(amount) || amount < 0) {
    const legacy = /^(\d+(?:[.,]\d+)?)\s+(B|KB|MB|GB|TB)$/.exec(fallback);
    if (!legacy) return fallback || '—';
    amount = Number(legacy[1].replace(',', '.'));
    unit = fileSizeUnits.indexOf(legacy[2]);
  } else {
    while (amount >= 1024 && unit < fileSizeUnits.length - 1) {
      amount /= 1024;
      unit++;
    }
  }
  const digits = amount >= 100 || unit === 0 ? 0 : amount >= 10 ? 1 : 2;
  const language = locale();
  const key = `${language}:${digits}`;
  if (!fileSizeFormats.has(key)) fileSizeFormats.set(key, new Intl.NumberFormat(language, { maximumFractionDigits: digits }));
  return `${fileSizeFormats.get(key).format(amount)} ${fileSizeUnits[unit]}`;
}
export function filePrev(f) {
  const t = FT[f.type] || FT.other;
  let art;
  if (f.type === 'img')
    art = `<div class="art" style="padding:0;overflow:hidden;background:linear-gradient(135deg,color-mix(in srgb,${t.c} 35%,var(--surface)),color-mix(in srgb,${t.c} 10%,var(--surface)))"><svg viewBox="0 0 100 60" preserveAspectRatio="none" style="width:100%;height:100%"><path d="M0 60 L30 28 L52 46 L70 32 L100 58 L100 60Z" fill="color-mix(in srgb,${t.c} 45%,var(--surface))"/><circle cx="76" cy="16" r="7" fill="color-mix(in srgb,${t.c} 30%,var(--surface))"/></svg></div>`;
  else if (f.type === 'sheet') art = `<div class="art" style="display:grid;grid-template-columns:repeat(4,1fr);gap:3px">${'<i></i>'.repeat(20)}</div>`;
  else if (f.type === 'fig')
    art = `<div class="art" style="flex-direction:row;gap:6px"><div style="flex:1;display:flex;flex-direction:column;gap:5px"><i class="h"></i><i></i><i style="width:70%"></i><i style="height:18px;background:color-mix(in srgb,${t.c} 20%,var(--surface))"></i></div><div style="width:34%;border-radius:3px;background:color-mix(in srgb,${t.c} 14%,var(--surface))"></div></div>`;
  else if (f.type === 'zip') art = `<div style="color:${t.c}">${ic('folder-archive', 30)}</div>`;
  else art = `<div class="art"><i class="h"></i><i></i><i></i><i style="width:80%"></i><i></i><i style="width:60%"></i></div>`;
  const ext = (f.name.split('.').pop() || '').slice(0, 4);
  return `<div class="fprev" ${canLoadThumbnail(f) ? `data-file-thumb="${esc(f.id)}"` : ''}>${art}<span class="ext">${esc(ext)}</span></div>`;
}
