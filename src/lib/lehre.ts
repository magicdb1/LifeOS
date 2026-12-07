import type { Category, Grade, Subject } from '../db/schema';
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

/**
 * Bereich average like schulNetz: mean of the subject averages (each rounded to 0.1),
 * weighted by subject weight, rounded to 0.1.
 */
export function categoryAverage(stats: SubjectStat[]) {
  const rated = stats.filter((s) => s.avg !== null);
  const v = weightedAverage(rated.map((s) => ({ value: roundGrade(s.avg!, 0.1), weight: s.subject.weight || 1 })));
  return v === null ? null : roundGrade(v, 0.1);
}

export interface CategoryStat { category: Category; subjects: SubjectStat[]; avg: number | null }

/** Groups subjects by Bereich. Bereiche used by subjects but not defined get weight 0. */
export function categoryStats(categories: Category[], stats: SubjectStat[]): CategoryStat[] {
  const all = [...categories].sort((a, b) => a.order - b.order);
  for (const s of stats) {
    if (!all.some((c) => c.name === s.subject.category)) all.push({ id: `tmp:${s.subject.category}`, name: s.subject.category, weight: 0, order: 999 });
  }
  return all.map((category) => {
    const subjects = stats.filter((s) => s.subject.category === category.name);
    return { category, subjects, avg: categoryAverage(subjects) };
  });
}

/**
 * Provisional final grade: Bereich averages weighted by their percent.
 * Bereiche without grades are left out (like the "-" for IPA in schulNetz).
 * If no Bereich with grades has a weight, all count equally.
 */
export function finalGrade(cats: CategoryStat[]) {
  const rated = cats.filter((c) => c.avg !== null);
  if (!rated.length) return null;
  const weighted = rated.some((c) => c.category.weight > 0);
  return weightedAverage(rated.map((c) => ({ value: c.avg!, weight: weighted ? c.category.weight : 1 })));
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

/** Suggested Bereiche when none are defined yet (Informatiker/in EFZ, BiVo 2021). */
export const DEFAULT_CATEGORIES: Omit<Category, 'id'>[] = [
  { name: 'IPA', weight: 40, order: 0 },
  { name: 'Informatikkompetenzen', weight: 24, order: 1 },
  { name: 'Allgemeinbildung', weight: 20, order: 2 },
  { name: 'Erweiterte Grundkompetenzen', weight: 10, order: 3 },
  { name: 'Überbetriebliche Kurse', weight: 6, order: 4 },
  { name: 'Berufsbildung', weight: 0, order: 5 },
  { name: 'Sport', weight: 0, order: 6 },
];
