import { describe, expect, it } from 'vitest';
import { formatGrade, parseGrade, roundGrade, weightedAverage } from '../lib/grades';
import { heatmapWeeks, iso, periodKey, streaks } from '../lib/dates';
import { addDays } from 'date-fns';
import { MAX_FREEZES } from '../../supabase/functions/reminders/logic';
import { parseGradeText } from '../lib/import/textParser';
import { parseDate, guessField } from '../lib/import/types';
import { mapRows } from '../lib/import/table';

describe('grades', () => {
  it('computes weighted average', () => {
    expect(weightedAverage([{ value: 6, weight: 1 }, { value: 4, weight: 0.5 }])).toBeCloseTo(5.333, 2);
    expect(weightedAverage([])).toBeNull();
  });
  it('rounds Swiss style', () => {
    expect(roundGrade(4.74, 0.5)).toBe(4.5);
    expect(roundGrade(4.75, 0.5)).toBe(5);
    expect(roundGrade(5.25, 0.5)).toBe(5.5);
    expect(formatGrade(5.333, 0.1)).toBe('5.3');
  });
  it('parses grade strings', () => {
    expect(parseGrade('5,5')).toBe(5.5);
    expect(parseGrade('5+')).toBe(5.25);
    expect(parseGrade('5-')).toBe(4.75);
    expect(parseGrade('7')).toBeNull();
    expect(parseGrade('abc')).toBeNull();
  });
});

describe('dates', () => {
  it('builds a Mon–Sun heatmap covering 90 days', () => {
    const end = new Date(2026, 11, 7); // Mon 7 Dec 2026
    const weeks = heatmapWeeks(end, 90);
    const days = weeks.flat().filter(Boolean);
    expect(days).toHaveLength(90);
    expect(days.at(-1)).toBe('2026-12-07');
    weeks.forEach((w) => expect(w).toHaveLength(7));
    expect(weeks.at(-1)![0]).toBe('2026-12-07'); // Monday first row
    expect(weeks.at(-1)![1]).toBeNull(); // future
  });
  it('computes streaks', () => {
    const now = new Date(2026, 11, 7);
    const s = streaks(new Set(['2026-12-07', '2026-12-06', '2026-12-05', '2026-12-01', '2026-12-02']), now);
    expect(s).toMatchObject({ current: 3, longest: 3, restLeft: 0, freezes: 0, nextFreezeIn: 18 });
    expect(streaks(new Set(['2026-12-06']), now).current).toBe(1); // today not yet done
  });
  it('keeps streaks through flexible rest days', () => {
    const mon = new Date(2026, 11, 7); // Monday, KW 50
    // KW 49 (Mo 30.11.–So 6.12.): gym Mo, Mi, Do, Sa, So → 2 misses (Di, Fr)
    const gym = new Set(['2026-11-30', '2026-12-02', '2026-12-03', '2026-12-05', '2026-12-06', '2026-12-07']);
    expect(streaks(gym, mon, 0).current).toBe(3); // without rest days Fr breaks it
    expect(streaks(gym, mon, 2)).toMatchObject({ current: 6, longest: 6, restLeft: 2 });
    expect(streaks(gym, mon, 1)).toMatchObject({ current: 3, longest: 3 }); // 2nd miss (Fr) breaks it
    // today not done yet and yesterday a rest day: still alive
    const fri = new Date(2026, 11, 11);
    expect(streaks(new Set(['2026-12-07', '2026-12-08', '2026-12-10']), fri, 2)).toMatchObject({ current: 3, longest: 3, restLeft: 1 });
    // 3rd miss in a week with 2 rest days breaks it
    expect(streaks(new Set(['2026-12-07']), fri, 2).current).toBe(0);
  });
  it('earns freezes and spends them on days that would break the streak', () => {
    const days = (from: Date, n: number) => Array.from({ length: n }, (_, i) => iso(addDays(from, i)));
    // 21 days in a row (Mo 2.11.–So 22.11.) earn one freeze
    const run = days(new Date(2026, 10, 2), 21);
    const s1 = streaks(new Set(run), new Date(2026, 10, 22));
    expect(s1).toMatchObject({ current: 21, freezes: 1, nextFreezeIn: 21 });
    // miss Mo 23.11., go on Di 24.11.: the freeze saves the streak
    const s2 = streaks(new Set([...run, '2026-11-24']), new Date(2026, 10, 24));
    expect(s2).toMatchObject({ current: 22, freezes: 0 });
    expect([...s2.frozen]).toEqual(['2026-11-23']);
    // a second miss right after has no freeze left: streak over
    expect(streaks(new Set([...run, '2026-11-25']), new Date(2026, 10, 25)).current).toBe(1);
    // at most MAX_FREEZES are held; progress pauses while full
    const long = streaks(new Set(days(new Date(2026, 8, 1), 70)), addDays(new Date(2026, 8, 1), 69));
    expect(long).toMatchObject({ current: 70, freezes: MAX_FREEZES, nextFreezeIn: null });
    // rest days are used before a freeze
    const s3 = streaks(new Set([...run, '2026-11-25']), new Date(2026, 10, 25), 2);
    expect(s3).toMatchObject({ current: 22, freezes: 1, restLeft: 0 });
  });
  it('creates ISO week keys', () => {
    expect(periodKey('week', new Date(2026, 11, 7))).toBe('2026-W50');
    expect(periodKey('month', new Date(2026, 11, 7))).toBe('2026-12');
  });
});

describe('import', () => {
  it('parses dates', () => {
    expect(parseDate('12.3.26')).toBe('2026-03-12');
    expect(parseDate('2026-03-12')).toBe('2026-03-12');
    expect(parseDate(46093)).toBe('2026-03-12');
    expect(parseDate('foo')).toBeNull();
  });
  it('guesses columns', () => {
    expect(['Fach', 'Datum', 'Note', 'Gewichtung', 'Titel'].map(guessField)).toEqual(['subject', 'date', 'value', 'weight', 'title']);
  });
  it('maps table rows and reports errors', () => {
    const r = mapRows({ headers: ['Fach', 'Datum', 'Note'], rows: [['Mathe', '12.03.2026', '5,5'], ['Mathe', '', '5'], ['Englisch', '01.04.2026', 'x']] }, ['subject', 'date', 'value']);
    expect(r.rows).toEqual([{ subject: 'Mathe', date: '2026-03-12', value: 5.5, weight: 1, title: '', semester: undefined }]);
    expect(r.errors).toHaveLength(2);
  });
  it('parses pasted text', () => {
    const text = `12.03.2026  Mathematik  Prüfung Algebra  5.5
20.03.2026  Englisch - Vocab Test  4.5  Gewichtung 0.5
Physik
02.04.2026 Mechanik 5
Optik 4,5
irgendwas mit sehr vielen wörtern und ohne note`;
    const { rows, unparsed } = parseGradeText(text);
    expect(rows).toEqual([
      { subject: 'Mathematik', date: '2026-03-12', value: 5.5, weight: 1, title: 'Prüfung Algebra' },
      { subject: 'Englisch', date: '2026-03-20', value: 4.5, weight: 0.5, title: 'Vocab Test' },
      { subject: 'Physik', date: '2026-04-02', value: 5, weight: 1, title: 'Mechanik' },
      { subject: 'Physik', date: '2026-04-02', value: 4.5, weight: 1, title: 'Optik' },
    ]);
    expect(unparsed).toEqual(['irgendwas mit sehr vielen wörtern und ohne note']);
  });
});
