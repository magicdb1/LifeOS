import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, newCategoryId, SYNCED_TABLES } from '../db/schema';
import { fetchAllSince } from '../lib/sync';
import { importBackup } from '../lib/backup';
import { toggleCheck } from '../lib/habits';
import { parseDate } from '../lib/import/types';
import { mapRows } from '../lib/import/table';

beforeEach(async () => {
  await Promise.all(SYNCED_TABLES.map((t) => db.table(t).clear()));
  await db.tombstones.clear();
  await db.outbox.clear();
});

type Row = { tbl: 'habits'; id: string; data: null; deleted: false; updated_at: number; server_ts: string };
const row = (id: string, ts: string): Row => ({ tbl: 'habits', id, data: null, deleted: false, updated_at: 1, server_ts: ts });

describe('pull paging', () => {
  it('does not skip a row when another row is edited between pages', async () => {
    // 2500 rows, one per second; while paging, row 5 is edited (moves to the end)
    let server = Array.from({ length: 2500 }, (_, i) => row(`r${i}`, new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString()));
    let calls = 0;
    const seen = await fetchAllSince('1970-01-01T00:00:00.000Z', async (cursor, skip, size) => {
      if (++calls === 2) server = [...server.filter((r) => r.id !== 'r5'), row('r5', '2027-01-01T00:00:00.000Z')];
      return server.filter((r) => r.server_ts >= cursor).slice(skip, skip + size);
    });
    expect(new Set(seen.map((r) => r.id)).size).toBe(2500);
  });

  it('pages through many rows sharing one server time', async () => {
    const ts = '2026-01-01T00:00:00.000Z';
    const server = Array.from({ length: 2300 }, (_, i) => row(`r${String(i).padStart(4, '0')}`, ts));
    const seen = await fetchAllSince(ts, async (cursor, skip, size) => server.filter((r) => r.server_ts >= cursor).slice(skip, skip + size));
    expect(new Set(seen.map((r) => r.id)).size).toBe(2300);
  });
});

describe('backup restore', () => {
  it('keeps the current data when the backup cannot be written', async () => {
    await db.habits.add({ id: 'h1', name: 'Lesen', emoji: '📚', color: '#fff', createdAt: '2026-01-01', archived: 0, order: 0 } as never);
    const bad = { app: 'lifeos', version: 2, data: { habitChecks: [{ date: '2026-01-01' }] } }; // no habitId: invalid key
    await expect(importBackup(new File([JSON.stringify(bad)], 'b.json'))).rejects.toBeTruthy();
    expect(await db.habits.get('h1')).toBeTruthy();
    expect(await db.tombstones.count()).toBe(0);
  });
});

describe('Bereich ids', () => {
  it('does not reuse the id of a renamed Bereich', async () => {
    await db.categories.add({ id: 'cat:ipa', name: 'Projektarbeit', weight: 40, order: 0 } as never); // renamed from IPA
    const id = await newCategoryId('IPA');
    expect(id).not.toBe('cat:ipa');
    expect(id.startsWith('cat:ipa#')).toBe(true);
  });

  it('keeps the plain id when it is free or belongs to the same name', async () => {
    expect(await newCategoryId('Sport')).toBe('cat:sport');
    await db.categories.add({ id: 'cat:sport', name: 'Sport', weight: 0, order: 0 } as never);
    expect(await newCategoryId('sport ')).toBe('cat:sport');
    expect(await newCategoryId('Sport', new Set(['cat:sport']))).not.toBe('cat:sport');
  });
});

describe('habit check', () => {
  it('applies a double tap as two toggles', async () => {
    await Promise.all([toggleCheck('h1', '2026-01-01'), toggleCheck('h1', '2026-01-01')]);
    expect(await db.habitChecks.get(['h1', '2026-01-01'])).toBeUndefined();
  });
});

describe('import', () => {
  it('reads Excel dates as the local day', () => {
    expect(parseDate(new Date(2026, 2, 12))).toBe('2026-03-12');
  });

  it('reads percent weights as a fraction', () => {
    const { rows } = mapRows({ headers: ['Fach', 'Datum', 'Note', 'Gewicht'], rows: [['Mathe', '12.03.2026', '5', '50%'], ['Mathe', '13.03.2026', '5', '2']] }, ['subject', 'date', 'value', 'weight']);
    expect(rows.map((r) => r.weight)).toEqual([0.5, 2]);
  });
});
