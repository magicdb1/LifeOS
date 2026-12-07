import { describe, expect, it } from 'vitest';
import { examReminder, habitReminder, isDue, localParts, reviewRange, reviewSummary, todoReminder } from '../../supabase/functions/reminders/logic';

describe('reminder timing', () => {
  it('uses the local time zone', () => {
    // 20:05 UTC on 7 Dec = 21:05 in Zurich (CET, UTC+1)
    const p = localParts(new Date(Date.UTC(2026, 11, 7, 20, 5)), 'Europe/Zurich');
    expect(p).toEqual({ date: '2026-12-07', tomorrow: '2026-12-08', minutes: 21 * 60 + 5 });
    // 23:30 UTC on 31 Dec = 00:30 on 1 Jan in Zurich
    expect(localParts(new Date(Date.UTC(2026, 11, 31, 23, 30)), 'Europe/Zurich')).toMatchObject({ date: '2027-01-01', tomorrow: '2027-01-02' });
  });
  it('is due within the hour after the chosen time', () => {
    expect(isDue('21:00', 21 * 60)).toBe(true);
    expect(isDue('21:00', 21 * 60 + 59)).toBe(true);
    expect(isDue('21:00', 22 * 60)).toBe(false);
    expect(isDue('21:00', 20 * 60 + 59)).toBe(false);
    expect(isDue(null, 21 * 60)).toBe(false);
  });
});

describe('reminder messages', () => {
  const habits = [
    { tbl: 'habits', id: 'h1', data: { name: 'Lesen', emoji: '📚', order: 0, archived: 0 } },
    { tbl: 'habits', id: 'h2', data: { name: 'Sport', emoji: '🏃', order: 1, archived: 0 } },
    { tbl: 'habits', id: 'h3', data: { name: 'Alt', emoji: '', order: 2, archived: 1 } },
  ];
  it('lists open habits and stays quiet when all are done', () => {
    const r = habitReminder(habits, [{ tbl: 'habitChecks', id: 'h1|2026-12-07', data: { habitId: 'h1', date: '2026-12-07' } }], '2026-12-07');
    expect(r).toMatchObject({ title: '🌱 1 Habit noch offen', body: '🏃 Sport' });
    const all = ['h1', 'h2'].map((id) => ({ tbl: 'habitChecks', id: `${id}|2026-12-07`, data: { habitId: id, date: '2026-12-07' } }));
    expect(habitReminder(habits, all, '2026-12-07')).toBeNull();
    // a habit on vacation today is not reminded
    const away = habits.map((h, i) => (i === 0 ? { ...h, data: { ...h.data, pauses: [{ from: '2026-12-01', to: '2026-12-10', reason: 'urlaub' }] } } : h));
    expect(habitReminder(away, [], '2026-12-07')).toMatchObject({ title: '🌱 1 Habit noch offen', body: '🏃 Sport' });
  });
  it('warns when leaving a habit undone today would end its streak', () => {
    const days = ['2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'];
    const checks = days.map((d) => ({ tbl: 'habitChecks', id: `h2|${d}`, data: { habitId: 'h2', date: d } }));
    const done1 = { tbl: 'habitChecks', id: 'h1|2026-12-07', data: { habitId: 'h1', date: '2026-12-07' } };
    expect(habitReminder(habits, [...checks, done1], '2026-12-07')).toMatchObject({ title: '🔥 Deine 4er-Serie ist in Gefahr!', body: '🏃 Sport (4): heute noch erledigen, sonst ist die Serie weg.' });
    // with a rest day left it is not at risk
    const rest = habits.map((h) => (h.id === 'h2' ? { ...h, data: { ...h.data, restDays: 1 } } : h));
    expect(habitReminder(rest, [...checks, done1], '2026-12-07')?.title).toBe('🌱 1 Habit noch offen');
    // a bought freeze covers it too
    const bought = habits.map((h) => (h.id === 'h2' ? { ...h, data: { ...h.data, boughtFreezes: ['2026-12-05'] } } : h));
    expect(habitReminder(bought, [...checks, done1], '2026-12-07')?.title).toBe('🌱 1 Habit noch offen');
  });
  it('announces exams tomorrow', () => {
    expect(examReminder([{ tbl: 'exams', id: 'e', data: { title: 'Prüfung M320', time: '08:15' } }])).toMatchObject({ title: '📝 Morgen ist Prüfung', body: 'Prüfung M320 um 08:15' });
    expect(examReminder([])).toBeNull();
  });
  it('counts open and overdue todos', () => {
    const todos = [
      { tbl: 'todos', id: 'a', data: { title: 'A', scope: 'day', period: '2026-12-07', done: 0 } },
      { tbl: 'todos', id: 'b', data: { title: 'B', scope: 'day', period: '2026-12-05', done: 0 } },
      { tbl: 'todos', id: 'c', data: { title: 'C', scope: 'day', period: '2026-12-07', done: 1 } },
    ];
    expect(todoReminder(todos, '2026-12-07')).toMatchObject({ title: '📋 2 Todos für heute', body: 'A, B (1 überfällig)' });
  });
});

describe('weekly and monthly summary', () => {
  it('only fires on Sundays and on the 1st', () => {
    expect(reviewRange('weekly', '2026-12-13')).toMatchObject({ from: '2026-12-07', to: '2026-12-13', label: 'Deine Woche (KW 50)' });
    expect(reviewRange('weekly', '2026-12-12')).toBeNull();
    expect(reviewRange('monthly', '2027-01-01')).toMatchObject({ from: '2026-12-01', to: '2026-12-31', label: 'Dein Dezember', url: './#/review?period=month&ref=2026-12-01' });
    expect(reviewRange('monthly', '2026-12-02')).toBeNull();
  });
  it('summarises habits, todos, grades and the best streak', () => {
    const r = reviewRange('weekly', '2026-12-13')!;
    const habits = [{ tbl: 'habits', id: 'h1', data: { name: 'Lesen', emoji: '📚', createdAt: '2026-11-01T10:00:00Z', archived: 0 } }];
    const dates = ['2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'];
    const checks = dates.map((d) => ({ tbl: 'habitChecks', id: `h1|${d}`, data: { habitId: 'h1', date: d } }));
    const todos = [
      { tbl: 'todos', id: 'a', data: { done: 1, doneAt: '2026-12-08T09:00:00Z' } },
      { tbl: 'todos', id: 'b', data: { done: 1, doneAt: '2026-11-30T09:00:00Z' } },
      { tbl: 'todos', id: 'c', data: { done: 0 } },
    ];
    const grades = [
      { tbl: 'grades', id: 'g1', data: { date: '2026-12-09', value: 5, weight: 1 } },
      { tbl: 'grades', id: 'g2', data: { date: '2026-12-10', value: 6, weight: 1 } },
    ];
    expect(reviewSummary('weekly', r, habits, checks, todos, grades)).toEqual({
      title: '📊 Deine Woche (KW 50)',
      body: '🌱 Habits 100% · ✅ 1 Todo erledigt · 📝 Ø 5.50 aus 2 Noten · 🔥 📚 Lesen 11× in Serie',
      url: './#/review?period=week&ref=2026-12-13',
      tag: 'review-weekly',
    });
    expect(reviewSummary('weekly', r, [], [], [], [])).toBeNull();
  });
});
