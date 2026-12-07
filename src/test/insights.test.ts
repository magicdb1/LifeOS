import { describe, expect, it } from 'vitest';
import { addDays } from 'date-fns';
import { iso } from '../lib/dates';
import { computeInsights, computeRecap, computeRecords, xpUntil, type InsightData } from '../lib/insights';
import { xpFrom } from '../lib/achievements';
import { boostDaysOf } from '../lib/shop';
import { streakAtRisk } from '../../supabase/functions/reminders/logic';
import type { Habit, Purchase } from '../db/schema';

const days = (from: Date, n: number) => Array.from({ length: n }, (_, i) => iso(addDays(from, i)));
const habit = (id: string, extra: Partial<Habit> = {}): Habit => ({ id, name: id, emoji: '💪', color: '#fff', createdAt: '2026-10-01T00:00:00Z', archived: 0, order: 0, ...extra });

function data(extra: Partial<InsightData> = {}): InsightData {
  return {
    habits: [habit('gym'), habit('read', { emoji: '📚' })],
    // gym: every day of November and Dec 1–8; read: only Nov 1–10
    checks: new Map([
      ['gym', new Set([...days(new Date(2026, 10, 1), 30), ...days(new Date(2026, 11, 1), 8)])],
      ['read', new Set(days(new Date(2026, 10, 1), 10))],
    ]),
    todoDays: ['2026-11-03', '2026-11-03', '2026-11-03', '2026-11-20', '2026-12-02'],
    grades: [{ date: '2026-11-15', value: 5.5 }],
    badgeDays: { first: '2026-11-01', streak7: '2026-11-07' },
    badgeXp: { first: 25, streak7: 50 },
    boostDays: new Set(),
    today: '2026-12-08',
    ...extra,
  };
}

describe('insights, records & recap', () => {
  it('finds records and trends', () => {
    const ins = computeInsights(data());
    expect(ins.map((i) => i.icon)).toContain('🏆'); // gym is at its best streak (38)
    expect(ins.find((i) => i.icon === '🏆')!.text).toContain('38');
    expect(ins.some((i) => i.text.includes('am konstantesten') || i.text.startsWith('Am konstantesten'))).toBe(true);
    const rec = computeRecords(data());
    expect(rec.find((r) => r.label === 'Längste Serie')).toMatchObject({ value: '38' });
    expect(rec.find((r) => r.label === 'Bester Monat')).toMatchObject({ value: '40 Habits', hint: 'November 2026' });
    expect(rec.find((r) => r.label === 'Meiste Todos an einem Tag')).toMatchObject({ value: '3' });
  });
  it('sums up a month', () => {
    const r = computeRecap(data(), '2026-11');
    expect(r).toMatchObject({ label: 'November 2026', habitsDone: 40, activeDays: 30, perfectDays: 10, todosDone: 4 });
    expect(r.topHabit).toMatchObject({ name: 'gym', count: 30 });
    expect(r.bestStreak).toMatchObject({ count: 30 });
    // 40 checks · 10 + 4 todos · 5 + grade 5.5 (75) + badges 25 + 50
    expect(r.xp).toBe(400 + 20 + 75 + 75);
    expect(r.badges.map((b) => b.emoji)).toEqual(['🌱', '🔥']);
    expect(xpUntil(data(), '2026-10-31')).toBe(0);
  });
  it('doubles habit and todo XP on booster days', () => {
    const purchases = [{ id: 'p', item: 'booster', cost: 150, at: '2026-12-01T10:00:00' } as Purchase];
    const boost = boostDaysOf(purchases);
    expect([...boost]).toEqual(['2026-12-01', '2026-12-02', '2026-12-03']);
    const d = data();
    const x = xpFrom({ habits: d.habits, checks: d.checks, todosDone: 5, todoDays: d.todoDays, today: d.today, boostDays: boost }, []);
    expect(x.boost).toBe(3 * 10 + 5); // gym on Dec 1–3, one todo on Dec 2
  });
  it('a shield (pause) keeps a streak from being at risk', () => {
    const set = new Set(days(new Date(2026, 11, 1), 7)); // Dec 1–7 done
    expect(streakAtRisk(set, '2026-12-08')).toBe(7);
    expect(streakAtRisk(set, '2026-12-08', { pauses: [{ from: '2026-12-08', to: '2026-12-14', reason: 'schild' }] })).toBe(0);
  });
});
