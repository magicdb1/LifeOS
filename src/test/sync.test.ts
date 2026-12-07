import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, SYNCED_TABLES } from '../db/schema';
import { ackOutbox, applyRemote, clearLocalData, collectOutbox } from '../lib/sync';
import { remapV1 } from '../lib/migrate';

const tick = () => new Promise((r) => setTimeout(r, 5));

beforeEach(async () => {
  await Promise.all(SYNCED_TABLES.map((t) => db.table(t).clear()));
  await db.tombstones.clear();
  await db.outbox.clear();
});

describe('local change tracking', () => {
  it('assigns ids and timestamps on create, bumps on update', async () => {
    const id = (await db.habits.add({ name: 'Lesen', emoji: '📚', color: '#fff', createdAt: '2026-01-01', archived: 0, order: 0 } as never)) as string;
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    const t1 = (await db.habits.get(id))!.updatedAt!;
    expect(t1).toBeGreaterThan(0);
    await tick();
    await db.habits.update(id, { name: 'Lesen 2' });
    expect((await db.habits.get(id))!.updatedAt!).toBeGreaterThan(t1);
  });

  it('gives reviews a deterministic id', async () => {
    const id = await db.reviews.add({ period: 'week', key: '2026-W50', wins: 'x', learnings: '', focus: '' } as never);
    expect(id).toBe('week:2026-W50');
  });

  it('writes the tombstone in the same transaction as the delete', async () => {
    await db.habitChecks.put({ habitId: 'h1', date: '2026-12-07' });
    await db.habitChecks.delete(['h1', '2026-12-07']); // no waiting needed
    const tomb = await db.tombstones.get(['habitChecks', 'h1|2026-12-07']);
    expect(tomb?.updatedAt).toBeGreaterThan(0);
    expect(await db.outbox.get(['habitChecks', 'h1|2026-12-07'])).toBeTruthy();
  });

  it('rolls back the tombstone together with a failed transaction', async () => {
    await db.subjects.add({ id: 's1', name: 'A', category: 'x', weight: 1 } as never);
    await db.outbox.clear();
    await db.transaction('rw', db.subjects, async () => {
      await db.subjects.delete('s1');
      throw new Error('abort');
    }).catch(() => {});
    expect(await db.subjects.get('s1')).toBeTruthy();
    expect(await db.tombstones.count()).toBe(0);
    expect(await db.outbox.count()).toBe(0);
  });

  it('re-creating a deleted row drops its tombstone', async () => {
    await db.todos.add({ id: 't1', title: 'x', scope: 'day', period: '2026-12-07', done: 0, createdAt: 'x' } as never);
    await db.todos.delete('t1');
    await db.todos.put({ id: 't1', title: 'x', scope: 'day', period: '2026-12-07', done: 0, createdAt: 'x' } as never);
    expect(await db.tombstones.count()).toBe(0);
    const { records } = await collectOutbox();
    expect(records).toMatchObject([{ tbl: 'todos', id: 't1', deleted: false }]);
  });
});

describe('outbox upload queue', () => {
  it('queues local writes and deletes, but not downloaded rows', async () => {
    await applyRemote([{ tbl: 'projects', id: 'r1', data: { id: 'r1', name: 'Remote' }, deleted: false, updated_at: Date.now() + 5 * 60_000 }]);
    expect(await db.outbox.count()).toBe(0);
    await db.projects.add({ id: 'l1', name: 'Local' } as never);
    await db.projects.add({ id: 'l2', name: 'Gone' } as never);
    await db.projects.delete('l2');
    const { records } = await collectOutbox();
    expect(records.map((r) => [r.id, r.deleted]).sort()).toEqual([['l1', false], ['l2', true]]);
  });

  it('a device whose clock is ahead cannot hide later local edits', async () => {
    const future = Date.now() + 10 * 60_000; // other device's clock is 10 min ahead
    await applyRemote([{ tbl: 'projects', id: 'p1', data: { id: 'p1', name: 'Remote' }, deleted: false, updated_at: future }]);
    await db.projects.update('p1', { name: 'Edited here' });
    const row = await db.projects.get('p1');
    expect(row!.updatedAt!).toBeGreaterThan(future); // local edit wins last-write-wins
    expect((await collectOutbox()).records).toMatchObject([{ id: 'p1', data: { name: 'Edited here' } }]);
  });

  it('keeps entries that changed again during the upload', async () => {
    await db.projects.add({ id: 'p1', name: 'A' } as never);
    const { entries } = await collectOutbox();
    await tick();
    await db.projects.update('p1', { name: 'B' }); // edited while uploading
    await ackOutbox(entries);
    expect(await db.outbox.count()).toBe(1);
    await ackOutbox((await collectOutbox()).entries);
    expect(await db.outbox.count()).toBe(0);
  });

  it('clearLocalData removes everything without queueing deletes', async () => {
    await db.projects.add({ id: 'p1', name: 'A' } as never);
    await clearLocalData();
    expect(await db.projects.count()).toBe(0);
    expect(await db.outbox.count()).toBe(0);
    expect(await db.tombstones.count()).toBe(0);
  });
});

describe('applyRemote (last write wins)', () => {
  it('inserts remote rows without re-stamping or tombstones', async () => {
    await applyRemote([{ tbl: 'projects', id: 'p1', data: { id: 'p1', name: 'Remote', type: 'projekt', status: 'aktiv', color: '#fff', createdAt: 'x' }, deleted: false, updated_at: 1000 }]);
    expect((await db.projects.get('p1'))?.updatedAt).toBe(1000);
  });

  it('keeps newer local rows and accepts newer remote rows', async () => {
    await applyRemote([{ tbl: 'projects', id: 'p1', data: { id: 'p1', name: 'A' }, deleted: false, updated_at: 1000 }]);
    await db.projects.update('p1', { name: 'Local' }); // stamped now, much newer
    await applyRemote([{ tbl: 'projects', id: 'p1', data: { id: 'p1', name: 'Old remote' }, deleted: false, updated_at: 2000 }]);
    expect((await db.projects.get('p1'))?.name).toBe('Local');
    const localTs = (await db.projects.get('p1'))!.updatedAt!;
    await applyRemote([{ tbl: 'projects', id: 'p1', data: { id: 'p1', name: 'Newer remote' }, deleted: false, updated_at: localTs + 1 }]);
    expect((await db.projects.get('p1'))?.name).toBe('Newer remote');
  });

  it('applies remote deletes without creating tombstones', async () => {
    await applyRemote([{ tbl: 'habitChecks', id: 'h1|2026-12-07', data: { habitId: 'h1', date: '2026-12-07' }, deleted: false, updated_at: 1000 }]);
    expect(await db.habitChecks.count()).toBe(1);
    await applyRemote([{ tbl: 'habitChecks', id: 'h1|2026-12-07', data: null, deleted: true, updated_at: 2000 }]);
    await tick();
    expect(await db.habitChecks.count()).toBe(0);
    expect(await db.tombstones.count()).toBe(0);
  });

  it('does not resurrect rows deleted locally after the remote change', async () => {
    await applyRemote([{ tbl: 'subjects', id: 's1', data: { id: 's1', name: 'Mathe' }, deleted: false, updated_at: 1000 }]);
    await db.subjects.delete('s1');
    await applyRemote([{ tbl: 'subjects', id: 's1', data: { id: 's1', name: 'Mathe' }, deleted: false, updated_at: 1500 }]);
    expect(await db.subjects.get('s1')).toBeUndefined();
  });
});

describe('remapV1', () => {
  it('converts numeric ids and keeps references intact', () => {
    let n = 0;
    const out = remapV1(
      {
        habits: [{ id: 1, name: 'Lesen' }],
        habitChecks: [{ habitId: 1, date: '2026-12-01' }, { habitId: 99, date: '2026-12-01' }],
        projects: [{ id: 1, name: 'P' }],
        logEntries: [{ id: 1, projectId: 1, text: 'x' }, { id: 2, text: 'y' }],
        subjects: [{ id: 1, name: 'Mathe' }],
        grades: [{ id: 1, subjectId: 1, value: 5 }],
        learnItems: [{ id: 1, subjectId: 1, title: 'a' }],
        reviews: [{ id: 3, period: 'week', key: '2026-W50', updatedAt: '2026-12-07T10:00:00Z' }],
      },
      () => `id${++n}`,
    );
    const hid = out.habits![0].id;
    expect(out.habitChecks).toEqual([{ habitId: hid, date: '2026-12-01' }]);
    expect(out.logEntries![0].projectId).toBe(out.projects![0].id);
    expect(out.logEntries![1].projectId).toBeUndefined();
    expect(out.grades![0].subjectId).toBe(out.subjects![0].id);
    expect(out.learnItems![0].subjectId).toBe(out.subjects![0].id);
    expect(out.reviews![0].id).toBe('week:2026-W50');
    expect(out.reviews![0].updatedAt).toBeUndefined();
  });
});

describe('upgrade from version 4', () => {
  it('opens an existing v4 database and queues changes afterwards', async () => {
    const Dexie = (await import('dexie')).default;
    const { LifeDB } = await import('../db/schema');
    const old = new Dexie('upgrade-test');
    old.version(4).stores({
      habits: 'id, archived, order, updatedAt', habitChecks: '[habitId+date], habitId, date, updatedAt', projects: 'id, type, status, updatedAt',
      logEntries: 'id, date, projectId, *tags, updatedAt', subjects: 'id, name, category, updatedAt', grades: 'id, subjectId, date, updatedAt',
      learnItems: 'id, subjectId, status, updatedAt', reviews: 'id, &[period+key], updatedAt', settings: 'key', tombstones: '[tbl+id], updatedAt',
      categories: 'id, name, order, updatedAt', todos: 'id, [scope+period], period, done, updatedAt', exams: 'id, date, subjectId, updatedAt',
    });
    await old.table('projects').add({ id: 'p1', name: 'Alt', updatedAt: 1 });
    old.close();
    const upgraded = new LifeDB('upgrade-test');
    expect(await upgraded.projects.get('p1')).toMatchObject({ name: 'Alt' });
    await upgraded.projects.update('p1', { name: 'Neu' });
    expect(await upgraded.outbox.count()).toBe(1);
    upgraded.close();
  });
});
