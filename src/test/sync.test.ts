import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, SYNCED_TABLES } from '../db/schema';
import { applyRemote } from '../lib/sync';
import { remapV1 } from '../lib/migrate';

const tick = () => new Promise((r) => setTimeout(r, 5));

beforeEach(async () => {
  await Promise.all(SYNCED_TABLES.map((t) => db.table(t).clear()));
  await tick(); // clear() fires deleting hooks → tombstones are written on complete
  await db.tombstones.clear();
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

  it('writes a tombstone when deleting', async () => {
    await db.habitChecks.put({ habitId: 'h1', date: '2026-12-07' });
    await db.habitChecks.delete(['h1', '2026-12-07']);
    await tick();
    const tomb = await db.tombstones.get(['habitChecks', 'h1|2026-12-07']);
    expect(tomb?.updatedAt).toBeGreaterThan(0);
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
    await applyRemote([{ tbl: 'projects', id: 'p1', data: { id: 'p1', name: 'Newer remote' }, deleted: false, updated_at: Date.now() + 10_000 }]);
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
    await tick();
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
