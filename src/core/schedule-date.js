import { S } from './store.js';
import { TODAY, iso } from './utils.js';
function scope() {
  return JSON.stringify([S.ui.currentUser?.id, S.ui.activeWorkspace, S.ui.route === 'project' ? S.ui.params.id : null]);
}
export function enterSchedule() {
  const key = scope();
  if (S.ui.scheduleScope === key) return;
  S.ui.scheduleScope = key;
  S.ui.calDate = S.ui.tlAnchor = S.ui.scheduleDates?.[key] || iso(TODAY);
  S.ui.calAgendaAnchor = null;
  S.ui.tlAnchorKey = null;
}
export function rememberScheduleDate(date) {
  (S.ui.scheduleDates ||= {})[scope()] = date;
  S.ui.calDate = S.ui.tlAnchor = date;
  S.ui.tlAnchorKey = null;
  S.ui.tlResetPosition = true;
}
