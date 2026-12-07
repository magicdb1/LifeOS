import { parseGrade } from '../grades';
import { parseDate, type ImportRow } from './types';

const DATE_RE = /(\d{1,2}\.\d{1,2}\.\d{2,4}|\d{4}-\d{2}-\d{2})/;
const GRADE_RE = /(?:^|\s)([1-6](?:[.,]\d{1,2})?[+-]?)(?=\s|$)/g;
const WEIGHT_RE = /(?:gewicht(?:ung)?|faktor)\s*:?\s*(\d+(?:[.,]\d+)?)\s*(%)?|(?:^|\s)[x×]\s?(\d+(?:[.,]\d+)?)(?=\s|$)/i;

/**
 * Parses free text copied from a school portal. Each line should contain a date and a grade;
 * the rest becomes subject (+ title, separated by " - ", tab or 2+ spaces).
 * Lines without a date but with a grade inherit the last seen date. A subject-only line sets the current subject.
 */
export function parseGradeText(text: string, fallbackDate?: string): { rows: ImportRow[]; unparsed: string[] } {
  const rows: ImportRow[] = [];
  const unparsed: string[] = [];
  let lastDate = fallbackDate ?? null;
  let currentSubject = '';
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    let rest = line;
    const dm = rest.match(DATE_RE);
    const date = dm ? parseDate(dm[1]) : null;
    if (dm) rest = rest.replace(dm[0], ' ');

    let weight = 1;
    const wm = rest.match(WEIGHT_RE);
    if (wm) {
      weight = parseFloat((wm[1] ?? wm[3]).replace(',', '.'));
      if (wm[2]) weight /= 100;
      rest = rest.replace(wm[0], ' ');
    }

    const grades = [...rest.matchAll(GRADE_RE)];
    const gm = grades.at(-1);
    const value = gm ? parseGrade(gm[1]) : null;
    if (value === null) {
      if (!date && /^[\p{L}][\p{L}\s&./-]{1,60}$/u.test(line) && line.split(/\s+/).length <= 4) currentSubject = line;
      else unparsed.push(line);
      continue;
    }
    rest = (rest.slice(0, gm!.index) + rest.slice(gm!.index! + gm![0].length)).trim();
    const parts = rest.split(/\t+|\s{2,}|\s[-–|]\s|;/).map((p) => p.trim()).filter(Boolean);
    let subject = parts[0] ?? '';
    let title = parts.slice(1).join(' – ');
    if (!subject || (currentSubject && parts.length <= 1)) {
      title = subject; subject = currentSubject;
    }
    const d = date ?? lastDate;
    if (!subject || !d) { unparsed.push(line); continue; }
    if (date) lastDate = date;
    rows.push({ subject, date: d, value, weight, title });
  }
  return { rows, unparsed };
}
