import { describe, expect, it } from 'vitest';
import { keyFor, keyLabel, keyToDate, shiftKey } from '../lib/todos';

const now = new Date(2026, 11, 7); // Mon 7 Dec 2026

describe('todo periods', () => {
  it('builds sortable keys', () => {
    expect([keyFor('day', now), keyFor('week', now), keyFor('month', now)]).toEqual(['2026-12-07', '2026-W50', '2026-12']);
    expect('2026-W09' < '2026-W10' && '2026-W53' < '2027-W01').toBe(true);
  });
  it('shifts across year boundaries', () => {
    expect(shiftKey('day', '2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftKey('week', '2026-W53', 1)).toBe('2027-W01');
    expect(shiftKey('week', '2027-W01', -1)).toBe('2026-W53');
    expect(shiftKey('month', '2026-12', 1)).toBe('2027-01');
  });
  it('maps keys back to the first day', () => {
    expect(keyToDate('week', '2026-W50').toDateString()).toBe(new Date(2026, 11, 7).toDateString());
    expect(keyToDate('week', '2027-W01').toDateString()).toBe(new Date(2027, 0, 4).toDateString());
  });
  it('labels relative periods', () => {
    expect(keyLabel('day', '2026-12-07', now)).toMatch(/^Heute/);
    expect(keyLabel('day', '2026-12-08', now)).toMatch(/^Morgen/);
    expect(keyLabel('week', '2026-W51', now)).toMatch(/^Nächste Woche/);
    expect(keyLabel('month', '2026-11', now)).toMatch(/^Letzter Monat/);
    expect(keyLabel('week', '2026-W40', now)).toMatch(/^KW 40/);
  });
});
