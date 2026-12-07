import { useLiveQuery } from 'dexie-react-hooks';
import { addDays, parseISO } from 'date-fns';
import { db, type Habit } from '../db/schema';
import { iso, streaks, today } from './dates';
import { pauseOn } from '../../supabase/functions/reminders/logic';
import { toast } from './toast';

/** Badges are worked out from the data; once reached they stay unlocked (kept in settings). */
export interface Badge { id: string; emoji: string; title: string; desc: string; value: number; goal: number }
export interface BadgeState extends Badge { unlocked: boolean; at?: string }

const KEY = 'badges'; // settings row: { [badgeId]: 'YYYY-MM-DD' unlocked on }

export interface BadgeInput { habits: Habit[]; checks: Map<string, Set<string>>; todosDone: number; today: string }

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
    { id: 'first', emoji: '🌱', title: 'Erster Schritt', desc: 'Das erste Habit abgehakt', value: total, goal: 1 },
    { id: 'streak7', emoji: '🔥', title: 'Eine Woche', desc: 'Serie von 7', value: longest, goal: 7 },
    { id: 'streak30', emoji: '🏅', title: 'Ein Monat', desc: 'Serie von 30', value: longest, goal: 30 },
    { id: 'streak100', emoji: '🏆', title: 'Dreistellig', desc: 'Serie von 100', value: longest, goal: 100 },
    { id: 'streak365', emoji: '👑', title: 'Ein ganzes Jahr', desc: 'Serie von 365', value: longest, goal: 365 },
    { id: 'total100', emoji: '💯', title: 'Hundert', desc: '100× ein Habit erledigt', value: total, goal: 100 },
    { id: 'total500', emoji: '🎯', title: 'Fünfhundert', desc: '500× ein Habit erledigt', value: total, goal: 500 },
    { id: 'total1000', emoji: '🚀', title: 'Tausend', desc: '1000× ein Habit erledigt', value: total, goal: 1000 },
    { id: 'freeze', emoji: '❄️', title: 'Eiskalt', desc: 'Den ersten Freeze verdient', value: earned, goal: 1 },
    { id: 'saved', emoji: '🧊', title: 'Gerettet', desc: 'Ein Freeze hat deine Serie gerettet', value: saved, goal: 1 },
    { id: 'comeback', emoji: '🦅', title: 'Comeback', desc: 'Nach einer verlorenen Serie wieder 14 geschafft', value: comeback, goal: 14 },
    { id: 'perfectDay', emoji: '✨', title: 'Perfekter Tag', desc: 'An einem Tag alle Habits erledigt (mind. 2)', value: perfect.size ? 1 : 0, goal: 1 },
    { id: 'perfectWeek', emoji: '🌟', title: 'Perfekte Woche', desc: 'Mo–So jeden Tag alle Habits erledigt', value: bestWeek, goal: 7 },
    { id: 'habits5', emoji: '🧩', title: 'Vielseitig', desc: '5 aktive Habits gleichzeitig', value: active.length, goal: 5 },
    { id: 'todos50', emoji: '✅', title: 'Macher', desc: '50 Todos erledigt', value: todosDone, goal: 50 },
    { id: 'todos250', emoji: '⚡', title: 'Unaufhaltsam', desc: '250 Todos erledigt', value: todosDone, goal: 250 },
  ];
}

async function load(): Promise<BadgeInput> {
  const [habits, rows, todosDone] = await Promise.all([db.habits.toArray(), db.habitChecks.toArray(), db.todos.where('done').equals(1).count()]);
  const checks = new Map<string, Set<string>>();
  for (const r of rows) {
    if (!checks.has(r.habitId)) checks.set(r.habitId, new Set());
    checks.get(r.habitId)!.add(r.date);
  }
  return { habits, checks, todosDone, today: today() };
}

const stored = async () => ((await db.settings.get(KEY))?.value ?? {}) as Record<string, string>;

/** All badges with their unlock state, live. */
export function useBadges(): BadgeState[] | undefined {
  return useLiveQuery(async () => {
    const [input, seen] = await Promise.all([load(), stored()]);
    return computeBadges(input).map((b) => ({ ...b, unlocked: !!seen[b.id] || b.value >= b.goal, at: seen[b.id] }));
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

/** One toast for what just happened (`parts`) plus any badge it unlocked. */
export async function announce(parts: string[] = []) {
  const fresh = await unlockNewBadges().catch(() => []);
  if (fresh.length === 1) parts.push(`🏅 Neuer Erfolg: ${fresh[0].emoji} ${fresh[0].title}!`);
  else if (fresh.length > 1) parts.push(`🏅 ${fresh.length} neue Erfolge: ${fresh.map((b) => b.emoji).join(' ')}`);
  if (!parts.length) return;
  toast(parts.join(' '), {
    ms: 6000,
    action: fresh.length ? { label: 'Ansehen', run: () => void (window.location.hash = '#/erfolge') } : undefined,
  });
  if ('vibrate' in navigator) navigator.vibrate?.([30, 60, 30]);
}
