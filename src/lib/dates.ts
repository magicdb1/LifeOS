import { addDays, format, getISOWeek, getISOWeekYear, parseISO, startOfISOWeek, endOfISOWeek, startOfMonth, endOfMonth, subDays, differenceInCalendarDays } from 'date-fns';
import { de } from 'date-fns/locale';

export const iso = (d: Date) => format(d, 'yyyy-MM-dd');
export const today = () => iso(new Date());
export const fmt = (d: string | Date, pattern = 'd. MMM yyyy') => format(typeof d === 'string' ? parseISO(d) : d, pattern, { locale: de });

/** Columns of 7 days (Mon–Sun) covering at least `days` days ending at `end`. null = outside range/future. */
export function heatmapWeeks(end: Date, days = 90): (string | null)[][] {
  const first = subDays(end, days - 1);
  const start = startOfISOWeek(first);
  const last = endOfISOWeek(end);
  const weeks: (string | null)[][] = [];
  for (let d = start; d <= last; d = addDays(d, 7)) {
    const col: (string | null)[] = [];
    for (let i = 0; i < 7; i++) {
      const day = addDays(d, i);
      col.push(day < first || day > end ? null : iso(day));
    }
    weeks.push(col);
  }
  return weeks;
}

export function rangeDays(from: Date, to: Date): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(iso(d));
  return out;
}

export type Period = 'week' | 'month';
export function periodKey(period: Period, d: Date) {
  return period === 'week' ? `${getISOWeekYear(d)}-W${String(getISOWeek(d)).padStart(2, '0')}` : format(d, 'yyyy-MM');
}
export function periodRange(period: Period, d: Date): [Date, Date] {
  return period === 'week' ? [startOfISOWeek(d), endOfISOWeek(d)] : [startOfMonth(d), endOfMonth(d)];
}
export function periodLabel(period: Period, d: Date) {
  if (period === 'month') return format(d, 'MMMM yyyy', { locale: de });
  const [a, b] = periodRange('week', d);
  return `KW ${getISOWeek(d)} · ${format(a, 'd. MMM', { locale: de })} – ${format(b, 'd. MMM', { locale: de })}`;
}

/** Current streak (counting back from today, today optional) and longest streak. */
export function streaks(dates: Set<string>, now = new Date()) {
  let current = 0;
  let d = dates.has(iso(now)) ? now : subDays(now, 1);
  while (dates.has(iso(d))) { current++; d = subDays(d, 1); }
  const sorted = [...dates].sort();
  let longest = 0, run = 0, prev: string | null = null;
  for (const s of sorted) {
    run = prev && differenceInCalendarDays(parseISO(s), parseISO(prev)) === 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = s;
  }
  return { current, longest };
}
