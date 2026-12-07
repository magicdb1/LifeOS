import { differenceInCalendarDays, parseISO } from 'date-fns';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/schema';
import { useToday } from './hooks';

export const daysUntil = (date: string, now = new Date()) => differenceInCalendarDays(parseISO(date), now);

/** "Heute", "Morgen", "in 5 Tagen", "in 3 Wochen", "vor 2 Tagen". */
export function countdown(date: string, now = new Date()) {
  const d = daysUntil(date, now);
  if (d === 0) return 'Heute';
  if (d === 1) return 'Morgen';
  if (d === -1) return 'Gestern';
  if (d < 0) return `vor ${-d} Tagen`;
  if (d < 14) return `in ${d} Tagen`;
  const w = Math.round(d / 7);
  return `in ${w} Wochen`;
}

/** Tailwind classes for urgency: today/tomorrow red, within a week amber, later neutral. */
export function urgency(date: string, now = new Date()) {
  const d = daysUntil(date, now);
  if (d < 0) return 'bg-card2 text-muted';
  if (d <= 1) return 'bg-rose-500/20 text-rose-300';
  if (d <= 7) return 'bg-amber-500/20 text-amber-300';
  return 'bg-card2 text-fg';
}

/** Exams from today on, soonest first. */
export function useUpcomingExams(subjectId?: string) {
  const day = useToday();
  return useLiveQuery(async () => {
    const all = await db.exams.where('date').aboveOrEqual(day).sortBy('date');
    return subjectId ? all.filter((e) => e.subjectId === subjectId) : all;
  }, [subjectId, day]);
}

/** Past exams that still have no grade, latest first. */
export function useUngradedExams(subjectId?: string) {
  const day = useToday();
  return useLiveQuery(async () => {
    const all = await db.exams.where('date').below(day).filter((e) => !e.gradeId).reverse().sortBy('date');
    return subjectId ? all.filter((e) => e.subjectId === subjectId) : all;
  }, [subjectId, day]);
}
