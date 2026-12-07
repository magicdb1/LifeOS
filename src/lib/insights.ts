import { useLiveQuery } from 'dexie-react-hooks';
import { addDays, endOfMonth, format, getISOWeek, getISOWeekYear, parseISO, startOfMonth, subMonths } from 'date-fns';
import { de } from 'date-fns/locale';
import { db, type Habit } from '../db/schema';
import { iso, streaks, today } from './dates';
import { computeBadges, levelFor, unlockedBadges, XP_CHECK, XP_TODO, xpForGrade } from './achievements';
import { boostDaysOf } from './shop';

/** Everything with a date that insights, records and the monthly recap look at. */
export interface InsightData {
  habits: Habit[];
  checks: Map<string, Set<string>>;
  /** day each done todo was done on */
  todoDays: string[];
  grades: { date: string; value: number }[];
  /** badge id → day unlocked, and what it is worth */
  badgeDays: Record<string, string>;
  badgeXp: Record<string, number>;
  boostDays: Set<string>;
  today: string;
}

export const WEEKDAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const weekday = (d: string) => parseISO(d).getDay();
const monthOf = (d: string) => d.slice(0, 7);
export const monthLabel = (month: string) => format(parseISO(`${month}-01`), 'MMMM yyyy', { locale: de });
const pct = (a: number, b: number) => Math.round(((a - b) / b) * 100);

/** Weekday (0 = Sunday) with the most of `days`, and how many. */
function bestWeekday(days: Iterable<string>) {
  const n = [0, 0, 0, 0, 0, 0, 0];
  for (const d of days) n[weekday(d)]++;
  const max = Math.max(...n);
  return { day: n.indexOf(max), count: max, total: n.reduce((a, b) => a + b, 0) };
}

const allChecks = (data: InsightData) => [...data.checks.values()].flatMap((s) => [...s]);
const countBy = <T,>(items: T[], key: (x: T) => string) => {
  const m = new Map<string, number>();
  for (const x of items) m.set(key(x), (m.get(key(x)) ?? 0) + 1);
  return m;
};
const maxEntry = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0] as [string, number] | undefined;

// ---------- insights ----------

export interface Insight { icon: string; text: string }

/** Short observations about your habits and todos, most interesting first. */
export function computeInsights(data: InsightData): Insight[] {
  const out: Insight[] = [];
  const t = data.today;
  const now = parseISO(t);
  const active = data.habits.filter((h) => !h.archived);

  // new records: a streak at its all-time best
  for (const h of active) {
    const s = streaks(data.checks.get(h.id) ?? new Set(), now, h);
    if (s.current >= 7 && s.current === s.longest) out.push({ icon: '🏆', text: `Neuer Rekord: ${h.emoji} ${h.name} ist bei ${s.current} in Serie, so lang wie noch nie!` });
  }

  // this month so far vs the same days last month
  const day = now.getDate();
  const thisFrom = iso(startOfMonth(now));
  const prevStart = startOfMonth(subMonths(now, 1));
  const prevFrom = iso(prevStart), prevTo = iso(addDays(prevStart, Math.min(day, endOfMonth(prevStart).getDate()) - 1));
  const checks = allChecks(data);
  const inRange = (d: string, a: string, b: string) => d >= a && d <= b;
  const cNow = checks.filter((d) => inRange(d, thisFrom, t)).length, cPrev = checks.filter((d) => inRange(d, prevFrom, prevTo)).length;
  if (cPrev >= 5 && cNow !== cPrev) {
    const p = pct(cNow, cPrev);
    out.push(p > 0 ? { icon: '📈', text: `Diesen Monat ${cNow} Habits erledigt: +${p}% gegenüber den ersten ${day} Tagen im Vormonat.` } : { icon: '📉', text: `Diesen Monat ${cNow} Habits erledigt, ${p}% weniger als zur gleichen Zeit im Vormonat. Da geht noch was!` });
  }
  const tNow = data.todoDays.filter((d) => inRange(d, thisFrom, t)).length, tPrev = data.todoDays.filter((d) => inRange(d, prevFrom, prevTo)).length;
  if (tPrev >= 5 && tNow > tPrev) out.push({ icon: '✅', text: `${tNow} Todos erledigt diesen Monat: +${pct(tNow, tPrev)}% gegenüber dem Vormonat.` });

  // best month ever (needs at least two months of history)
  const months = countBy(checks, monthOf);
  const thisMonth = monthOf(t);
  const others = [...months].filter(([m]) => m !== thisMonth);
  if (others.length && (months.get(thisMonth) ?? 0) > Math.max(...others.map(([, n]) => n))) out.push({ icon: '🚀', text: `${monthLabel(thisMonth)} ist schon jetzt dein bester Monat: ${months.get(thisMonth)} Habits erledigt.` });

  // strongest weekday, overall and for the most-done habit (last 90 days)
  const from90 = iso(addDays(now, -89));
  const recent = checks.filter((d) => d >= from90);
  if (recent.length >= 14) {
    const b = bestWeekday(recent);
    out.push({ icon: '📅', text: `Dein stärkster Tag ist der ${WEEKDAYS[b.day]}: ${b.count} von ${b.total} Habits der letzten 90 Tage.` });
  }
  const top = active
    .map((h) => ({ h, days: [...(data.checks.get(h.id) ?? [])].filter((d) => d >= from90) }))
    .sort((a, b) => b.days.length - a.days.length)[0];
  if (top && top.days.length >= 8) out.push({ icon: top.h.emoji, text: `${top.h.name} machst du am häufigsten am ${WEEKDAYS[bestWeekday(top.days).day]}.` });

  // most consistent habit over 30 days
  const from30 = iso(addDays(now, -29));
  const consistent = active
    .map((h) => {
      const start = h.createdAt.slice(0, 10) > from30 ? h.createdAt.slice(0, 10) : from30;
      const possible = Math.round((parseISO(t).getTime() - parseISO(start).getTime()) / 864e5) + 1;
      const done = [...(data.checks.get(h.id) ?? [])].filter((d) => d >= start && d <= t).length;
      return { h, rate: possible >= 7 ? done / possible : 0 };
    })
    .sort((a, b) => b.rate - a.rate)[0];
  if (consistent && consistent.rate >= 0.5) out.push({ icon: '⭐', text: `Am konstantesten: ${consistent.h.emoji} ${consistent.h.name} mit ${Math.round(consistent.rate * 100)}% in den letzten 30 Tagen.` });

  return out;
}

// ---------- records ----------

export interface RecordRow { icon: string; label: string; value: string; hint?: string }

export function computeRecords(data: InsightData): RecordRow[] {
  const now = parseISO(data.today);
  const rows: RecordRow[] = [];
  const best = data.habits
    .map((h) => ({ h, n: streaks(data.checks.get(h.id) ?? new Set(), now, h).longest }))
    .sort((a, b) => b.n - a.n)[0];
  if (best?.n) rows.push({ icon: '🔥', label: 'Längste Serie', value: `${best.n}`, hint: `${best.h.emoji} ${best.h.name}` });
  const checks = allChecks(data);
  const month = maxEntry(countBy(checks, monthOf));
  if (month) rows.push({ icon: '📆', label: 'Bester Monat', value: `${month[1]} Habits`, hint: monthLabel(month[0]) });
  const week = maxEntry(countBy(checks, (d) => `${getISOWeekYear(parseISO(d))}-W${String(getISOWeek(parseISO(d))).padStart(2, '0')}`));
  if (week) rows.push({ icon: '🗓️', label: 'Beste Woche', value: `${week[1]} Habits`, hint: `KW ${Number(week[0].slice(6))} / ${week[0].slice(0, 4)}` });
  const todoDay = maxEntry(countBy(data.todoDays, (d) => d));
  if (todoDay) rows.push({ icon: '✅', label: 'Meiste Todos an einem Tag', value: `${todoDay[1]}`, hint: format(parseISO(todoDay[0]), 'd. MMM yyyy', { locale: de }) });
  const grade = [...data.grades].sort((a, b) => b.value - a.value)[0];
  if (grade) rows.push({ icon: '🎓', label: 'Beste Note', value: grade.value.toFixed(1), hint: format(parseISO(grade.date), 'd. MMM yyyy', { locale: de }) });
  return rows;
}

// ---------- monthly recap ----------

/** The recap shown by default: last month (complete). */
export const defaultRecapMonth = () => format(subMonths(new Date(), 1), 'yyyy-MM');

/** All XP earned up to and including `until` (badges count from the day they were unlocked). */
export function xpUntil(data: InsightData, until: string) {
  let xp = 0;
  for (const d of allChecks(data)) if (d <= until) xp += XP_CHECK * (data.boostDays.has(d) ? 2 : 1);
  for (const d of data.todoDays) if (d <= until) xp += XP_TODO * (data.boostDays.has(d) ? 2 : 1);
  for (const g of data.grades) if (g.date <= until) xp += xpForGrade(g.value);
  for (const [id, d] of Object.entries(data.badgeDays)) if (d <= until) xp += data.badgeXp[id] ?? 0;
  return xp;
}

export interface Recap {
  month: string;
  label: string;
  habitsDone: number;
  activeDays: number;
  /** share of possible habit-days done */
  rate: number;
  perfectDays: number;
  topHabit: { emoji: string; name: string; count: number } | null;
  bestStreak: { emoji: string; name: string; count: number } | null;
  bestWeekday: string | null;
  todosDone: number;
  busiestTodoDay: { date: string; count: number } | null;
  xp: number;
  levelFrom: number;
  levelTo: number;
  badges: { emoji: string; title: string }[];
}

export function computeRecap(data: InsightData, month: string): Recap {
  const start = parseISO(`${month}-01`);
  const from = iso(start);
  const lastDay = iso(endOfMonth(start));
  const to = lastDay < data.today ? lastDay : data.today; // the running month ends today
  const inMonth = (d: string) => d >= from && d <= to;

  const active = data.habits.filter((h) => !h.archived);
  const per = data.habits.map((h) => ({ h, days: [...(data.checks.get(h.id) ?? [])].filter(inMonth) }));
  const days = per.flatMap((x) => x.days);
  let possible = 0, perfectDays = 0;
  for (let d = from; d <= to; d = iso(addDays(parseISO(d), 1))) {
    const due = active.filter((h) => h.createdAt.slice(0, 10) <= d);
    possible += due.length;
    if (due.length >= 2 && due.every((h) => data.checks.get(h.id)?.has(d))) perfectDays++;
  }
  const top = [...per].sort((a, b) => b.days.length - a.days.length)[0];
  const end = parseISO(to);
  const streak = data.habits
    .map((h) => ({ h, n: streaks(new Set([...(data.checks.get(h.id) ?? [])].filter((d) => d <= to)), end, h).longest }))
    .sort((a, b) => b.n - a.n)[0];
  const todos = data.todoDays.filter(inMonth);
  const busiest = maxEntry(countBy(todos, (d) => d));
  const before = iso(addDays(start, -1));
  const xpStart = xpUntil(data, before), xpEnd = xpUntil(data, to);
  const catalogue = computeBadges({ habits: data.habits, checks: data.checks, todosDone: data.todoDays.length, today: data.today });

  return {
    month,
    label: monthLabel(month),
    habitsDone: days.length,
    activeDays: new Set(days).size,
    rate: possible ? days.length / possible : 0,
    perfectDays,
    topHabit: top?.days.length ? { emoji: top.h.emoji, name: top.h.name, count: top.days.length } : null,
    bestStreak: streak?.n ? { emoji: streak.h.emoji, name: streak.h.name, count: streak.n } : null,
    bestWeekday: days.length >= 4 ? WEEKDAYS[bestWeekday(days).day] : null,
    todosDone: todos.length,
    busiestTodoDay: busiest ? { date: busiest[0], count: busiest[1] } : null,
    xp: xpEnd - xpStart,
    levelFrom: levelFor(xpStart).level,
    levelTo: levelFor(xpEnd).level,
    badges: catalogue.filter((b) => { const d = data.badgeDays[b.id]; return !!d && d >= from && d <= to; }).map((b) => ({ emoji: b.emoji, title: b.title })),
  };
}

// ---------- loading ----------

export async function loadInsightData(): Promise<InsightData> {
  const [habits, rows, todos, grades, purchases, badgeDays] = await Promise.all([
    db.habits.toArray(),
    db.habitChecks.toArray(),
    db.todos.where('done').equals(1).toArray(),
    db.grades.toArray(),
    db.purchases.toArray(),
    unlockedBadges(),
  ]);
  const checks = new Map<string, Set<string>>();
  for (const r of rows) {
    if (!checks.has(r.habitId)) checks.set(r.habitId, new Set());
    checks.get(r.habitId)!.add(r.date);
  }
  const t = today();
  const todoDays = todos.map((x) => (x.doneAt ? iso(new Date(x.doneAt)) : '')).filter(Boolean);
  const badgeXp = Object.fromEntries(computeBadges({ habits, checks, todosDone: todoDays.length, today: t }).map((b) => [b.id, b.xp]));
  return { habits, checks, todoDays, grades: grades.map((g) => ({ date: g.date, value: g.value })), badgeDays, badgeXp, boostDays: boostDaysOf(purchases), today: t };
}

export function useInsightData() {
  return useLiveQuery(loadInsightData, []);
}
