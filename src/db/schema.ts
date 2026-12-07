import Dexie, { type DBCore, type DBCoreMutateRequest, type DBCoreTransaction, type EntityTable, type Middleware, type Transaction } from 'dexie';
import { uuid } from '../lib/uuid';
import { stamp } from './clock';

/** Every synced row carries `updatedAt` (ms since epoch), stamped automatically by hooks below. */
interface Synced { updatedAt?: number }

import type { Pause } from '../../supabase/functions/reminders/logic';
export type { Pause };
export interface Habit extends Synced { id: string; name: string; emoji: string; color: string; createdAt: string; archived: 0 | 1; order: number; /** Missed days per Mon–Sun week that keep the streak alive (0–3, flexible, not fixed days). */ restDays?: number; /** Vacation / sick ranges: those days don't count. */ pauses?: Pause[]; /** Days freezes were bought in the XP shop. */ boughtFreezes?: string[] }
export interface HabitCheck extends Synced { habitId: string; date: string }
export type ProjectType = 'projekt' | 'idee';
export type ProjectStatus = 'aktiv' | 'pausiert' | 'fertig';
export interface Project extends Synced { id: string; name: string; type: ProjectType; status: ProjectStatus; color: string; createdAt: string; description?: string }
export interface LogEntry extends Synced { id: string; date: string; projectId?: string; text: string; tags: string[]; mood?: number; createdAt: string }
/** Name of a grade category (Bereich), e.g. 'Informatikkompetenzen'. */
export type SubjectCategory = string;
/** Bereich with its weight in percent for the final grade (like 'Informatikkompetenzen 24%'). */
export interface Category extends Synced { id: string; name: string; weight: number; order: number }
export type TodoScope = 'day' | 'week' | 'month';
/** A todo planned for a day (2026-12-07), a week (2026-W50) or a month (2026-12). */
export interface Todo extends Synced { id: string; title: string; scope: TodoScope; period: string; done: 0 | 1; doneAt?: string; createdAt: string; note?: string }
/** An upcoming (or past) exam. `gradeId` links the grade entered afterwards. */
export interface Exam extends Synced { id: string; title: string; date: string; time?: string; subjectId?: string; note?: string; gradeId?: string; createdAt: string }
export interface Subject extends Synced { id: string; name: string; category: SubjectCategory; semester?: number; weight: number }
export interface Grade extends Synced { id: string; subjectId: string; date: string; value: number; weight: number; title: string; note?: string; semester?: number }
export type LearnStatus = 'offen' | 'in Arbeit' | 'gelernt';
export interface LearnItem extends Synced { id: string; title: string; subjectId?: string; status: LearnStatus; date?: string }
export interface Review extends Synced { id: string; period: 'week' | 'month'; key: string; wins: string; learnings: string; focus: string; updatedAtIso?: string }
/** Something bought in the XP shop (a freeze, a theme, an avatar). Its cost is subtracted from the XP balance. */
export interface Purchase extends Synced { id: string; item: string; cost: number; at: string; habitId?: string }
export interface Setting { key: string; value: unknown }
export interface Tombstone { tbl: SyncedTable; id: string; updatedAt: number }
/** A local change waiting to be uploaded. `seq` detects a newer change made while uploading. */
export interface OutboxEntry { tbl: SyncedTable; id: string; seq: number }

export class LifeDB extends Dexie {
  habits!: EntityTable<Habit, 'id'>;
  habitChecks!: Dexie.Table<HabitCheck, [string, string]>;
  projects!: EntityTable<Project, 'id'>;
  logEntries!: EntityTable<LogEntry, 'id'>;
  subjects!: EntityTable<Subject, 'id'>;
  grades!: EntityTable<Grade, 'id'>;
  learnItems!: EntityTable<LearnItem, 'id'>;
  reviews!: EntityTable<Review, 'id'>;
  categories!: EntityTable<Category, 'id'>;
  todos!: EntityTable<Todo, 'id'>;
  exams!: EntityTable<Exam, 'id'>;
  purchases!: EntityTable<Purchase, 'id'>;
  settings!: EntityTable<Setting, 'key'>;
  tombstones!: Dexie.Table<Tombstone, [string, string]>;
  outbox!: Dexie.Table<OutboxEntry, [string, string]>;

  constructor(name = 'lifeos-v2') {
    super(name);
    this.version(1).stores({
      habits: 'id, archived, order, updatedAt',
      habitChecks: '[habitId+date], habitId, date, updatedAt',
      projects: 'id, type, status, updatedAt',
      logEntries: 'id, date, projectId, *tags, updatedAt',
      subjects: 'id, name, category, updatedAt',
      grades: 'id, subjectId, date, updatedAt',
      learnItems: 'id, subjectId, status, updatedAt',
      reviews: 'id, &[period+key], updatedAt',
      settings: 'key',
      tombstones: '[tbl+id], updatedAt',
    });
    this.version(2).stores({ categories: 'id, name, order, updatedAt' });
    this.version(3).stores({ todos: 'id, [scope+period], period, done, updatedAt' });
    this.version(4).stores({ exams: 'id, date, subjectId, updatedAt' });
    this.version(5).stores({ outbox: '[tbl+id]' });
    this.version(6).stores({ purchases: 'id, item, updatedAt' });
    installSyncHooks(this);
    this.use(outboxMiddleware);
  }
}

/** Tables that are synchronised (settings + tombstones stay device-local). */
export const SYNCED_TABLES = ['habits', 'habitChecks', 'projects', 'logEntries', 'subjects', 'grades', 'learnItems', 'reviews', 'categories', 'todos', 'exams', 'purchases'] as const;
export type SyncedTable = (typeof SYNCED_TABLES)[number];
/** Tables included in a backup. */
export const TABLES = [...SYNCED_TABLES, 'settings'] as const;

/** Stable sync id of a row. habitChecks use their compound key, reviews are unique per period. */
export function rowId(tbl: SyncedTable, row: Record<string, unknown>): string {
  if (tbl === 'habitChecks') return `${row.habitId}|${row.date}`;
  return String(row.id);
}
export function keyFromId(tbl: SyncedTable, id: string): string | [string, string] {
  if (tbl === 'habitChecks') {
    const i = id.lastIndexOf('|');
    return [id.slice(0, i), id.slice(i + 1)];
  }
  return id;
}

function idFromKey(tbl: string, key: unknown): string {
  return tbl === 'habitChecks' && Array.isArray(key) ? key.join('|') : String(key);
}

/** Mark a transaction as applying remote changes, so hooks don't re-stamp and nothing is queued for upload. */
export const REMOTE = Symbol('remote');
type Flagged = Record<symbol, boolean>;
const isRemote = (tx: Transaction) => !!(tx as unknown as Flagged)[REMOTE];
export function markRemote(tx: Transaction | null | undefined) {
  if (!tx) return;
  (tx as unknown as Flagged)[REMOTE] = true;
  const idb = (tx as unknown as { idbtrans?: object }).idbtrans;
  if (idb) (idb as Flagged)[REMOTE] = true; // seen by the middleware below
}

const SYNCED = new Set<string>(SYNCED_TABLES);

/**
 * Low-level middleware: every local write to a synced table also records an outbox entry
 * (and a tombstone for deletes) in the SAME IndexedDB transaction, so nothing is lost if the
 * app is closed mid-way, and downloaded rows are never queued for re-upload.
 * Sits below the hooks (level 2), so ids are already assigned.
 */
const outboxMiddleware: Middleware<DBCore> = {
  stack: 'dbcore',
  name: 'LifeOSOutbox',
  level: 1.5,
  create(down) {
    return {
      ...down,
      transaction(stores, mode, options) {
        if (mode === 'readwrite' && stores.some((s) => SYNCED.has(s))) stores = [...new Set([...stores, 'outbox', 'tombstones'])];
        return down.transaction(stores, mode, options);
      },
      table(name) {
        const table = down.table(name);
        if (!SYNCED.has(name)) return table;
        return {
          ...table,
          async mutate(req: DBCoreMutateRequest) {
            if ((req.trans as unknown as Flagged)[REMOTE]) return table.mutate(req);
            let ids: string[] = [];
            let deleted = false;
            if (req.type === 'add' || req.type === 'put') {
              ids = req.values?.length ? req.values.map((v) => rowId(name as SyncedTable, v)) : (req.keys ?? []).map((k) => idFromKey(name, k));
            } else if (req.type === 'delete') {
              ids = req.keys.map((k) => idFromKey(name, k));
              deleted = true;
            } else if (req.type === 'deleteRange') {
              const res = await table.query({ trans: req.trans, values: false, query: { index: table.schema.primaryKey, range: req.range } });
              ids = res.result.map((k) => idFromKey(name, k));
              deleted = true;
            }
            const result = await table.mutate(req);
            if (ids.length) await queue(down, req.trans, name, ids, deleted);
            return result;
          },
        };
      },
    };
  },
};

async function queue(down: DBCore, trans: DBCoreTransaction, tbl: string, ids: string[], deleted: boolean) {
  // looked up per write: while upgrading from an older version the outbox table does not exist yet
  if (!down.schema.tables.some((t) => t.name === 'outbox')) return;
  const outbox = down.table('outbox');
  const tombs = down.table('tombstones');
  const ts = stamp();
  await outbox.mutate({ type: 'put', trans, values: ids.map((id) => ({ tbl, id, seq: ts })) });
  if (deleted) await tombs.mutate({ type: 'put', trans, values: ids.map((id) => ({ tbl, id, updatedAt: ts })) });
  else await tombs.mutate({ type: 'delete', trans, keys: ids.map((id) => [tbl, id]) }); // re-created: forget the old delete
}

/** Called after any local change to a synced table (used to trigger a debounced sync). */
let changeListener: (() => void) | null = null;
export function onLocalChange(fn: (() => void) | null) {
  changeListener = fn;
}

function installSyncHooks(db: LifeDB) {
  for (const tbl of SYNCED_TABLES) {
    const table = db.table(tbl);
    table.hook('creating', function (_pk, obj, tx) {
      if (tbl === 'reviews' && !obj.id) obj.id = `${obj.period}:${obj.key}`;
      else if (tbl !== 'habitChecks' && !obj.id) obj.id = uuid();
      if (isRemote(tx)) return;
      obj.updatedAt = stamp();
      tx.on('complete', () => changeListener?.());
    });
    table.hook('updating', function (_mods, _pk, _obj, tx) {
      if (isRemote(tx)) return;
      tx.on('complete', () => changeListener?.());
      return { updatedAt: stamp() };
    });
    table.hook('deleting', function (_pk, _obj, tx) {
      if (isRemote(tx)) return;
      tx.on('complete', () => changeListener?.()); // tombstone + outbox are written by the middleware
    });
  }
}

export const db = new LifeDB();

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const s = await db.settings.get(key);
  return (s?.value as T) ?? fallback;
}
export function setSetting(key: string, value: unknown) {
  return db.settings.put({ key, value });
}

/** Deterministic id, so the same Bereich created on two devices merges instead of duplicating. */
export const categoryId = (name: string) => `cat:${name.trim().toLowerCase()}`;

/**
 * Id for a new Bereich. Normally categoryId(name), but a renamed Bereich keeps its old id, so that id
 * may belong to a Bereich with another name now (or one about to be renamed: `reserved`).
 * Then a unique id is used instead, so the other Bereich is not overwritten.
 */
export async function newCategoryId(name: string, reserved: ReadonlySet<string> = new Set()) {
  const id = categoryId(name);
  const existing = await db.categories.get(id);
  const taken = reserved.has(id) || (existing && existing.name.trim().toLowerCase() !== name.trim().toLowerCase());
  return taken ? `${id}#${uuid()}` : id;
}
