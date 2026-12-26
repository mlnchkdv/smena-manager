/* ---------- CALENDAR ---------- */
import { MONL, TODAY, WD, addD, diffD, esc, fmtDate, iso, parse } from '../core/utils.js';
import { calendarMode } from '../core/calendar-preferences.js';
import { startOfWeek } from '../core/calendar-layout.js';
import { ic } from '../core/icons.js';
import { S, allTasks, pColor, proj } from '../core/store.js';
import { av, prIcon, stIcon } from '../ui/helpers.js';
import { A } from '../actions/actions.js';
import { fxc, render } from '../shell/render.js';
import { applyView, viewOf, viewToolbar } from '../shell/view-engine.js';
import { calendarItemsForView, nearestSchedule, scheduleDates } from '../core/calendar-data.js';
import { calendarPlanItem } from '../ui/calendar-plan-item.js';
import { isRussian, t } from '../core/i18n.js';
import { disclosureAttributes } from '../ui/disclosure.js';
import { segmentedControl } from '../ui/segmented-control.js';

A.toggleCalendarControls = () => {
  S.ui.calendarControlsOpen = !S.ui.calendarControlsOpen;
  render();
};
A.jumpSchedule = el => {
  S.ui.calAgendaAnchor = el.dataset.date;
  rememberScheduleDate(el.dataset.date);
  render();
  document.querySelector('[data-calendar-anchor]')?.focus();
};
function emptyAgenda(ts, opt, start) {
  const next = nearestSchedule(ts, opt, start),
    layers = S.prefs.calendarLayers ?? 3;
  const labels = [t('Tasks'), opt.events ? t('Events') : '', t('Milestones'), t('Project deadlines')].filter((l, i) => l && layers & (1 << i));
  const undated = ts.filter(t => !t.due && t.status !== 'done');
  return `<div class="stack"><p role="status">No dates in the selected calendar layers this month.</p><span class="hint" translate="no">${labels.join(' · ') || (isRussian() ? 'Выберите слои' : 'Choose layers')}</span><div class="row" style="flex-wrap:wrap"><button class="btn btn-secondary" data-a="calNav" data-d="0">Today</button>${next ? `<button class="btn btn-secondary" data-a="jumpSchedule" data-date="${esc(next)}" translate="no">${isRussian() ? 'Ближайшая дата' : 'Nearest date'} · ${fmtDate(next)}</button>` : ''}</div>${undated.length && !next ? `<details><summary translate="no">${isRussian() ? 'Задачи без срока' : 'Undated tasks'} · ${undated.length}</summary>${undated.map(t => `<button class="addrow" data-a="openTask" data-id="${esc(t.id)}" translate="no">${esc(t.title)}</button>`).join('')}</details>` : ''}</div>`;
}
import { enterSchedule, rememberScheduleDate } from '../core/schedule-date.js';
export function calendarHtml(ts, opt = {}) {
  enterSchedule();
  const cur = parse(S.ui.calDate);
  const mode = calendarMode();
  const itemsOn = ds => calendarItemsForView(ts, ds, opt);
  const addTask = (ds, extraClass = '') =>
    `<button class="ibtn ibtn-xs${extraClass}" data-a="newTask" data-due="${ds}" ${opt.project ? `data-project="${opt.project}"` : ''} aria-label="${esc(`${isRussian() ? 'Добавить задачу на' : 'Add task on'} ${fmtDate(ds)}`)}">${ic('plus', 13)}</button>`;
  const wdn = Array.from({ length: 7 }, (_, i) => WD[(i + S.prefs.weekStart) % 7]);
  const chip = it => {
    if (it.milestone || it.deadline) return calendarPlanItem(it);
    if (it.ev) {
      const p = proj(it.ev.project);
      return `<button class="cev event" translate="no" style="--c:${pColor(p)}" data-a="pop" data-pop="event" data-id="${it.ev.id}" title="${esc(it.ev.title)} · ${it.ev.time}"><span class="num faint" style="font-size:11px">${it.ev.time}</span><span class="trunc">${esc(it.ev.title)}</span><span class="cal-item-project">${esc(p.name)}</span></button>`;
    }
    const t = it.t;
    const p = proj(t.project);
    return `<button class="cev ${t.status === 'done' ? 'done' : ''}${fxc('moved', t.id)}" style="--c:${pColor(p)}" draggable="true" data-drag-cal="${t.id}" data-a="openTask" data-id="${t.id}" data-ctx="task" title="${esc(t.title)}">${t.status === 'done' ? stIcon('done', 11) : prIcon(t.priority, 11)}<span class="trunc" translate="no">${esc(t.title)}</span><span class="cal-item-project" translate="no">${esc(p.name)}</span>${av(t.assignee, '', false)}</button>`;
  };
  let label, body;
  if (mode === 'agenda') {
    label = `${MONL[cur.getMonth()]} ${cur.getFullYear()}`;
    const dates = Array.from({ length: new Date(cur.getFullYear(), cur.getMonth() + 1, 0).getDate() }, (_, i) =>
      iso(new Date(cur.getFullYear(), cur.getMonth(), i + 1)),
    );
    const mobile = innerWidth <= 640;
    const scheduled = scheduleDates(ts, opt).filter(ds => ds >= dates[0] && (mobile || ds <= dates.at(-1)));
    const anchor = S.ui.calAgendaAnchor || (dates.includes(iso(TODAY)) ? iso(TODAY) : null);
    const target = anchor ? scheduled.find(ds => ds >= anchor) || scheduled.at(-1) : null;
    const day = ds =>
      `<section data-cal-date="${ds}" ${target === ds ? 'data-calendar-anchor tabindex="-1"' : ''}>${target === ds && ds !== anchor ? `<p class="hint" role="status">${ds > anchor ? 'Next scheduled day' : 'No later items. Showing the nearest earlier items.'}</p>` : ''}<h3>${fmtDate(ds, true)}</h3>${itemsOn(ds).map(chip).join('')}</section>`;
    const earlier = target ? scheduled.filter(ds => ds < target) : [];
    const upcoming = target ? scheduled.filter(ds => ds >= target) : scheduled;
    const more = mobile && upcoming[7];
    const jump = more
      ? `<button class="btn btn-secondary" data-a="jumpSchedule" data-date="${esc(more)}" translate="no">${isRussian() ? 'Далее' : 'Next'} · ${fmtDate(more, true)}${ic('arrow-right', 14)}</button>`
      : '';
    body = `<div class="cal-agenda">${earlier.length ? `<details class="cal-agenda-earlier" ${disclosureAttributes('calendar-earlier:' + S.ui.calDate)}><summary><span>Earlier days</span> · ${earlier.length}</summary>${earlier.map(day).join('')}</details>` : ''}${(mobile ? upcoming.slice(0, 7) : upcoming).map(day).join('') || emptyAgenda(ts, opt, dates[0])}${jump}</div>`;
  } else if (mode === 'month') {
    label = `${MONL[cur.getMonth()]} ${cur.getFullYear()}`;
    const first = new Date(cur.getFullYear(), cur.getMonth(), 1);
    const start = startOfWeek(first);
    const days = new Date(cur.getFullYear(), cur.getMonth() + 1, 0).getDate();
    const weeks = Math.ceil((diffD(first, start) + days) / 7);
    const trimmed = Array.from({ length: weeks * 7 }, (_, i) => addD(start, i));
    body = `<div class="cal-h">${wdn.map(d => `<div>${d}</div>`).join('')}</div>
      <div class="cal-g" style="grid-template-rows:repeat(${weeks},minmax(0,1fr));--cal-weeks:${weeks}">${trimmed
        .map(d => {
          const ds = iso(d);
          const items = itemsOn(ds);
          const today = diffD(d, TODAY) === 0;
          return `<div class="cday ${d.getMonth() !== cur.getMonth() ? 'out' : ''} ${today ? 'today' : ''}" data-drop-day="${ds}">
          <button class="cal-day-open" data-a="pop" data-pop="daylist" data-date="${ds}" data-key="${opt.key || ''}" data-project="${opt.project || ''}" data-events="${opt.events ? '1' : '0'}" aria-label="${esc(t('View day'))}: ${fmtDate(ds)}${items.length ? ` · ${items.length}` : ''}"><span class="dn" ${today ? 'aria-current="date"' : ''}>${d.getDate()}</span><span class="cal-day-count" aria-hidden="true">${items.length || ''}</span></button>
          ${addTask(ds, ' add')}
          ${items.slice(0, 3).map(chip).join('')}
          ${items.length > 3 ? `<button class="cmore" data-a="pop" data-pop="daylist" data-date="${ds}" data-key="${opt.key || ''}" data-project="${opt.project || ''}" data-events="${opt.events ? '1' : '0'}">+${items.length - 3} more</button>` : ''}
        </div>`;
        })
        .join('')}</div>`;
  } else {
    const ws = startOfWeek(cur);
    const days = Array.from({ length: 7 }, (_, i) => addD(ws, i));
    label = `${fmtDate(iso(days[0]))} – ${fmtDate(iso(days[6]))}, ${days[6].getFullYear()}`;
    body = `<div class="week">${days
      .map(d => {
        const ds = iso(d);
        const items = itemsOn(ds).sort((a, b) => (a.ev ? 0 : 1) - (b.ev ? 0 : 1));
        const today = diffD(d, TODAY) === 0;
        return `<div class="wcol${items.length ? '' : ' is-empty'}"><div class="wcol-h ${today ? 'today' : ''}"><span class="n">${d.getDate()}</span><span class="muted" style="font-size:12px">${WD[d.getDay()]}</span><span class="sp"></span>${addTask(ds)}</div>
        <div class="wcol-b" data-drop-day="${ds}">${
          items
            .map(it => {
              if (it.milestone || it.deadline) return calendarPlanItem(it, 'wcard');
              if (it.ev) {
                const p = proj(it.ev.project);
                return `<button class="wcard event" translate="no" style="--c:${pColor(p)}" data-a="pop" data-pop="event" data-id="${it.ev.id}"><span class="t"><span class="pdot" style="--c:${pColor(p)};border-radius:50%"></span>${esc(it.ev.title)}</span><span class="m">${ic('clock', 11)}${it.ev.time} · ${esc(p.name)}</span></button>`;
              }
              const t = it.t;
              const p = proj(t.project);
              return `<button class="wcard${fxc('moved', t.id)}" style="--c:${pColor(p)}" draggable="true" data-drag-cal="${t.id}" data-a="openTask" data-id="${t.id}" data-ctx="task"><span class="t" translate="no" style="${t.status === 'done' ? 'text-decoration:line-through;color:var(--text-3)' : ''}"><span class="pdot" style="--c:${pColor(p)}"></span>${esc(t.title)}</span><span class="m">${stIcon(t.status, 11)}${prIcon(t.priority, 11)}<span class="trunc grow" translate="no">${esc(p.name)}</span>${av(t.assignee, 'sm', false)}</span></button>`;
            })
            .join('') || '<span class="faint" style="font-size:12px;padding:4px">No tasks</span>'
        }</div></div>`;
      })
      .join('')}</div>`;
  }
  const currentPeriod =
    mode === 'week' ? diffD(startOfWeek(cur), startOfWeek(TODAY)) === 0 : cur.getMonth() === TODAY.getMonth() && cur.getFullYear() === TODAY.getFullYear();
  const projs = [...new Set(ts.map(t => t.project))].map(proj).filter(Boolean);
  const layerCount = [1, 2, 4, 8].filter(bit => (S.prefs.calendarLayers ?? 3) & bit).length;
  return `<div class="cal ${S.ui.calendarControlsOpen ? 'controls-open' : ''}">
    <div class="toolbar cal-toolbar" style="gap:8px">
      <div class="cal-navigation">
      ${currentPeriod ? '' : '<button class="btn btn-secondary btn-sm cal-today-trigger" data-a="calNav" data-d="0">Today</button>'}
      <div class="row" style="gap:0"><button class="ibtn ibtn-sm" data-a="calNav" data-d="-1" aria-label="Previous">${ic('chevron-left', 16)}</button><button class="ibtn ibtn-sm" data-a="calNav" data-d="1" aria-label="Next">${ic('chevron-right', 16)}</button></div>
      <h2 style="font-size:15px;font-weight:600;margin:0 4px;letter-spacing:-.01em" aria-live="polite">${label}</h2><button class="ibtn cal-settings-toggle" data-a="toggleCalendarControls" aria-label="${t('Calendar view')}" aria-expanded="${!!S.ui.calendarControlsOpen}"> ${ic('sliders-horizontal', 16)}<span translate="no">${isRussian() ? 'Вид' : 'View'}</span></button>
      </div>
      <span class="sp"></span>
      ${
        !opt.project && projs.length > 1
          ? `<span class="row hide-m cal-legend" style="gap:10px;font-size:11.5px;color:var(--text-2);margin-right:8px">${projs
              .slice(0, 5)
              .map(p => `<span class="row" translate="no" style="gap:4px"><span class="pdot" style="--c:${pColor(p)}"></span>${esc(p.name)}</span>`)
              .join('')}</span>`
          : ''
      }
      ${segmentedControl({
        label: 'Calendar view',
        key: 'calMode',
        value: mode,
        className: 'cal-views',
        items: [
          ['month', 'Month'],
          ['week', 'Week'],
          ['agenda', 'Agenda'],
        ],
      })}
    <details class="calendar-layers ui-menu" ${disclosureAttributes('calendar-layers')}><summary class="btn btn-ghost btn-sm" aria-label="${esc(t('Calendar layers'))}: ${layerCount} / 4" title="${esc(t('Calendar layers'))}">${ic('layers', 14)}<span class="hide-m">Calendar layers</span><span class="badge" aria-hidden="true">${layerCount}/4</span></summary><div>${[
      [1, 'Tasks'],
      [2, 'Events'],
      [4, 'Milestones'],
      [8, 'Project deadlines'],
    ]
      .map(
        ([bit, label]) =>
          `<label class="row"><input type="checkbox" data-in="calendarLayer" data-bit="${bit}" ${(S.prefs.calendarLayers ?? 3) & bit ? 'checked' : ''}>${t(label)}</label>`,
      )
      .join(
        '',
      )}<p class="hint">Task filters apply to tasks. The project filter applies to every layer. Dates without a time stay on their original day.</p></div></details></div><div class="cal-type-legend hint${layerCount ? ' has-layers' : ''}" role="status">${
      [
        [1, 'circle-check', 'Tasks'],
        [2, 'clock', 'Events'],
        [4, 'diamond', 'Milestones'],
        [8, 'flag', 'Project deadlines'],
      ]
        .filter(([bit]) => (S.prefs.calendarLayers ?? 3) & bit)
        .map(([, icon, label]) => `<span>${ic(icon, 12)}${t(label)}</span>`)
        .join('') || t('All calendar layers are hidden.')
    }</div>
    ${body}
  </div>`;
}
export function pageWsCalendar() {
  const key = 'cal';
  const v = viewOf(key);
  return `<div class="page flush calendar-page"><div class="ph"><div><h1>Calendar</h1><p>Deadlines and events across every project.</p></div><div class="acts"><button class="btn btn-primary" data-a="newTask" aria-label="New task">${ic('plus', 14)}<span class="hide-m">New task</span></button></div></div>
  ${viewToolbar(key, { group: false, compact: true, calendar: true })}${calendarHtml(applyView(allTasks(), v), { key, events: true })}</div>`;
}
