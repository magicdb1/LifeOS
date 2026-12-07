import Dexie, { type EntityTable } from 'dexie';

export interface Habit { id: number; name: string; emoji: string; color: string; createdAt: string; archived: 0 | 1; order: number }
export interface HabitCheck { habitId: number; date: string }
export type ProjectType = 'projekt' | 'idee';
export type ProjectStatus = 'aktiv' | 'pausiert' | 'fertig';
export interface Project { id: number; name: string; type: ProjectType; status: ProjectStatus; color: string; createdAt: string; description?: string }
export interface LogEntry { id: number; date: string; projectId?: number; text: string; tags: string[]; mood?: number; createdAt: string }
export type SubjectCategory = 'Berufsschule' | 'BM' | 'üK' | 'Betrieb';
export interface Subject { id: number; name: string; category: SubjectCategory; semester?: number; weight: number }
export interface Grade { id: number; subjectId: number; date: string; value: number; weight: number; title: string; note?: string; semester?: number }
export type LearnStatus = 'offen' | 'in Arbeit' | 'gelernt';
export interface LearnItem { id: number; title: string; subjectId?: number; status: LearnStatus; date?: string }
export interface Review { id: number; period: 'week' | 'month'; key: string; wins: string; learnings: string; focus: string; updatedAt: string }
export interface Setting { key: string; value: unknown }

export class LifeDB extends Dexie {
  habits!: EntityTable<Habit, 'id'>;
  habitChecks!: Dexie.Table<HabitCheck, [number, string]>;
  projects!: EntityTable<Project, 'id'>;
  logEntries!: EntityTable<LogEntry, 'id'>;
  subjects!: EntityTable<Subject, 'id'>;
  grades!: EntityTable<Grade, 'id'>;
  learnItems!: EntityTable<LearnItem, 'id'>;
  reviews!: EntityTable<Review, 'id'>;
  settings!: EntityTable<Setting, 'key'>;

  constructor() {
    super('lifeos');
    this.version(1).stores({
      habits: '++id, archived, order',
      habitChecks: '[habitId+date], habitId, date',
      projects: '++id, type, status',
      logEntries: '++id, date, projectId, *tags',
      subjects: '++id, name, category',
      grades: '++id, subjectId, date',
      learnItems: '++id, subjectId, status',
      reviews: '++id, &[period+key]',
      settings: 'key',
    });
  }
}

export const db = new LifeDB();

export const TABLES = ['habits', 'habitChecks', 'projects', 'logEntries', 'subjects', 'grades', 'learnItems', 'reviews', 'settings'] as const;

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const s = await db.settings.get(key);
  return (s?.value as T) ?? fallback;
}
export function setSetting(key: string, value: unknown) {
  return db.settings.put({ key, value });
}
