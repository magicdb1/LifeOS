import type { Grade } from '../db/schema';

export type Rounding = 0.5 | 0.1 | 0.01;

export function weightedAverage(grades: Pick<Grade, 'value' | 'weight'>[]): number | null {
  const w = grades.reduce((s, g) => s + g.weight, 0);
  if (!grades.length || w <= 0) return null;
  return grades.reduce((s, g) => s + g.value * g.weight, 0) / w;
}

export function roundGrade(v: number, step: Rounding) {
  const r = Math.round(v / step) * step;
  return Math.round(r * 100) / 100;
}

export function formatGrade(v: number | null, step: Rounding = 0.1) {
  if (v === null) return '–';
  const r = roundGrade(v, step);
  return r.toFixed(step === 0.01 ? 2 : 1);
}

export function gradeColor(v: number | null) {
  if (v === null) return 'text-zinc-400';
  if (v >= 5) return 'text-emerald-400';
  if (v >= 4) return 'text-amber-400';
  return 'text-rose-400';
}

/** Parse "5.5", "5,5", "5-" (=4.75), "5+" (=5.25). Returns null if outside 1–6. */
export function parseGrade(raw: string): number | null {
  const s = raw.trim().replace(',', '.');
  const m = s.match(/^(\d(?:\.\d{1,2})?)([+-])?$/);
  if (!m) return null;
  let v = parseFloat(m[1]);
  if (m[2] === '+') v += 0.25;
  if (m[2] === '-') v -= 0.25;
  return v >= 1 && v <= 6 ? v : null;
}
