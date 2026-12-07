import { useLiveQuery } from 'dexie-react-hooks';
import { subDays } from 'date-fns';
import { db, type Habit } from '../db/schema';
import { iso, streaks, today } from './dates';
import { MILESTONES, milestoneText } from './toast';
import { announce } from './achievements';
import { MAX_FREEZES, pauseOn } from '../../supabase/functions/reminders/logic';

export async function toggleCheck(habitId: string, date: string) {
  // read + write in one transaction: a fast double tap is applied as two toggles, one after the other
  const checked = await db.transaction('rw', db.habitChecks, async () => {
    const existing = await db.habitChecks.get([habitId, date]);
    if (existing) await db.habitChecks.delete([habitId, date]);
    else await db.habitChecks.put({ habitId, date });
    return !existing;
  });
  if (checked) (date === today() ? celebrate(habitId) : Promise.resolve({ parts: [], party: false })).then(({ parts, party }) => announce(parts, { party })).catch(() => {});
  return checked;
}

/**
 * 🎉 when today's check completes a 7/14/30/… streak (done days; rest days don't count), earns a ❄️ freeze
 * or finishes all habits due today. `party`: worth confetti.
 */
async function celebrate(habitId: string): Promise<{ parts: string[]; party: boolean }> {
  const t = today();
  const [habit, rows, active, todays] = await Promise.all([
    db.habits.get(habitId),
    db.habitChecks.where('habitId').equals(habitId).toArray(),
    db.habits.where('archived').equals(0).toArray(),
    db.habitChecks.where('date').equals(t).toArray(),
  ]);
  if (!habit) return { parts: [], party: false };
  const dates = new Set(rows.map((r) => r.date));
  const after = streaks(dates, new Date(), habit);
  dates.delete(t);
  const before = streaks(dates, new Date(), habit);
  const parts: string[] = [];
  if (MILESTONES.includes(after.current)) {
    parts.push(habit.restDays ? `🎉 ${after.current}× in Serie: ${habit.emoji} ${habit.name}. Stark drangeblieben!` : `🎉 ${after.current} Tage in Folge: ${habit.emoji} ${habit.name}. ${milestoneText(after.current)}`);
  }
  if (after.freezes > before.freezes) {
    parts.push(`❄️ Freeze verdient für ${habit.emoji} ${habit.name}! Er rettet deine Serie an einem verpassten Tag (${after.freezes}/${MAX_FREEZES}).`);
  }
  let party = MILESTONES.includes(after.current);
  // the last habit due today: all done
  const doneToday = new Set(todays.map((c) => c.habitId));
  const due = active.filter((h) => doneToday.has(h.id) || !pauseOn(h.pauses, t));
  if (due.length >= 2 && due.every((h) => doneToday.has(h.id))) {
    parts.push('✨ Alle Habits für heute erledigt!');
    party = true;
  }
  return { parts, party };
}

/** How an undone day shows in a habit's heatmap: covered by a freeze, or in a pause. */
export function dayMark(habit: Pick<Habit, 'pauses'>, frozen: Set<string>, d: string) {
  return frozen.has(d) ? ('frozen' as const) : pauseOn(habit.pauses, d)?.reason;
}

export function useActiveHabits() {
  return useLiveQuery(() => db.habits.where('archived').equals(0).sortBy('order'), []);
}

/** Map habitId -> Set of checked dates within the last `days` days (plus all for streaks if `all`). */
export function useChecks(days?: number) {
  return useLiveQuery(async () => {
    const from = days ? iso(subDays(new Date(), days)) : '0000';
    const rows = await db.habitChecks.where('date').aboveOrEqual(from).toArray();
    const map = new Map<string, Set<string>>();
    for (const r of rows) {
      if (!map.has(r.habitId)) map.set(r.habitId, new Set());
      map.get(r.habitId)!.add(r.date);
    }
    return map;
  }, [days]);
}

/** Fraction of active habits done on a date → heat level 0–4. */
export function totalLevel(habits: Habit[], checks: Map<string, Set<string>>, date: string) {
  const relevant = habits.filter((h) => h.createdAt.slice(0, 10) <= date && (checks.get(h.id)?.has(date) || !pauseOn(h.pauses, date)));
  if (!relevant.length) return 0;
  const done = relevant.filter((h) => checks.get(h.id)?.has(date)).length;
  if (!done) return 0;
  return Math.max(1, Math.ceil((done / relevant.length) * 4));
}

/** Share of the last `days` days done; days in a pause don't count (unless done anyway). */
export function rate(dates: Set<string> | undefined, days: number, habit: Pick<Habit, 'createdAt' | 'pauses'>) {
  const start = habit.createdAt.slice(0, 10);
  let possible = 0, done = 0;
  for (let i = 0; i < days; i++) {
    const d = iso(subDays(new Date(), i));
    if (d < start) break;
    if (!dates?.has(d) && pauseOn(habit.pauses, d)) continue;
    possible++;
    if (dates?.has(d)) done++;
  }
  return possible ? done / possible : 0;
}
