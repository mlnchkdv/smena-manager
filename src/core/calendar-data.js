import { D, S, visibleProjects, canSee } from './store.js';
import { calendarDayItems } from '../shared/calendar-items.js';
import { matchF, viewOf } from '../shell/view-engine.js';
function viewProjects(opt) {
  const projectFilters = viewOf(opt.key || 'cal').filters.filter(filter => filter.f === 'project');
  const projects = visibleProjects()
    .filter(canSee)
    .filter(p => projectFilters.every(filter => matchF({ project: p.id }, filter)));
  return projects;
}
export function nearestSchedule(tasks, opt, start) {
  const dates = scheduleDates(tasks, opt);
  return dates.find(d => d >= start) || dates.at(-1);
}
export function scheduleDates(tasks, opt) {
  const projects = viewProjects(opt).filter(p => !opt.project || opt.project === p.id);
  const ids = new Set(projects.map(p => p.id)),
    layers = S.prefs.calendarLayers ?? 3;
  const dates = [
    ...(layers & 1 ? tasks.filter(t => ids.has(t.project)).map(t => t.due) : []),
    ...(layers & 2 && opt.events
      ? D()
          .events.filter(e => ids.has(e.project))
          .map(e => e.date)
      : []),
    ...(layers & 4 ? projects.flatMap(p => (p.milestones || []).map(m => m.date)) : []),
    ...(layers & 8 ? projects.map(p => p.due) : []),
  ]
    .filter(Boolean)
    .sort();
  return [...new Set(dates)];
}
export function calendarItemsForView(tasks, date, opt = {}) {
  const projects = viewProjects(opt);
  return calendarDayItems(tasks, opt.events ? D().events : [], date, opt.project, { projects, layers: S.prefs.calendarLayers ?? 3 });
}
