import Dexie, { type EntityTable, type Transaction } from 'dexie';
import { uuid } from '../lib/uuid';

/** Every synced row carries `updatedAt` (ms since epoch), stamped automatically by hooks below. */
interface Synced { updatedAt?: number }

export interface Habit extends Synced { id: string; name: string; emoji: string; color: string; createdAt: string; archived: 0 | 1; order: number }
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
export interface Setting { key: string; value: unknown }
export interface Tombstone { tbl: SyncedTable; id: string; updatedAt: number }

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
  settings!: EntityTable<Setting, 'key'>;
  tombstones!: Dexie.Table<Tombstone, [string, string]>;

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
    installSyncHooks(this);
  }
}

/** Tables that are synchronised (settings + tombstones stay device-local). */
export const SYNCED_TABLES = ['habits', 'habitChecks', 'projects', 'logEntries', 'subjects', 'grades', 'learnItems', 'reviews', 'categories', 'todos', 'exams'] as const;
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

/** Mark a transaction as applying remote changes, so hooks don't re-stamp or write tombstones. */
export const REMOTE = Symbol('remote');
const isRemote = (tx: Transaction) => !!(tx as unknown as Record<symbol, boolean>)[REMOTE];
export function markRemote(tx: Transaction | null | undefined) {
  if (tx) (tx as unknown as Record<symbol, boolean>)[REMOTE] = true;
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
      obj.updatedAt = Date.now();
      tx.on('complete', () => changeListener?.());
    });
    table.hook('updating', function (_mods, _pk, _obj, tx) {
      if (isRemote(tx)) return;
      tx.on('complete', () => changeListener?.());
      return { updatedAt: Date.now() };
    });
    table.hook('deleting', function (_pk, obj, tx) {
      if (isRemote(tx)) return;
      const id = rowId(tbl, obj);
      const updatedAt = Date.now(); // stamp now: a row re-created later must win over this tombstone
      tx.on('complete', () => {
        db.tombstones.put({ tbl, id, updatedAt }).then(() => changeListener?.());
      });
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
