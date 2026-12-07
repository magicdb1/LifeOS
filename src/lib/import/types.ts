import { db, type Subject, type SubjectCategory } from '../../db/schema';
import { iso } from '../dates';

export interface ImportRow { subject: string; date: string; value: number; weight: number; title: string; semester?: number }
export type Field = 'subject' | 'date' | 'value' | 'weight' | 'title' | 'semester' | 'ignore';
export const FIELD_LABELS: Record<Field, string> = {
  subject: 'Fach', date: 'Datum', value: 'Note', weight: 'Gewichtung', title: 'Titel', semester: 'Semester', ignore: '– ignorieren –',
};

/** Accepts 12.03.2026, 12.3.26, 2026-03-12, 12/03/2026, Excel serial numbers. */
export function parseDate(raw: unknown): string | null {
  // Excel dates arrive at local midnight: read the local date, not UTC (which would be the day before in Switzerland)
  if (raw instanceof Date && !isNaN(raw.getTime())) return iso(raw);
  if (typeof raw === 'number' && raw > 20000 && raw < 80000) {
    const d = new Date(Date.UTC(1899, 11, 30) + raw * 86400000);
    return d.toISOString().slice(0, 10);
  }
  const s = String(raw ?? '').trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[./](\d{1,2})[./](\d{2,4})$/);
  if (m) {
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  return null;
}

/** Guess column mapping from header names. */
export function guessField(header: string): Field {
  const h = header.toLowerCase();
  if (/fach|modul|subject|kurs/.test(h)) return 'subject';
  if (/datum|date|tag/.test(h)) return 'date';
  if (/note|grade|wert|resultat/.test(h)) return 'value';
  if (/gewicht|weight|faktor/.test(h)) return 'weight';
  if (/titel|title|thema|prüfung|test|bezeichnung/.test(h)) return 'title';
  if (/semester|sem/.test(h)) return 'semester';
  return 'ignore';
}

export const gradeKey = (subjectId: string, date: string, value: number, title: string) => `${subjectId}|${date}|${value}|${title.trim().toLowerCase()}`;

/** Writes rows to DB, creating unknown subjects. Skips duplicates. */
export async function commitImport(rows: ImportRow[], category: SubjectCategory) {
  return db.transaction('rw', db.subjects, db.grades, async () => {
    const subjects = await db.subjects.toArray();
    const byName = new Map(subjects.map((s) => [s.name.trim().toLowerCase(), s.id]));
    const existing = new Set((await db.grades.toArray()).map((g) => gradeKey(g.subjectId, g.date, g.value, g.title)));
    let added = 0, skipped = 0, newSubjects = 0;
    for (const r of rows) {
      const key = r.subject.trim().toLowerCase();
      let sid = byName.get(key);
      if (sid === undefined) {
        sid = (await db.subjects.add({ name: r.subject.trim(), category, weight: 1, semester: r.semester } as Subject)) as string;
        byName.set(key, sid);
        newSubjects++;
      }
      const k = gradeKey(sid, r.date, r.value, r.title);
      if (existing.has(k)) { skipped++; continue; }
      existing.add(k);
      await db.grades.add({ subjectId: sid, date: r.date, value: r.value, weight: r.weight, title: r.title, semester: r.semester } as never);
      added++;
    }
    return { added, skipped, newSubjects };
  });
}
