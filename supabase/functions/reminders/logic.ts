// Pure reminder logic (no Deno/Node APIs) — shared by the Edge Function and the unit tests.

export interface Rec { tbl: string; id: string; data: Record<string, unknown> }
export interface Payload { title: string; body: string; url: string; tag: string }
export type Kind = 'habits' | 'exams' | 'todos' | 'weekly' | 'monthly';

/** Local date (YYYY-MM-DD), tomorrow and minutes since midnight in a time zone. */
export function localParts(now: Date, tz: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  const date = `${parts.year}-${parts.month}-${parts.day}`;
  const t = new Date(`${date}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + 1);
  return { date, tomorrow: t.toISOString().slice(0, 10), minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

/** A reminder set for HH:MM is due during the hour after that time (cron runs every 15 min). */
export function isDue(time: string | null | undefined, minutes: number) {
  if (!time || !/^\d{2}:\d{2}$/.test(time)) return false;
  const [h, m] = time.split(':').map(Number);
  const diff = minutes - (h * 60 + m);
  return diff >= 0 && diff < 60;
}

const list = (items: string[], max = 3) => (items.length <= max ? items.join(', ') : `${items.slice(0, max).join(', ')} +${items.length - max}`);

const habitOpts = (h: Rec): StreakOptions => ({
  restDays: Number(h.data.restDays ?? 0),
  pauses: h.data.pauses as Pause[] | undefined,
  boughtFreezes: h.data.boughtFreezes as string[] | undefined,
});

/**
 * Open habits; paused ones (vacation, sick) are left out. `checks` reach back in time (for the
 * streaks): if leaving a habit undone today would end its streak, the reminder says so.
 */
export function habitReminder(habits: Rec[], checks: Rec[], today: string): Payload | null {
  const byHabit = new Map<string, Set<string>>();
  for (const c of checks) {
    const id = String(c.data.habitId);
    if (!byHabit.has(id)) byHabit.set(id, new Set());
    byHabit.get(id)!.add(String(c.data.date));
  }
  const open = habits
    .filter((h) => !h.data.archived && !byHabit.get(h.id)?.has(today) && !pauseOn(h.data.pauses as Pause[] | undefined, today))
    .sort((a, b) => Number(a.data.order ?? 0) - Number(b.data.order ?? 0));
  if (!open.length) return null;
  const risky = open
    .map((h) => ({ h, n: streakAtRisk(byHabit.get(h.id) ?? new Set(), today, habitOpts(h)) }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n);
  if (risky.length) {
    return {
      title: risky.length === 1 ? `🔥 Deine ${risky[0].n}er-Serie ist in Gefahr!` : `🔥 ${risky.length} Serien in Gefahr!`,
      body: `${list(risky.map(({ h, n }) => `${h.data.emoji ?? ''} ${h.data.name} (${n})`.trim()))}: heute noch erledigen, sonst ist die Serie weg.`,
      url: './#/?check=habits',
      tag: 'habits',
    };
  }
  return {
    title: open.length === 1 ? '🌱 1 Habit noch offen' : `🌱 ${open.length} Habits noch offen`,
    body: list(open.map((h) => `${h.data.emoji ?? ''} ${h.data.name}`.trim())),
    url: './#/?check=habits', // opens the quick check sheet
    tag: 'habits',
  };
}

export function examReminder(examsTomorrow: Rec[]): Payload | null {
  if (!examsTomorrow.length) return null;
  const e = examsTomorrow.map((x) => `${x.data.title}${x.data.time ? ` um ${x.data.time}` : ''}`);
  return { title: examsTomorrow.length === 1 ? '📝 Morgen ist Prüfung' : `📝 Morgen: ${examsTomorrow.length} Prüfungen`, body: list(e, 2), url: './#/lehre', tag: 'exams' };
}

export function todoReminder(dayTodos: Rec[], today: string): Payload | null {
  const open = dayTodos.filter((t) => !t.data.done && t.data.scope === 'day' && String(t.data.period) <= today);
  if (!open.length) return null;
  const overdue = open.filter((t) => String(t.data.period) < today).length;
  return {
    title: `📋 ${open.length} ${open.length === 1 ? 'Todo' : 'Todos'} für heute`,
    body: list(open.map((t) => String(t.data.title))) + (overdue ? ` (${overdue} überfällig)` : ''),
    url: './#/todos',
    tag: 'todos',
  };
}

// ---------- weekly / monthly summary ----------

export const addDays = (d: string, n: number) => {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};
const weekday = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay(); // 0 = Sunday
/** Monday of the Mon–Sun week a date is in. */
const weekStart = (d: string) => addDays(d, -((weekday(d) + 6) % 7));

/** A streak freeze is earned every FREEZE_EVERY done days in one streak; at most MAX_FREEZES are held. */
export const FREEZE_EVERY = 21;
export const MAX_FREEZES = 2;

/** A break for a habit (vacation or sick), both days included. */
/** `schild`: a streak shield bought in the XP shop, works like a pause. */
export interface Pause { from: string; to: string; reason: 'urlaub' | 'krank' | 'schild' }
/** `boughtFreezes`: dates freezes were bought in the XP shop (one entry per freeze). */
export interface StreakOptions { restDays?: number; pauses?: Pause[]; boughtFreezes?: string[] }

/** The pause covering a date, if any. */
export const pauseOn = (pauses: Pause[] | undefined, d: string) => pauses?.find((p) => p.from <= d && d <= p.to);

export interface StreakStats {
  current: number;
  longest: number;
  /** Rest days still free this week. */
  restLeft: number;
  /** Freezes held now. */
  freezes: number;
  /** Done days until the next freeze; null while MAX_FREEZES are held. */
  nextFreezeIn: number | null;
  /** Missed days a freeze saved the streak on. */
  frozen: Set<string>;
  /** Freezes earned in total. */
  earned: number;
  /** How often a streak ended. */
  breaks: number;
}

/**
 * Streaks counted in done days, walking forward from the first check to today.
 * `restDays` missed days per Mon–Sun week (any days, not fixed ones) don't break a streak, they just
 * don't count. A miss beyond that uses a freeze if one is held, otherwise it ends the streak (and
 * the progress towards the next freeze). Today, while not done yet, is never a miss. Days in a
 * pause (vacation, sick) are skipped: no miss, no rest day, no freeze; done anyway still counts.
 * Everything is derived from the checks, so it is the same on every device. Also used by the app.
 */
export function streakStats(dates: Set<string>, today: string, { restDays = 0, pauses, boughtFreezes = [] }: StreakOptions = {}): StreakStats {
  const frozen = new Set<string>();
  const first = [...dates].sort()[0];
  const bought = boughtFreezes.filter((b) => b <= today);
  if (!first) return { current: 0, longest: 0, restLeft: restDays, freezes: bought.length, nextFreezeIn: FREEZE_EVERY, frozen, earned: 0, breaks: 0 };
  let longest = 0, run = 0, misses = 0, week = '', progress = 0, earned = 0, breaks = 0;
  let freezes = bought.filter((b) => b < first).length; // bought before the first check
  for (let d = first; d <= today; d = addDays(d, 1)) {
    for (const b of bought) if (b === d) freezes++; // a bought freeze is there from its day on
    const w = weekStart(d);
    if (w !== week) { week = w; misses = 0; }
    if (dates.has(d)) {
      run++;
      if (freezes < MAX_FREEZES && ++progress === FREEZE_EVERY) { freezes++; earned++; progress = 0; }
    } else if (d !== today && !pauseOn(pauses, d) && ++misses > restDays) {
      if (freezes > 0) {
        freezes--;
        frozen.add(d);
        misses--; // the freeze covers this day, the rest days stay free
      } else {
        if (run > 0) breaks++;
        longest = Math.max(longest, run);
        run = 0;
        progress = 0;
        misses = 0; // a new streak starts after this day
      }
    }
  }
  longest = Math.max(longest, run);
  let used = 0;
  for (let d = weekStart(today); d < today; d = addDays(d, 1)) if (d >= first && !dates.has(d) && !frozen.has(d) && !pauseOn(pauses, d)) used++;
  return {
    current: run,
    longest,
    restLeft: Math.max(0, restDays - used),
    freezes,
    nextFreezeIn: freezes < MAX_FREEZES ? FREEZE_EVERY - progress : null,
    frozen,
    earned,
    breaks,
  };
}

/**
 * The current streak if leaving `today` undone would end it (no rest day, freeze or pause left), else 0.
 * A day that would just use up a rest day or a freeze is not a risk.
 */
export function streakAtRisk(dates: Set<string>, today: string, opts: StreakOptions = {}) {
  if (dates.has(today) || pauseOn(opts.pauses, today)) return 0;
  const now = streakStats(dates, today, opts).current;
  if (!now) return 0;
  return streakStats(dates, addDays(today, 1), opts).current === 0 ? now : 0;
}

export function isoWeek(d: string) {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7)); // Thursday of this week
  const yearStart = Date.UTC(t.getUTCFullYear(), 0, 1);
  return Math.ceil(((t.getTime() - yearStart) / 86400000 + 1) / 7);
}

export type ReviewKind = 'weekly' | 'monthly';
export interface ReviewRange { from: string; to: string; label: string; url: string }

/** Weekly summary on Sundays (Mon–Sun), monthly on the 1st (previous month). Null on other days. */
export function reviewRange(kind: ReviewKind, today: string): ReviewRange | null {
  if (kind === 'weekly') {
    if (weekday(today) !== 0) return null;
    return { from: addDays(today, -6), to: today, label: `Deine Woche (KW ${isoWeek(today)})`, url: `./#/review?period=week&ref=${today}` };
  }
  if (!today.endsWith('-01')) return null;
  const to = addDays(today, -1);
  const from = `${to.slice(0, 8)}01`;
  const month = new Intl.DateTimeFormat('de-CH', { month: 'long', timeZone: 'UTC' }).format(new Date(`${from}T00:00:00Z`));
  return { from, to, label: `Dein ${month}`, url: `./#/review?period=month&ref=${from}` };
}

/** checks may reach back further than the range (needed for streaks). */
export function reviewSummary(kind: ReviewKind, r: ReviewRange, habits: Rec[], checks: Rec[], todos: Rec[], grades: Rec[]): Payload | null {
  const active = habits.filter((h) => !h.data.archived);
  const byHabit = new Map<string, Set<string>>();
  for (const c of checks) {
    const id = String(c.data.habitId);
    if (!byHabit.has(id)) byHabit.set(id, new Set());
    byHabit.get(id)!.add(String(c.data.date));
  }

  let possible = 0, done = 0, best = { name: '', days: 0 };
  for (const h of active) {
    const set = byHabit.get(h.id) ?? new Set<string>();
    const start = String(h.data.createdAt ?? '').slice(0, 10);
    for (let d = r.from; d <= r.to; d = addDays(d, 1)) {
      if (d < start || (!set.has(d) && pauseOn(h.data.pauses as Pause[] | undefined, d))) continue;
      possible++;
      if (set.has(d)) done++;
    }
    const streak = streakStats(set, r.to, habitOpts(h)).current;
    if (streak > best.days) best = { name: `${h.data.emoji ?? ''} ${h.data.name}`.trim(), days: streak };
  }

  const todosDone = todos.filter((t) => t.data.done && String(t.data.doneAt ?? '').slice(0, 10) >= r.from && String(t.data.doneAt ?? '').slice(0, 10) <= r.to).length;
  const gs = grades.filter((g) => String(g.data.date) >= r.from && String(g.data.date) <= r.to);
  const w = gs.reduce((s, g) => s + Number(g.data.weight ?? 1), 0);
  const avg = w ? gs.reduce((s, g) => s + Number(g.data.value) * Number(g.data.weight ?? 1), 0) / w : null;

  const parts: string[] = [];
  if (possible) parts.push(`🌱 Habits ${Math.round((done / possible) * 100)}%`);
  if (todosDone) parts.push(`✅ ${todosDone} ${todosDone === 1 ? 'Todo' : 'Todos'} erledigt`);
  if (avg !== null) parts.push(`📝 Ø ${avg.toFixed(2)} aus ${gs.length} ${gs.length === 1 ? 'Note' : 'Noten'}`);
  if (best.days >= 3) parts.push(`🔥 ${best.name} ${best.days}× in Serie`);
  if (!parts.length) return null;
  return { title: `📊 ${r.label}`, body: parts.join(' · '), url: r.url, tag: `review-${kind}` };
}
