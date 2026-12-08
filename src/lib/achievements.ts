import { useLiveQuery } from 'dexie-react-hooks';
import { addDays, parseISO } from 'date-fns';
import { db, type Habit } from '../db/schema';
import { iso, streaks, today } from './dates';
import { pauseOn } from '../../supabase/functions/reminders/logic';
import { toast } from './toast';
import { boostDaysOf } from './shop';
import { confetti } from './confetti';

/** Badges are worked out from the data; once reached they stay unlocked (kept in settings). */
export interface Badge { id: string; emoji: string; title: string; desc: string; value: number; goal: number; /** XP it is worth */ xp: number }
export interface BadgeState extends Badge { unlocked: boolean; at?: string }

const KEY = 'badges'; // settings row: { [badgeId]: 'YYYY-MM-DD' unlocked on }

export interface BadgeInput {
  habits: Habit[]; checks: Map<string, Set<string>>; todosDone: number; today: string; /** grade values (1–6) */ grades?: number[];
  /** days todos were done on (YYYY-MM-DD), and days an XP booster ran: habit and todo XP count double then */
  todoDays?: string[]; boostDays?: Set<string>;
}

export function computeBadges({ habits, checks, todosDone, today: t }: BadgeInput): Badge[] {
  const now = parseISO(t);
  const stats = habits.map((h) => ({ h, s: streaks(checks.get(h.id) ?? new Set(), now, h) }));
  const longest = Math.max(0, ...stats.map((x) => x.s.longest));
  const total = [...checks.values()].reduce((n, set) => n + set.size, 0);
  const earned = stats.reduce((n, x) => n + x.s.earned, 0);
  const saved = stats.reduce((n, x) => n + x.s.frozen.size, 0);
  const comeback = Math.max(0, ...stats.filter((x) => x.s.breaks > 0).map((x) => x.s.current));
  const active = habits.filter((h) => !h.archived);

  // perfect day: every habit due that day (≥ 2) done; paused habits are not due
  const days = new Set<string>();
  for (const set of checks.values()) for (const d of set) days.add(d);
  const perfect = new Set<string>();
  for (const d of days) {
    const due = active.filter((h) => h.createdAt.slice(0, 10) <= d && (checks.get(h.id)?.has(d) || !pauseOn(h.pauses, d)));
    if (due.length >= 2 && due.every((h) => checks.get(h.id)?.has(d))) perfect.add(d);
  }
  // perfect week: the most perfect days in one Mon–Sun week
  let bestWeek = 0;
  for (const d of perfect) {
    const date = parseISO(d);
    if (date.getDay() !== 1) continue; // count from Mondays
    let n = 0;
    for (let i = 0; i < 7; i++) if (perfect.has(iso(addDays(date, i)))) n++;
    bestWeek = Math.max(bestWeek, n);
  }
  if (!bestWeek && perfect.size) bestWeek = 1;

  return [
    { id: 'first', emoji: '🌱', title: 'Erster Schritt', desc: 'Das erste Habit abgehakt', value: total, goal: 1, xp: 25 },
    { id: 'streak7', emoji: '🔥', title: 'Eine Woche', desc: 'Serie von 7', value: longest, goal: 7, xp: 50 },
    { id: 'streak30', emoji: '🏅', title: 'Ein Monat', desc: 'Serie von 30', value: longest, goal: 30, xp: 150 },
    { id: 'streak100', emoji: '🏆', title: 'Dreistellig', desc: 'Serie von 100', value: longest, goal: 100, xp: 500 },
    { id: 'streak365', emoji: '👑', title: 'Ein ganzes Jahr', desc: 'Serie von 365', value: longest, goal: 365, xp: 2000 },
    { id: 'total100', emoji: '💯', title: 'Hundert', desc: '100× ein Habit erledigt', value: total, goal: 100, xp: 100 },
    { id: 'total500', emoji: '🎯', title: 'Fünfhundert', desc: '500× ein Habit erledigt', value: total, goal: 500, xp: 300 },
    { id: 'total1000', emoji: '🚀', title: 'Tausend', desc: '1000× ein Habit erledigt', value: total, goal: 1000, xp: 800 },
    { id: 'freeze', emoji: '❄️', title: 'Eiskalt', desc: 'Den ersten Freeze verdient', value: earned, goal: 1, xp: 50 },
    { id: 'saved', emoji: '🧊', title: 'Gerettet', desc: 'Ein Freeze hat deine Serie gerettet', value: saved, goal: 1, xp: 50 },
    { id: 'comeback', emoji: '🦅', title: 'Comeback', desc: 'Nach einer verlorenen Serie wieder 14 geschafft', value: comeback, goal: 14, xp: 150 },
    { id: 'perfectDay', emoji: '✨', title: 'Perfekter Tag', desc: 'An einem Tag alle Habits erledigt (mind. 2)', value: perfect.size ? 1 : 0, goal: 1, xp: 50 },
    { id: 'perfectWeek', emoji: '🌟', title: 'Perfekte Woche', desc: 'Mo–So jeden Tag alle Habits erledigt', value: bestWeek, goal: 7, xp: 200 },
    { id: 'habits5', emoji: '🧩', title: 'Vielseitig', desc: '5 aktive Habits gleichzeitig', value: active.length, goal: 5, xp: 75 },
    { id: 'todos50', emoji: '✅', title: 'Macher', desc: '50 Todos erledigt', value: todosDone, goal: 50, xp: 100 },
    { id: 'todos250', emoji: '⚡', title: 'Unaufhaltsam', desc: '250 Todos erledigt', value: todosDone, goal: 250, xp: 300 },
  ];
}

// ---------- XP & levels ----------

export const XP_CHECK = 10; // per habit check-in
export const XP_TODO = 5; // per todo done
/** XP per grade (Swiss 1–6): the better the grade, the more XP. */
export const GRADE_XP: [number, number][] = [[6, 100], [5.5, 75], [5, 50], [4.5, 30], [4, 20], [1, 5]];
export const xpForGrade = (v: number) => GRADE_XP.find(([min]) => v >= min)?.[1] ?? 0;
export const MAX_LEVEL = 50;
/** XP needed to get from `level` to the next one: 100, 150, 200, … */
export const xpForNext = (level: number) => 100 + 50 * (level - 1);

const TITLES: [number, string][] = [
  [1, 'Anfänger'], [5, 'Lehrling'], [10, 'Entdecker'], [15, 'Kämpfer'], [20, 'Profi'],
  [25, 'Experte'], [30, 'Meister'], [35, 'Champion'], [40, 'Grossmeister'], [45, 'Titan'], [50, 'Legende'],
];
export const levelTitle = (level: number) => TITLES.filter(([l]) => l <= level).at(-1)![1];

export interface Level { level: number; title: string; xp: number; into: number; needed: number }
export function levelFor(xp: number): Level {
  let level = 1, rest = xp;
  while (level < MAX_LEVEL && rest >= xpForNext(level)) { rest -= xpForNext(level); level++; }
  return { level, title: levelTitle(level), xp, into: level < MAX_LEVEL ? rest : 0, needed: level < MAX_LEVEL ? xpForNext(level) : 0 };
}

/** `boost`: the extra XP from boosted days (already part of `total`). */
export interface XpBreakdown { checks: number; todos: number; grades: number; badges: number; boost: number; total: number }
export function xpFrom(input: BadgeInput, badges: BadgeState[]): XpBreakdown {
  const boosted = (d: string) => !!input.boostDays?.has(d);
  let checks = 0, boost = 0;
  for (const set of input.checks.values()) for (const d of set) { checks += XP_CHECK; if (boosted(d)) boost += XP_CHECK; }
  const todos = input.todosDone * XP_TODO;
  for (const d of input.todoDays ?? []) if (boosted(d)) boost += XP_TODO;
  const grades = (input.grades ?? []).reduce((n, v) => n + xpForGrade(v), 0);
  const fromBadges = badges.filter((b) => b.unlocked).reduce((n, b) => n + b.xp, 0);
  return { checks, todos, grades, badges: fromBadges, boost, total: checks + todos + grades + fromBadges + boost };
}

async function load(): Promise<BadgeInput> {
  const [habits, rows, done, grades, purchases] = await Promise.all([db.habits.toArray(), db.habitChecks.toArray(), db.todos.where('done').equals(1).toArray(), db.grades.toArray(), db.purchases.toArray()]);
  const checks = new Map<string, Set<string>>();
  for (const r of rows) {
    if (!checks.has(r.habitId)) checks.set(r.habitId, new Set());
    checks.get(r.habitId)!.add(r.date);
  }
  return {
    habits, checks, today: today(), grades: grades.map((g) => g.value),
    todosDone: done.length,
    todoDays: done.map((t) => (t.doneAt ? iso(new Date(t.doneAt)) : '')).filter(Boolean),
    boostDays: boostDaysOf(purchases),
  };
}

const stored = async () => ((await db.settings.get(KEY))?.value ?? {}) as Record<string, string>;
/** Badge id → day it was unlocked. */
export const unlockedBadges = stored;

const withState = (input: BadgeInput, seen: Record<string, string>): BadgeState[] =>
  computeBadges(input).map((b) => ({ ...b, unlocked: !!seen[b.id] || b.value >= b.goal, at: seen[b.id] }));

/** All badges with their unlock state, live. */
export function useBadges(): BadgeState[] | undefined {
  return useLiveQuery(async () => withState(await load(), await stored()), []);
}

export interface Profile {
  badges: BadgeState[];
  xp: XpBreakdown;
  level: Level;
  /** XP spent in the shop, and what is left to spend (the level counts all XP ever earned). */
  spent: number;
  balance: number;
  stats: { checks: number; todosDone: number; bestStreak: number; currentBest: number; freezes: number; activeDays: number; habits: number; since: string | null };
}

/** Everything the profile page and the level bar need, live. */
export function useProfile(): Profile | undefined {
  return useLiveQuery(async () => {
    const [input, seen, purchases] = await Promise.all([load(), stored(), db.purchases.toArray()]);
    const badges = withState(input, seen);
    const xp = xpFrom(input, badges);
    const spent = purchases.reduce((n, p) => n + p.cost, 0);
    const now = parseISO(input.today);
    const per = input.habits.map((h) => streaks(input.checks.get(h.id) ?? new Set(), now, h));
    const days = new Set<string>();
    for (const set of input.checks.values()) for (const d of set) days.add(d);
    const since = input.habits.map((h) => h.createdAt).sort()[0] ?? null;
    return {
      badges,
      xp,
      level: levelFor(xp.total),
      spent,
      balance: xp.total - spent,
      stats: {
        checks: xp.checks / XP_CHECK,
        todosDone: input.todosDone,
        bestStreak: Math.max(0, ...per.map((s) => s.longest)),
        currentBest: Math.max(0, ...per.map((s) => s.current)),
        freezes: per.reduce((n, s) => n + s.freezes, 0),
        activeDays: days.size,
        habits: input.habits.filter((h) => !h.archived).length,
        since,
      },
    };
  }, []);
}

/** Stores badges reached since the last call and returns them. */
export async function unlockNewBadges(): Promise<Badge[]> {
  const [input, seen] = await Promise.all([load(), stored()]);
  const fresh = computeBadges(input).filter((b) => b.value >= b.goal && !seen[b.id]);
  if (fresh.length) {
    const t = today();
    await db.settings.put({ key: KEY, value: { ...seen, ...Object.fromEntries(fresh.map((b) => [b.id, t])) } });
  }
  return fresh;
}

const LEVEL_KEY = 'level'; // settings row: highest level announced so far

/** Stores and returns the new level when it went up since the last call. The first call only remembers. */
async function levelUp(): Promise<Level | null> {
  const [input, seen, last] = await Promise.all([load(), stored(), db.settings.get(LEVEL_KEY)]);
  const lvl = levelFor(xpFrom(input, withState(input, seen)).total);
  const before = last?.value as number | undefined;
  if (before !== undefined && lvl.level <= before) return null;
  await db.settings.put({ key: LEVEL_KEY, value: lvl.level });
  return before === undefined ? null : lvl;
}

/**
 * One toast for what just happened (`parts`) plus any badge or level it unlocked.
 * Confetti for badges, level ups, or when `party` (streak milestone, all habits done).
 */
export async function announce(parts: string[] = [], { party = false } = {}) {
  let fresh = await unlockNewBadges().catch(() => []);
  let up = await levelUp().catch(() => null);
  // simple mode: badges and levels are still recorded, just not announced (no flood when turned off again)
  if ((await db.settings.get('simpleMode'))?.value) {
    fresh = [];
    up = null;
    parts = parts.map((p) => p.replace(/ · \+\d+ XP$/, ''));
  }
  if (up) parts.unshift(`⬆️ Level ${up.level}: ${up.title}!`);
  if (fresh.length === 1) parts.push(`🏅 Neuer Erfolg: ${fresh[0].emoji} ${fresh[0].title}!`);
  else if (fresh.length > 1) parts.push(`🏅 ${fresh.length} neue Erfolge: ${fresh.map((b) => b.emoji).join(' ')}`);
  if (up || fresh.length || party) confetti({ big: !!up });
  if (!parts.length) return;
  toast(parts.join(' '), {
    ms: 8000,
    action: up || fresh.length ? { label: 'Ansehen', run: () => void (window.location.hash = '#/profil') } : undefined,
  });
  if ('vibrate' in navigator) navigator.vibrate?.([30, 60, 30]);
}
