import { describe, expect, it } from 'vitest';
import { examReminder, habitReminder, isDue, localParts, todoReminder } from '../../supabase/functions/reminders/logic';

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
    const r = habitReminder(habits, [{ tbl: 'habitChecks', id: 'h1|2026-12-07', data: { habitId: 'h1', date: '2026-12-07' } }]);
    expect(r).toMatchObject({ title: '🌱 1 Habit noch offen', body: '🏃 Sport' });
    const all = ['h1', 'h2'].map((id) => ({ tbl: 'habitChecks', id: `${id}|x`, data: { habitId: id } }));
    expect(habitReminder(habits, all)).toBeNull();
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
