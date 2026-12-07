import type { Grade, Subject } from '../db/schema';
import { roundGrade, weightedAverage, type Rounding } from './grades';

export const gradeSemester = (g: Grade, s?: Subject) => g.semester ?? s?.semester;

export interface SubjectStat { subject: Subject; grades: Grade[]; avg: number | null; rounded: number | null }

export function subjectStats(subjects: Subject[], grades: Grade[], rounding: Rounding, semester: number | 'alle'): SubjectStat[] {
  return subjects.map((s) => {
    const gs = grades.filter((g) => g.subjectId === s.id && (semester === 'alle' || gradeSemester(g, s) === semester)).sort((a, b) => a.date.localeCompare(b.date));
    const avg = weightedAverage(gs);
    return { subject: s, grades: gs, avg, rounded: avg === null ? null : roundGrade(avg, rounding) };
  });
}

/** Overall average of the (rounded) subject averages, weighted by subject weight. */
export function overall(stats: SubjectStat[]) {
  const rated = stats.filter((s) => s.rounded !== null);
  return weightedAverage(rated.map((s) => ({ value: s.rounded!, weight: s.subject.weight })));
}

export function semestersOf(subjects: Subject[], grades: Grade[]) {
  const set = new Set<number>();
  const byId = new Map(subjects.map((s) => [s.id, s]));
  for (const g of grades) {
    const sem = gradeSemester(g, byId.get(g.subjectId));
    if (sem) set.add(sem);
  }
  return [...set].sort((a, b) => a - b);
}
