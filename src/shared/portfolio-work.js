export const projectDeadlineOverdue = (project, today) =>
  !project.archived && project.status !== 'complete' && /^\d{4}-\d{2}-\d{2}$/u.test(project.due || '') && project.due < today;

export function portfolioMilestoneTiming(milestone, today, russian = false) {
  const difference =
    milestone && !milestone.completed ? Math.round((Date.parse(today + 'T00:00:00Z') - Date.parse(milestone.date + 'T00:00:00Z')) / 86400000) : 0;
  const days = Math.max(0, difference || 0);
  return {
    days,
    label: days
      ? russian
        ? `Этап просрочен на ${days} дн.`
        : `Milestone ${days} ${days === 1 ? 'day' : 'days'} overdue`
      : milestone?.completed
        ? russian
          ? 'Этап завершён'
          : 'Milestone completed'
        : difference < 0
          ? russian
            ? `Этап через ${-difference} дн.`
            : `Milestone in ${-difference} ${difference === -1 ? 'day' : 'days'}`
          : milestone?.date === today
            ? russian
              ? 'Этап сегодня'
              : 'Milestone due today'
            : russian
              ? 'Следующий этап'
              : 'Next milestone',
  };
}
// Callers supply readable projects. Reject hidden/orphan task references again here.
export function portfolioWork(projects, tasks, today) {
  const rows = new Map(projects.map(project => [project.id, { project, total: 0, done: 0, open: 0, overdue: 0, unassigned: 0, next: null }]));
  const workload = new Map();
  for (const task of tasks) {
    const row = rows.get(task.project);
    if (!row) continue;
    row.total++;
    if (task.status === 'done') row.done++;
    else {
      row.open++;
      if (task.due && task.due >= today && (!row.nextDue || task.due < row.nextDue)) row.nextDue = task.due;
      if (task.due && task.due < today) row.overdue++;
      if (!task.assignee) row.unassigned++;
      else workload.set(task.assignee, (workload.get(task.assignee) || 0) + 1);
    }
  }
  for (const row of rows.values()) {
    row.progress = row.total ? Math.round((row.done / row.total) * 100) : 0;
    row.milestones = (row.project.milestones || [])
      .filter(m => !m.completed && /^\d{4}-\d{2}-\d{2}$/.test(m.date || ''))
      .sort((a, b) => a.date.localeCompare(b.date));
    row.next = row.milestones[0] || null;
    row.attention =
      row.overdue > 0 ||
      row.unassigned > 0 ||
      row.project.status === 'risk' ||
      Boolean(row.next && row.next.date < today) ||
      projectDeadlineOverdue(row.project, today);
  }
  const ordered = [...rows.values()].sort(
    (a, b) =>
      Number(b.attention) - Number(a.attention) ||
      b.overdue - a.overdue ||
      (a.next?.date || '9999').localeCompare(b.next?.date || '9999') ||
      String(a.project.name).localeCompare(String(b.project.name)) ||
      a.project.id.localeCompare(b.project.id),
  );
  return {
    rows: ordered,
    workload,
    open: ordered.reduce((n, r) => n + r.open, 0),
    overdue: ordered.reduce((n, r) => n + r.overdue, 0),
    unassigned: ordered.reduce((n, r) => n + r.unassigned, 0),
  };
}

export function findPortfolioRows(rows, query = '', attention = false, memberName = () => '') {
  const terms = String(query).normalize('NFKC').toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter(
    row =>
      (!attention || row.attention) &&
      (!terms.length ||
        terms.every(term =>
          [row.project.name, memberName(row.project.lead), row.next?.name].filter(Boolean).join(' ').normalize('NFKC').toLocaleLowerCase().includes(term),
        )),
  );
}
