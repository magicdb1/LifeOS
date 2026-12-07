import { useLiveQuery } from 'dexie-react-hooks';
import { addDays, addMonths, addWeeks, differenceInCalendarDays, format, getISOWeek, parseISO, startOfISOWeek } from 'date-fns';
import { de } from 'date-fns/locale';
import { db, type Todo, type TodoScope } from '../db/schema';
import { announce } from './achievements';
import { iso, periodKey, periodRange } from './dates';

/** Key of the day/week/month containing `d`: 2026-12-07 · 2026-W50 · 2026-12 (sortable as strings). */
export const keyFor = (scope: TodoScope, d: Date) => (scope === 'day' ? iso(d) : periodKey(scope, d));
export const currentKey = (scope: TodoScope, now = new Date()) => keyFor(scope, now);

/** First day of the period a key stands for. */
export function keyToDate(scope: TodoScope, key: string): Date {
  if (scope === 'day') return parseISO(key);
  if (scope === 'month') return parseISO(`${key}-01`);
  const [y, w] = key.split('-W').map(Number);
  return addWeeks(startOfISOWeek(new Date(y, 0, 4)), w - 1);
}

export function shiftKey(scope: TodoScope, key: string, n: number) {
  const d = keyToDate(scope, key);
  return keyFor(scope, scope === 'day' ? addDays(d, n) : scope === 'week' ? addWeeks(d, n) : addMonths(d, n));
}

export function keyLabel(scope: TodoScope, key: string, now = new Date()) {
  const d = keyToDate(scope, key);
  const diff = scope === 'day' ? differenceInCalendarDays(d, now) : key === currentKey(scope, now) ? 0 : key === shiftKey(scope, currentKey(scope, now), 1) ? 1 : key === shiftKey(scope, currentKey(scope, now), -1) ? -1 : null;
  if (scope === 'day') {
    const rel = { [-1]: 'Gestern', 0: 'Heute', 1: 'Morgen' }[diff as number];
    return rel ? `${rel} · ${format(d, 'EEE d. MMM', { locale: de })}` : format(d, 'EEEE, d. MMMM', { locale: de });
  }
  if (scope === 'week') {
    const [a, b] = periodRange('week', d);
    const range = `${format(a, 'd. MMM', { locale: de })} – ${format(b, 'd. MMM', { locale: de })}`;
    const rel = { [-1]: 'Letzte Woche', 0: 'Diese Woche', 1: 'Nächste Woche' }[diff as number];
    return `${rel ?? `KW ${getISOWeek(d)}`} · ${range}`;
  }
  const rel = { [-1]: 'Letzter Monat', 0: 'Dieser Monat', 1: 'Nächster Monat' }[diff as number];
  const m = format(d, 'MMMM yyyy', { locale: de });
  return rel ? `${rel} · ${m}` : m;
}

export const SCOPE_LABEL: Record<TodoScope, string> = { day: 'Tag', week: 'Woche', month: 'Monat' };

/** Todos of one period, open first (in creation order), done after. */
export function useTodos(scope: TodoScope, period: string) {
  return useLiveQuery(() => db.todos.where('[scope+period]').equals([scope, period]).sortBy('createdAt'), [scope, period]);
}

/** Open todos from periods before `period` (same scope). */
export function useOverdue(scope: TodoScope, period: string) {
  return useLiveQuery(
    () => db.todos.where('[scope+period]').between([scope, ''], [scope, period], true, false).filter((t) => !t.done).sortBy('period'),
    [scope, period],
  );
}

export function addTodo(title: string, scope: TodoScope, period: string) {
  return db.todos.add({ title: title.trim(), scope, period, done: 0, createdAt: new Date().toISOString() } as Todo);
}

export async function toggleTodo(t: Todo) {
  await db.todos.update(t.id, t.done ? { done: 0, doneAt: undefined } : { done: 1, doneAt: new Date().toISOString() });
  if (!t.done) announce().catch(() => {}); // a todo badge may be reached
}

export function moveTodos(ids: string[], scope: TodoScope, period: string) {
  return db.todos.where('id').anyOf(ids).modify({ scope, period });
}
