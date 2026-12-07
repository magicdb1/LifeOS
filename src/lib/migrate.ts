import Dexie from 'dexie';
import { db, TABLES } from '../db/schema';
import { uuid } from './uuid';

type Row = Record<string, unknown>;
export type TableData = Partial<Record<(typeof TABLES)[number], Row[]>>;

/** Converts data with numeric auto-increment ids (backup/DB format v1) to string ids, remapping all references. */
export function remapV1(data: TableData, makeId: () => string = uuid): TableData {
  const maps = { habits: new Map<unknown, string>(), projects: new Map<unknown, string>(), subjects: new Map<unknown, string>() };
  const withNewId = (tbl: keyof typeof maps) =>
    (data[tbl] ?? []).map((r) => {
      const id = makeId();
      maps[tbl].set(r.id, id);
      return { ...r, id };
    });
  const ref = (m: Map<unknown, string>, v: unknown) => (v === undefined || v === null ? undefined : m.get(v));

  return {
    habits: withNewId('habits'),
    projects: withNewId('projects'),
    subjects: withNewId('subjects'),
    habitChecks: (data.habitChecks ?? []).filter((c) => maps.habits.has(c.habitId)).map((c) => ({ ...c, habitId: maps.habits.get(c.habitId) })),
    logEntries: (data.logEntries ?? []).map((e) => ({ ...e, id: makeId(), projectId: ref(maps.projects, e.projectId) })),
    grades: (data.grades ?? []).filter((g) => maps.subjects.has(g.subjectId)).map((g) => ({ ...g, id: makeId(), subjectId: maps.subjects.get(g.subjectId) })),
    learnItems: (data.learnItems ?? []).map((l) => ({ ...l, id: makeId(), subjectId: ref(maps.subjects, l.subjectId) })),
    reviews: (data.reviews ?? []).map((r) => ({ ...r, id: `${r.period}:${r.key}`, updatedAtIso: r.updatedAt, updatedAt: undefined })),
    settings: data.settings ?? [],
  };
}

export async function writeTables(data: TableData) {
  await db.transaction('rw', TABLES.map((t) => db.table(t)), async () => {
    for (const t of TABLES) {
      const rows = data[t];
      if (rows?.length) await db.table(t).bulkPut(rows);
    }
  });
}

/** One-time move from the old 'lifeos' database (numeric ids) to 'lifeos-v2'. */
export async function migrateFromV1() {
  if (!(await Dexie.exists('lifeos'))) return;
  const old = new Dexie('lifeos');
  await old.open(); // opens with whatever schema exists
  const data: TableData = {};
  for (const t of TABLES) {
    if (old.tables.some((x) => x.name === t)) data[t] = await old.table(t).toArray();
  }
  old.close();
  const hasData = TABLES.some((t) => t !== 'settings' && (data[t]?.length ?? 0) > 0);
  if (hasData && (await db.habits.count()) + (await db.subjects.count()) + (await db.logEntries.count()) === 0) {
    await writeTables(remapV1(data));
  }
  await Dexie.delete('lifeos');
}
