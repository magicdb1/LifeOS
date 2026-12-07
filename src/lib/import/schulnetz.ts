import { db, newCategoryId, type Category, type Grade, type Subject } from '../../db/schema';
import { parseDate } from './types';

/** Grade overview copied from the schulNetz portal ("Notenübersicht von …"). */
export interface SnModule { code: string; name: string; grades: { value: number; date: string }[]; portalAvg?: number }
export interface SnCategory { name: string; weight: number; portalAvg: number | null }
export interface SnOverview { semester?: number; semesterLabel?: string; modules: SnModule[]; categories: SnCategory[]; portalFinal?: number }

const CODE_RE = /^(?=.*[A-Z])[A-Z0-9+]{1,6}$/;
const NUM_RE = /^\d(?:\.\d{1,2})?$/;
const DATE_RE = /^\d{1,2}\.\d{1,2}\.\d{4}$/;
const PCT_RE = /^(\d{1,3})\s*%$/;

export const isSchulnetz = (text: string) => /Notenübersicht|Provisorische Abschlussnote/i.test(text);

export function parseSchulnetz(text: string): SnOverview {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const out: SnOverview = { modules: [], categories: [] };

  const semLine = lines.find((l) => /Semester/.test(l));
  if (semLine) {
    out.semesterLabel = semLine.replace(/\s*\(.*\)\s*$/, '');
    const m = semLine.match(/(\d)\.\s*Semester/);
    if (m) out.semester = Number(m[1]);
  }

  const endIdx = lines.findIndex((l) => /^(Notenverlauf|Provisorische Abschlussnoten)$/i.test(l));
  const moduleLines = (endIdx >= 0 ? lines.slice(0, endIdx) : lines).filter((l) => !/^Notenübersicht/i.test(l) && l !== semLine);

  let cur: SnModule | null = null;
  for (let i = 0; i < moduleLines.length; i++) {
    const l = moduleLines[i];
    const next = moduleLines[i + 1];
    if (CODE_RE.test(l) && next && !NUM_RE.test(next) && !DATE_RE.test(next)) {
      cur = { code: l, name: next, grades: [] };
      out.modules.push(cur);
      i++;
      continue;
    }
    if (!cur) continue;
    if (NUM_RE.test(l)) {
      if (next && DATE_RE.test(next)) {
        cur.grades.push({ value: Number(l), date: parseDate(next)! });
        i++;
      } else if (/^\d\.\d$/.test(l) && cur.grades.length === 0) {
        cur.portalAvg = Number(l); // "4.2" summary line; the integer/half line before it is the rounded grade
      }
    }
  }

  if (endIdx >= 0) {
    const rest = lines.slice(endIdx + 1).filter((l) => !/^(Notenverlauf|Provisorische Abschlussnoten)$/i.test(l));
    for (let i = 0; i < rest.length; i++) {
      if (/^Provisorische Abschlussnote$/i.test(rest[i])) {
        const v = Number(rest[i + 1]);
        if (!isNaN(v)) out.portalFinal = v;
        break;
      }
      const pct = rest[i + 1]?.match(PCT_RE);
      if (pct) {
        const val = rest[i + 2];
        out.categories.push({ name: rest[i], weight: Number(pct[1]), portalAvg: val && /^\d/.test(val) ? Number(val) : null });
        i += val === '-' || /^\d/.test(val ?? '') ? 2 : 1;
      }
    }
  }
  return out;
}

/** Guess the Bereich of a module code (Informatiker/in EFZ). Falls back to the first Bereich. */
const UEK = new Set(['M106', 'M107', 'M187', 'M210', 'M223', 'M294', 'M295', 'M335']);
export function guessCategory(code: string, names: string[]): string {
  const find = (re: RegExp) => names.find((n) => re.test(n));
  let hit: string | undefined;
  if (code === 'IPA') hit = find(/^IPA/i);
  else if (code === 'SPO') hit = find(/sport/i);
  else if (/^(GS|SPK)$/.test(code)) hit = find(/allgemein/i);
  else if (/^(E|M|NWG|W\+R)\d$/.test(code)) hit = find(/grundkompetenz/i);
  else if (UEK.has(code)) hit = find(/überbetrieb|ük/i);
  else if (/^M\d{3}$/.test(code)) hit = find(/informatik/i);
  else hit = find(/berufsbildung/i);
  return hit ?? names[0] ?? 'Berufsschule';
}

export const subjectName = (m: SnModule) => `${m.code} ${m.name}`;

/** Finds an existing subject for a module: same code prefix or same name. */
function matchSubject(subjects: Subject[], m: SnModule) {
  const full = subjectName(m).toLowerCase();
  return subjects.find((s) => {
    const n = s.name.trim().toLowerCase();
    return n === full || n === m.code.toLowerCase() || n.startsWith(m.code.toLowerCase() + ' ');
  });
}

export async function commitSchulnetz(ov: SnOverview, catOf: Record<string, string>, semester: number | undefined, includeEmpty: boolean) {
  return db.transaction('rw', db.subjects, db.grades, db.categories, async () => {
    // 1. Bereiche with weights from the portal
    const existingCats = await db.categories.toArray();
    let order = existingCats.length;
    for (const c of ov.categories) {
      const found = existingCats.find((e) => e.name.toLowerCase() === c.name.toLowerCase());
      if (found) await db.categories.update(found.id, { weight: c.weight });
      else await db.categories.add({ id: await newCategoryId(c.name), name: c.name, weight: c.weight, order: order++ } as Category);
    }
    // Bereiche chosen for modules that the overview didn't list
    const allCats = await db.categories.toArray();
    for (const name of new Set(Object.values(catOf))) {
      if (!allCats.some((c) => c.name === name)) await db.categories.add({ id: await newCategoryId(name), name, weight: 0, order: order++ } as Category);
    }

    // 2. Subjects + grades, skipping grades that already exist
    const subjects = await db.subjects.toArray();
    // match on subject + date + value only: a grade entered by hand (with a title) must not be imported twice
    const sameGrade = (sid: string, date: string, value: number) => `${sid}|${date}|${value}`;
    const existing = new Set((await db.grades.toArray()).map((g) => sameGrade(g.subjectId, g.date, g.value)));
    let added = 0, skipped = 0, newSubjects = 0;
    for (const m of ov.modules) {
      if (!m.grades.length && !includeEmpty) continue;
      let s = matchSubject(subjects, m);
      if (!s) {
        s = { id: '', name: subjectName(m), category: catOf[m.code], weight: 1, semester } as Subject;
        s.id = (await db.subjects.add(s)) as string;
        subjects.push(s);
        newSubjects++;
      } // existing subjects keep their Bereich (it may have been changed by hand)
      for (const g of m.grades) {
        const k = sameGrade(s.id, g.date, g.value);
        if (existing.has(k)) { skipped++; continue; }
        existing.add(k);
        await db.grades.add({ subjectId: s.id, date: g.date, value: g.value, weight: 1, title: '', semester } as Grade);
        added++;
      }
    }
    return { added, skipped, newSubjects };
  });
}
