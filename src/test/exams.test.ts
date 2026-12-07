import { describe, expect, it } from 'vitest';
import { countdown, urgency } from '../lib/exams';

const now = new Date(2026, 11, 7, 20, 0);

describe('exam countdown', () => {
  it('formats relative days', () => {
    expect(countdown('2026-12-07', now)).toBe('Heute');
    expect(countdown('2026-12-08', now)).toBe('Morgen');
    expect(countdown('2026-12-10', now)).toBe('in 3 Tagen');
    expect(countdown('2026-12-21', now)).toBe('in 2 Wochen');
    expect(countdown('2026-12-06', now)).toBe('Gestern');
    expect(countdown('2026-12-01', now)).toBe('vor 6 Tagen');
  });
  it('marks urgency', () => {
    expect(urgency('2026-12-08', now)).toMatch(/rose/);
    expect(urgency('2026-12-12', now)).toMatch(/amber/);
    expect(urgency('2026-12-30', now)).not.toMatch(/rose|amber/);
  });
});
