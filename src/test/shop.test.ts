import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { addDays, parseISO } from 'date-fns';
import { db, type Habit, type Purchase } from '../db/schema';
import { BOOSTER, SHIELD, boostDaysOf, boosterUntil, buy, canBuyFreeze, shieldOn } from '../lib/shop';
import { computeBadges, xpFrom, XP_CHECK, XP_TODO, type BadgeState } from '../lib/achievements';
import { iso, streaks, today } from '../lib/dates';
import { alreadyHave } from '../lib/sync';

const habit = (id: string, extra: Partial<Habit> = {}): Habit => ({ id, name: id, emoji: '💪', color: '#fff', createdAt: '2026-11-01T00:00:00Z', archived: 0, order: 0, ...extra });
const days = (from: string, n: number) => Array.from({ length: n }, (_, i) => iso(addDays(parseISO(from), i)));
const purchase = (item: string, at: string): Purchase => ({ id: item + at, item, cost: 0, at });

beforeEach(async () => {
  await Promise.all([db.habits.clear(), db.habitChecks.clear(), db.purchases.clear()]);
});

describe('XP', () => {
  it('adds up checks, todos, grades and unlocked badges', () => {
    const input = { habits: [habit('a')], checks: new Map([['a', new Set(days('2026-12-01', 3))]]), todosDone: 4, today: '2026-12-03', grades: [6, 4] };
    const badges = [{ id: 'x', xp: 50, unlocked: true }, { id: 'y', xp: 999, unlocked: false }] as BadgeState[];
    expect(xpFrom(input, badges)).toEqual({ checks: 3 * XP_CHECK, todos: 4 * XP_TODO, grades: 120, badges: 50, boost: 0, total: 30 + 20 + 120 + 50 });
  });

  it('doubles habit and todo XP only on boosted days', () => {
    const input = {
      habits: [habit('a')], checks: new Map([['a', new Set(['2026-12-01', '2026-12-05'])]]), todosDone: 2, today: '2026-12-05',
      todoDays: ['2026-12-01', '2026-12-04'], grades: [6], boostDays: new Set(['2026-12-01']),
    };
    const xp = xpFrom(input, []);
    expect(xp.boost).toBe(XP_CHECK + XP_TODO); // grades are never boosted
    expect(xp.total).toBe(2 * XP_CHECK + 2 * XP_TODO + 100 + XP_CHECK + XP_TODO);
  });
});

describe('booster and shield', () => {
  it('runs a booster for 3 days from the day it was bought, merging overlaps', () => {
    const d = boostDaysOf([purchase(BOOSTER.id, '2026-12-01T10:00:00'), purchase(BOOSTER.id, '2026-12-02T10:00:00'), purchase('theme-ozean', '2026-12-20T10:00:00')]);
    expect([...d].sort()).toEqual(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04']);
  });

  it('finds the shield active on a day', () => {
    const h = { pauses: [{ from: '2026-12-01', to: '2026-12-07', reason: 'schild' as const }, { from: '2026-12-10', to: '2026-12-12', reason: 'krank' as const }] };
    expect(shieldOn(h, '2026-12-07')).toBeTruthy();
    expect(shieldOn(h, '2026-12-08')).toBeUndefined();
    expect(shieldOn(h, '2026-12-11')).toBeUndefined(); // sick is not a shield
  });
});

describe('buying', () => {
  it('refuses without enough XP', async () => {
    await expect(buy({ id: 'theme-ozean', cost: 300 }, 299)).rejects.toThrow('Zu wenig XP');
    expect(await db.purchases.count()).toBe(0);
  });

  it('buys a colour only once', async () => {
    await buy({ id: 'theme-ozean', cost: 300 }, 1000);
    await buy({ id: 'theme-ozean', cost: 300 }, 1000);
    expect(await db.purchases.count()).toBe(1);
  });

  it('adds a bought freeze to the habit', async () => {
    await db.habits.add(habit('h'));
    await buy({ id: 'freeze', cost: 400 }, 1000, (await db.habits.get('h'))!);
    expect((await db.habits.get('h'))!.boughtFreezes).toEqual([today()]);
    expect(await db.purchases.where('item').equals('freeze').count()).toBe(1);
  });

  it('saves a day missed after the freeze was bought, not one before', () => {
    const done = new Set(['2026-12-01', '2026-12-03']); // missed 2.12.
    const now = parseISO('2026-12-03');
    expect(streaks(done, now, { boughtFreezes: ['2026-12-01'] })).toMatchObject({ current: 2, freezes: 0 });
    expect(streaks(done, now, { boughtFreezes: ['2026-12-03'] })).toMatchObject({ current: 1, freezes: 1 }); // too late for 2.12., kept
  });

  it('stops selling freezes for a habit that holds the maximum', async () => {
    const h = habit('h', { boughtFreezes: [today(), today()] });
    await db.habits.add(h);
    expect(await canBuyFreeze(h)).toBe(false);
    expect(await canBuyFreeze({ ...h, boughtFreezes: [] })).toBe(true);
  });

  it('puts a 7-day shield on a habit, but not two at once', async () => {
    await db.habits.add(habit('h'));
    await buy({ id: SHIELD.id, cost: SHIELD.cost }, 5000, (await db.habits.get('h'))!);
    const p = (await db.habits.get('h'))!.pauses!;
    expect(p).toEqual([{ from: today(), to: iso(addDays(parseISO(today()), SHIELD.days - 1)), reason: 'schild' }]);
    await expect(buy({ id: SHIELD.id, cost: SHIELD.cost }, 5000, (await db.habits.get('h'))!)).rejects.toThrow('schon ein Schild');
    expect(await db.purchases.where('item').equals(SHIELD.id).count()).toBe(1);
  });

  it('runs one booster at a time and reports its last day', async () => {
    expect(await boosterUntil()).toBeNull();
    await buy({ id: BOOSTER.id, cost: BOOSTER.cost }, 1000);
    await expect(buy({ id: BOOSTER.id, cost: BOOSTER.cost }, 1000)).rejects.toThrow('schon ein Booster');
    expect(await boosterUntil()).toBe(iso(addDays(parseISO(today()), BOOSTER.days - 1)));
  });

  it('needs a habit for a freeze', async () => {
    await expect(buy({ id: 'freeze', cost: 400 }, 1000)).rejects.toThrow('Habit nicht gefunden');
    expect(await db.purchases.count()).toBe(0);
  });
});

describe('badges', () => {
  it('does not count a paused habit against a perfect day', () => {
    const checks = new Map([['a', new Set(['2026-12-02'])], ['b', new Set(['2026-12-02'])], ['c', new Set<string>()]]);
    const sick = habit('c', { pauses: [{ from: '2026-12-02', to: '2026-12-02', reason: 'krank' }] });
    const run = (c: Habit) => computeBadges({ habits: [habit('a'), habit('b'), c], checks, todosDone: 0, today: '2026-12-03' }).find((b) => b.id === 'perfectDay')!.value;
    expect(run(sick)).toBe(1);
    expect(run(habit('c'))).toBe(0);
  });

  it('counts a comeback only after a lost streak', () => {
    const lost = new Set([...days('2026-11-01', 5), ...days('2026-11-10', 14)]); // break on 6.11.
    const steady = new Set(days('2026-11-10', 14));
    const comeback = (s: Set<string>) => computeBadges({ habits: [habit('a')], checks: new Map([['a', s]]), todosDone: 0, today: '2026-11-23' }).find((b) => b.id === 'comeback')!.value;
    expect(comeback(lost)).toBe(14);
    expect(comeback(steady)).toBe(0);
  });
});

describe('realtime events', () => {
  it('skips changes this device already has', async () => {
    await db.habits.add(habit('h'));
    const ts = (await db.habits.get('h'))!.updatedAt!;
    expect(await alreadyHave({ tbl: 'habits', id: 'h', deleted: false, updated_at: ts })).toBe(true);
    expect(await alreadyHave({ tbl: 'habits', id: 'h', deleted: false, updated_at: ts + 1 })).toBe(false);
    expect(await alreadyHave({ tbl: 'habits', id: 'new', deleted: false, updated_at: 1 })).toBe(false);
    expect(await alreadyHave({ tbl: 'habits', id: 'h', deleted: true, updated_at: ts + 1 })).toBe(false);
    expect(await alreadyHave({ tbl: 'habits', id: 'gone', deleted: true, updated_at: 1 })).toBe(true);
  });
});
