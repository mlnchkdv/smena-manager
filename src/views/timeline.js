import { A } from '../actions/actions.js';
import { isRussian } from '../core/i18n.js';
import { render } from '../shell/render.js';
import { pageIntroduction } from '../ui/page-introduction.js';
/* ---------- TIMELINE ---------- */
import { $, MON, MONL, TODAY, addD, diffD, esc, fmtDate, dateFormat, parse, iso } from '../core/utils.js';
import { ic } from '../core/icons.js';
import { D, S, allTasks, canSee, pColor, proj, task, taskProg, visibleProjects } from '../core/store.js';
import { av, empty, stIcon } from '../ui/helpers.js';
import { applyView, groupTasks, viewOf, viewToolbar } from '../shell/view-engine.js';
import { startOfWeek } from '../core/calendar-layout.js';
import { timelineMilestones } from '../shared/timeline-scope.js';
import { listWindow } from '../shared/list-window.js';
import { paginationHtml } from '../ui/pagination.js';
import { timelineAnchorPage, timelineContextKey } from '../shared/timeline-page.js';
import { collectionOptions } from '../ui/collection-layout.js';

export const timelineListMode = () =>
  S.ui.tlPresentation ? S.ui.tlPresentation === 'list' : (document.querySelector('.main')?.clientWidth || innerWidth) <= 640;
const listMode = timelineListMode;

A.tlLocate = el => focusTimelineDate(el.dataset.date);
import { enterSchedule, rememberScheduleDate } from '../core/schedule-date.js';
export function tlControls(key = 'timeline') {
  enterSchedule();
  const options = `<div class="seg" role="group" aria-label="Timeline presentation"><button class="${listMode() ? 'on' : ''}" aria-pressed="${listMode()}" data-a="set" data-k="tlPresentation" data-v="list">List</button><button class="${!listMode() ? 'on' : ''}" aria-pressed="${!listMode()}" data-a="set" data-k="tlPresentation" data-v="chart">Timeline</button></div>${
    listMode()
      ? ''
      : `<div class="seg" role="group" aria-label="Timeline scale">${[
          ['week', 'Weeks'],
          ['month', 'Months'],
        ]
          .map(
            ([k, n]) =>
              `<button class="${S.ui.tlZoom === k ? 'on' : ''}" aria-pressed="${S.ui.tlZoom === k}" data-a="set" data-k="tlZoom" data-v="${k}">${n}</button>`,
          )
          .join(
            '',
          )}</div><label class="label" for="timeline-group">Group by</label><select id="timeline-group" class="select" data-in="tlGroup" aria-label="Group by">${[
          ['status', 'Status'],
          ['assignee', 'Assignee'],
          ['project', 'Project'],
          ['none', 'No grouping'],
        ]
          .map(([k, n]) => `<option value="${k}" ${S.ui.tlGroup === k ? 'selected' : ''}>${n}</option>`)
          .join('')}</select>`
  }`;
  return `${collectionOptions(options, { key: `timeline:${key}`, label: 'Timeline view', active: !listMode() && S.ui.tlZoom === 'month' })}<label class="tl-date-display"><span aria-hidden="true" translate="no">${esc(fmtDate(S.ui.tlAnchor || iso(TODAY), true))}${ic('calendar', 14)}</span><input type="date" class="input tl-date-picker" data-in="tlAnchor" value="${S.ui.tlAnchor || iso(TODAY)}" aria-label="Focus date"></label><button class="btn btn-ghost" data-a="tlToday" aria-label="Today" title="Today">${ic('crosshair', 14)}<span class="hide-m">Today</span></button>`;
}
const missingDates = () =>
  isRussian() ? 'Укажите срок задачи или дату этапа. Дата начала необязательна.' : 'Add a task due date or a milestone date. A start date is optional.';
export function timelineHtml(ts, key, p) {
  const previous = document.getElementById('tl-right');
  if (previous?.dataset.viewportKey && !S.ui.tlResetPosition) rememberTimelinePosition(previous);
  if (listMode()) {
    const items = [
      ...ts.filter(t => t.due).map(t => ({ date: t.due, task: t })),
      ...timelineMilestones(ts, visibleProjects().filter(canSee), p).map(m => ({ date: m.date, milestone: m })),
    ].sort((a, b) => a.date.localeCompare(b.date));
    const anchor = S.ui.tlAnchor || iso(TODAY);
    const anchorKey = timelineContextKey(key, anchor, items);
    const anchored = timelineAnchorPage(items, anchor);
    if (anchored.afterLast) items.sort((a, b) => b.date.localeCompare(a.date));
    S.ui.listPages ||= {};
    if (S.ui.tlAnchorKey !== anchorKey) {
      S.ui.tlAnchorKey = anchorKey;
      S.ui.listPages.timeline = anchored.afterLast ? 0 : anchored.page;
    }
    const page = listWindow(items, S.ui.listPages.timeline, 60);
    const nextIndex = page.items.findIndex(item => item.date >= anchor);
    const focusIndex = anchored.afterLast ? 0 : nextIndex < 0 ? Math.max(0, page.items.length - 1) : nextIndex;
    const nearest = page.items[focusIndex]?.date;
    const anchorHint =
      nearest && nearest !== anchor && !anchored.afterLast
        ? `<p class="hint" role="status" translate="no">${isRussian() ? 'Ближайшие события к дате' : 'Nearest events to'} ${fmtDate(anchor, true)}</p>`
        : '';
    const dates = page.items.map(item => item.date);
    const first = dates[anchored.afterLast ? dates.length - 1 : 0];
    const last = dates[anchored.afterLast ? 0 : dates.length - 1];
    const pageRange = first
      ? `<p class="hint" translate="no">${isRussian() ? 'Даты на странице' : 'Dates on this page'} · ${agendaRange(first, last)}</p>`
      : '';
    return `<div class="tl-agenda" data-keep="timeline-agenda:${key}">${pageRange}${anchorHint}${anchored.afterLast ? '<p class="hint" role="status">No later items. Showing the nearest earlier items.</p>' : ''}${
      page.items
        .map((item, i) => {
          const m = item.milestone;
          const project = m?.p || proj(item.task?.project);
          const focused = i === focusIndex ? ' data-tl-focus tabindex="-1"' : '';
          const groupStart = i === 0 || page.items[i - 1].date !== item.date;
          return `${groupStart ? `<h3 class="hint"${focused}>${fmtDate(item.date, true)}</h3>` : ''}<button class="tl-agenda-item"${groupStart ? '' : focused} ${m ? `data-a="go" data-r="project" data-id="${project?.id || ''}" data-tab="overview"` : `data-a="openTask" data-id="${item.task.id}"`}><span>${m ? ic('diamond', 15) : stIcon(item.task.status, 15)}</span><span class="grow min0"><strong translate="no">${esc(m?.name || item.task.title)}</strong><span class="hint" translate="no">${esc(project?.name || '')}${item.task?.start && item.task.start < item.date ? ' · ' + agendaRange(item.task.start, item.date) : m ? ' · ' + (isRussian() ? 'Этап' : 'Milestone') : ''}</span></span>${m ? '' : av(item.task.assignee, 'sm', false)}</button>`;
        })
        .join('') || empty('calendar', 'Nothing on the timeline', missingDates())
    }${paginationHtml(page, 'timeline')}</div>`;
  }
  const dw = S.ui.tlZoom === 'week' ? 32 : 11;
  const rs = startOfWeek(addD(parse(S.ui.tlAnchor || iso(TODAY)), S.ui.tlZoom === 'week' ? -21 : -56));
  const nDays = S.ui.tlZoom === 'week' ? 7 * 13 : 7 * 34;
  const X = ds => diffD(parse(ds), rs) * dw;
  const g = S.ui.tlGroup;
  const groups = groupTasks(
    ts.filter(t => t.due),
    g === 'project' && p ? 'status' : g,
  ).filter(G => G.tasks.length);
  const rows = [];
  const ms = timelineMilestones(ts, visibleProjects().filter(canSee), p);
  if (ms.length) rows.push({ type: 'ms' });
  groups.forEach(G => {
    if (g !== 'none') rows.push({ type: 'g', G });
    G.tasks.sort((a, b) => ((a.start || a.due) > (b.start || b.due) ? 1 : -1)).forEach(t => rows.push({ type: 't', t }));
  });
  const tabletRows = matchMedia('(min-width: 641px) and (max-width: 1024px)').matches;
  const RH = tabletRows ? 90 : innerWidth <= 640 || matchMedia('(pointer: coarse)').matches ? 48 : 36;
  const H = rows.length * RH;
  const W = nDays * dw;
  const rowY = {};
  rows.forEach((r, i) => {
    if (r.type === 't') rowY[r.t.id] = i * RH + RH / 2;
  });
  // header
  let months = [],
    cm = null;
  for (let i = 0; i < nDays; i++) {
    const d = addD(rs, i);
    const k = d.getMonth() + '-' + d.getFullYear();
    if (k !== cm) {
      months.push({ d, i, n: 0 });
      cm = k;
    }
    months[months.length - 1].n++;
  }
  const days =
    S.ui.tlZoom === 'week'
      ? Array.from({ length: nDays }, (_, i) => {
          const d = addD(rs, i);
          return `<div style="width:${dw}px" class="${diffD(d, TODAY) === 0 ? 'today' : ''}">${d.getDate()}</div>`;
        }).join('')
      : Array.from({ length: nDays / 7 }, (_, i) => {
          const d = addD(rs, i * 7);
          return `<div style="width:${dw * 7}px">${MON[d.getMonth()]} ${d.getDate()}</div>`;
        }).join('');
  const weekend =
    S.ui.tlZoom === 'week'
      ? Array.from({ length: nDays }, (_, i) => {
          const d = addD(rs, i);
          return d.getDay() === 0 || d.getDay() === 6 ? `<div class="tl-we" style="left:${i * dw}px;width:${dw}px"></div>` : '';
        }).join('')
      : '';
  const glines = Array.from({ length: nDays / 7 }, (_, i) => `<div class="tl-gl" style="left:${i * 7 * dw}px"></div>`).join('');
  const bars = rows
    .map((r, i) => {
      const y = i * RH;
      if (r.type === 'g') return `<div class="tl-rowbg g" style="top:${y}px"></div>`;
      if (r.type === 'ms') return `<div class="tl-rowbg" style="top:${y}px"></div>` + msLane(ms, X, dw, y);
      const t = r.t;
      const pp = proj(t.project);
      const s = t.start && t.start <= t.due ? t.start : t.due;
      const x = X(s);
      const w = Math.max(dw, (diffD(parse(t.due), parse(s)) + 1) * dw);
      const c = g === 'status' || g === 'none' ? pColor(pp) : `var(--st-${t.status})`;
      const inside = w > 110;
      return `<div class="tl-rowbg" style="top:${y}px"></div><div class="bar ${t.status === 'done' ? 'done' : ''}" style="--c:${c};left:${x}px;top:${y + 7}px;width:${w}px" data-event-date="${esc(t.due)}" data-bar="${t.id}" data-dw="${dw}" data-a="openTask" data-id="${t.id}" data-ctx="task" title="${esc(t.title)} · ${fmtDate(s)} → ${fmtDate(t.due)}"><span class="pf" style="width:${taskProg(t)}%"></span>${inside ? `${av(t.assignee, 'sm', false)}<span class="trunc" translate="no">${esc(t.title)}</span>` : ''}</div>${inside ? '' : `<div class="bar-lbl" style="left:${x + w + 8}px;top:${y + 10}px" translate="no">${esc(t.title)}</div>`}`;
    })
    .join('');
  // dependency paths
  const deps = ts
    .flatMap(t =>
      t.deps
        .filter(d => rowY[d] != null && rowY[t.id] != null)
        .map(d => {
          const a = task(d);
          const x1 = X(a.due) + dw;
          const y1 = rowY[d];
          const s = t.start && t.start <= t.due ? t.start : t.due;
          const x2 = X(s);
          const y2 = rowY[t.id];
          const mx = Math.max(x1 + 10, x2 - 10);
          return `<path d="M${x1} ${y1} C ${mx} ${y1}, ${Math.min(x1 + 10, x2 - 10)} ${y2}, ${x2 - 1} ${y2}" fill="none" stroke="var(--text-3)" stroke-width="1.3" stroke-dasharray="${x2 < x1 ? '3 3' : ''}"/><path d="M${x2 - 6} ${y2 - 3.5} L${x2 - 1} ${y2} L${x2 - 6} ${y2 + 3.5}" fill="none" stroke="var(--text-3)" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>`;
        }),
    )
    .join('');
  const left = rows
    .map(r => {
      if (r.type === 'ms') return `<div class="tl-row g">${ic('diamond', 12)}Milestones<span class="faint" style="font-weight:500">${ms.length}</span></div>`;
      if (r.type === 'g')
        return `<div class="tl-row g">${r.G.html || ''}${esc(r.G.name)}<span class="faint" style="font-weight:500">${r.G.tasks.length}</span></div>`;
      const t = r.t;
      return `<div class="tl-row" role="group" tabindex="-1" data-a="openTask" data-id="${t.id}">${stIcon(t.status, 13)}<button class="trunc grow tl-task-title" data-a="openTask" data-id="${t.id}" style="${t.status === 'done' ? 'color:var(--text-3)' : ''}" translate="no" title="${esc(t.title)}"><span>${esc(t.title)}</span></button>${t.subtasks.length ? `<span class="faint num" style="font-size:11px">${t.subtasks.filter(s => s.done).length}/${t.subtasks.length}</span>` : ''}<button class="btn btn-ghost btn-sm tl-locate" data-a="tlLocate" data-date="${esc(t.due)}" aria-label="${isRussian() ? 'Показать срок' : 'Locate date'}: ${esc(t.title)} · ${fmtDate(t.due)}" title="${isRussian() ? 'Показать срок' : 'Locate date'}">${ic('locate', 12)}${fmtDate(t.due)}</button>${av(t.assignee, 'sm')}</div>`;
    })
    .join('');
  if (!rows.length)
    return empty(
      'chart-gantt',
      'Nothing on the timeline',
      missingDates(),
      `<button class="btn btn-primary btn-sm" data-a="newTask" ${p ? `data-project="${p.id}"` : ''}>${ic('plus', 14)}New task</button>`,
    );
  const todayX = diffD(TODAY, rs) * dw;
  return `<div class="tl" style="--tl-row-height:${RH}px" data-tl-today="${todayX}" data-tl-anchor="${X(S.ui.tlAnchor || iso(TODAY))}" data-tl-key="${key}">
    <div class="tl-left"><div class="tl-head">Task</div><div class="tl-rows" id="tl-rows">${left}<div style="height:40px"></div></div></div>
    <button class="btn btn-secondary tl-nearest" data-a="tlLocate" hidden>${isRussian() ? 'К ближайшему событию' : 'Nearest event'}</button>
    <div class="tl-right" id="tl-right" data-keep="tl:${key}:${S.ui.tlZoom}:${S.ui.tlAnchor || ''}">
      <div class="tl-head" style="width:${W}px"><div class="tl-months">${months.map(m => `<div style="width:${m.n * dw}px"><span>${MONL[m.d.getMonth()]} ${m.d.getFullYear()}</span></div>`).join('')}</div><div class="tl-days">${days}</div></div>
      <div class="tl-grid" style="width:${W}px;height:${H + 40}px">
        ${weekend}${glines}
        <div class="tl-today" style="left:${todayX + dw / 2}px" title="Today"></div>
        ${bars}
        <svg class="tl-deps" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">${deps}</svg>
      </div>
    </div>
  </div>`;
}
/* Milestone lane: one diamond per date (same-day milestones merge), and each label may only use
   the room up to the next diamond. Long names are cut with an ellipsis, cramped ones show just the
   diamond; the full name and date are always in the hover tooltip. Labels never overlap. */
export function msLane(ms, X, dw, y) {
  const byDate = {};
  ms.forEach(m => (byDate[m.date] ||= []).push(m));
  const pts = Object.entries(byDate)
    .sort(([a], [b]) => (a > b ? 1 : -1))
    .map(([date, list]) => ({ date, list, x: X(date) + dw / 2 }));
  return pts
    .map((pt, i) => {
      const room = (pts[i + 1] ? pts[i + 1].x : Infinity) - pt.x - 24;
      const first = pt.list[0];
      const name = first.name + (pt.list.length > 1 ? ` +${pt.list.length - 1}` : '');
      const tip = pt.list.map(m => m.name + (m.p ? ` (${m.p.name})` : '')).join(' · ') + ' · ' + fmtDate(pt.date);
      const label = room >= 28 ? `<span class="ms-l" style="max-width:${Number.isFinite(room) ? Math.round(room) + 'px' : 'none'}">${esc(name)}</span>` : '';
      const complete = pt.list.every(milestone => milestone.completed);
      const overdue = !complete && diffD(parse(pt.date), TODAY) < 0;
      const color = complete ? 'var(--green)' : overdue ? 'var(--red)' : first.p ? pColor(first.p) : '';
      const state = complete ? ' · Completed' : overdue ? ' · Overdue' : '';
      return `<div class="ms-w ${complete ? 'done' : overdue ? 'overdue' : ''}" style="left:${pt.x - 6}px;top:${y + 9}px" data-event-date="${esc(pt.date)}" data-tip="${esc(tip + state)}" tabindex="0" aria-label="Milestone: ${esc(tip + state)}"><span class="ms" style="${color ? `background:${color}` : ''}"></span>${label}</div>`;
    })
    .join('');
}
export function tlAfter() {
  const r = $('#tl-right'),
    l = $('#tl-rows');
  if (!r || !l) return;
  const k = JSON.stringify([S.ui.currentUser?.id, D().ws.id || D().ws.url, $('.tl').dataset.tlKey, S.ui.tlZoom, S.ui.tlAnchor || '']);
  r.dataset.viewportKey = k;
  const savedPosition = S.ui.tlPositions?.[k];
  r.scrollLeft = !S.ui.tlResetPosition && savedPosition ? savedPosition.left : Math.max(0, +$('.tl').dataset.tlAnchor - 160);
  r.scrollTop = !S.ui.tlResetPosition && savedPosition ? savedPosition.top : 0;
  S.ui.tlResetPosition = false;
  const nearest = r.parentElement.querySelector('.tl-nearest');
  const events = Array.from(r.querySelectorAll('[data-event-date]'), el => ({
    date: el.dataset.eventDate,
    start: el.offsetLeft,
    end: el.offsetLeft + (el.matches('.bar') ? el.offsetWidth : 12),
  }));
  const updateNearest = () => {
    const start = r.scrollLeft,
      end = start + r.clientWidth;
    let distance = Infinity;
    for (const event of events) {
      const gap = Math.max(start - event.end, event.start - end, 0);
      if (gap < distance) {
        distance = gap;
        nearest.dataset.date = event.date;
      }
      if (!gap) break;
    }
    nearest.hidden = !Number.isFinite(distance) || distance === 0;
  };
  updateNearest();
  rememberTimelinePosition(r);
  r.onscroll = () => {
    if (!r.isConnected) return;
    updateNearest();
    // Keep the day under the timeline anchor when switching back to the calendar.
    const delta = Math.round((r.scrollLeft + 160 - Number(r.closest('.tl').dataset.tlAnchor)) / (S.ui.tlZoom === 'week' ? 32 : 11));
    S.ui.calDate = iso(addD(parse(S.ui.tlAnchor || iso(TODAY)), delta));
    S.ui.calAgendaAnchor = null;
    l.scrollTop = r.scrollTop;
    rememberTimelinePosition(r);
  };
  l.scrollTop = r.scrollTop;
}
function rememberTimelinePosition(element) {
  const positions = (S.ui.tlPositions ||= {});
  positions[element.dataset.viewportKey] = { left: element.scrollLeft, top: element.scrollTop };
  if (Object.keys(positions).length > 100) delete positions[Object.keys(positions)[0]];
}
export function pageWsTimeline() {
  const key = 'tl';
  const v = viewOf(key);
  if (!S.ui._tlWsInit) {
    S.ui._tlWsInit = 1;
    S.ui.tlGroup = 'project';
  }
  return `<div class="page flush"><div class="ph compact-page-head"><div><h1>Timeline</h1><p class="page-description">Schedules, dependencies, and milestones across projects.</p></div><div class="acts">${pageIntroduction('Schedules, dependencies, and milestones across projects.')}</div></div>
  ${viewToolbar(key, { group: false, sort: false, extra: tlControls(key) })}${timelineHtml(applyView(allTasks(), v), key, null)}</div>`;
}

export function focusTimelineDate(value = '') {
  if (value && (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(parse(value).getTime()))) return;
  S.ui.calAgendaAnchor = null;
  rememberScheduleDate(value || iso(TODAY));
  render();
  requestAnimationFrame(() => {
    const anchor = document.querySelector('[data-tl-focus]');
    if (anchor) {
      anchor.scrollIntoView({ block: 'start', behavior: 'instant' });
      anchor.focus({ preventScroll: true });
    }
    const chart = $('#tl-right');
    if (chart) chart.scrollTo({ left: Math.max(0, +$('.tl').dataset.tlAnchor - 160), behavior: 'smooth' });
  });
}

function agendaRange(first, last) {
  if (!last || first === last) return fmtDate(first, true);
  const a = parse(first),
    b = parse(last);
  if (dateFormat !== 'MMM d' || a.getFullYear() !== b.getFullYear() || a > b) return fmtDate(first, true) + ' – ' + fmtDate(last, true);
  const short = d => d.toLocaleDateString(isRussian() ? 'ru-RU' : 'en-US', { month: 'short', day: 'numeric' });
  if (a.getMonth() !== b.getMonth()) return short(a) + ' – ' + short(b);
  return isRussian() ? a.getDate() + '–' + short(b) : short(a) + '–' + b.getDate();
}
