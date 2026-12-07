// Pure reminder logic (no Deno/Node APIs) — shared by the Edge Function and the unit tests.

export interface Rec { tbl: string; id: string; data: Record<string, unknown> }
export interface Payload { title: string; body: string; url: string; tag: string }
export type Kind = 'habits' | 'exams' | 'todos';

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

export function habitReminder(habits: Rec[], checksToday: Rec[]): Payload | null {
  const done = new Set(checksToday.map((c) => String(c.data.habitId)));
  const open = habits.filter((h) => !h.data.archived && !done.has(h.id)).sort((a, b) => Number(a.data.order ?? 0) - Number(b.data.order ?? 0));
  if (!open.length) return null;
  return {
    title: open.length === 1 ? '🌱 1 Habit noch offen' : `🌱 ${open.length} Habits noch offen`,
    body: list(open.map((h) => `${h.data.emoji ?? ''} ${h.data.name}`.trim())),
    url: './#/',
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
