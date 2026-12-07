import { useState } from 'react';
import { differenceInCalendarDays, endOfYear, startOfYear } from 'date-fns';
import { Card } from './ui';
import { HeatmapGrid } from './HeatmapGrid';
import { totalLevel, useActiveHabits, useChecks } from '../lib/habits';
import { iso, rangeDays } from '../lib/dates';

/** The whole year at once: one pixel per day, the more habits done the greener. */
export function YearPixels() {
  const habits = useActiveHabits();
  const checks = useChecks();
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  if (!habits || !checks) return null;

  const firstYear = Math.min(thisYear, ...[...checks.values()].flatMap((s) => [...s]).map((d) => Number(d.slice(0, 4))));
  const start = startOfYear(new Date(year, 0, 1));
  const end = year === thisYear ? new Date() : endOfYear(start);
  const days = rangeDays(start, end);
  const levels = new Map(days.map((d) => [d, totalLevel(habits, checks, d)]));
  const active = [...levels.values()].filter((l) => l > 0).length;
  const perfect = [...levels.values()].filter((l) => l === 4).length;

  return (
    <Card
      title={`🟩 Dein Jahr in Pixeln`}
      action={
        <div className="flex items-center gap-2 text-sm">
          <button onClick={() => setYear((y) => y - 1)} disabled={year <= firstYear} className="px-1 disabled:opacity-25" aria-label="Jahr davor">‹</button>
          <span className="font-semibold tabular-nums">{year}</span>
          <button onClick={() => setYear((y) => y + 1)} disabled={year >= thisYear} className="px-1 disabled:opacity-25" aria-label="Nächstes Jahr">›</button>
        </div>
      }
    >
      <HeatmapGrid key={year} end={end} days={differenceInCalendarDays(end, start) + 1} level={(d) => levels.get(d) ?? 0} />
      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        <Mini value={active} label="aktive Tage" />
        <Mini value={perfect} label="alles erledigt" />
        <Mini value={days.length ? `${Math.round((active / days.length) * 100)}%` : '–'} label={year === thisYear ? `bis ${iso(end).slice(8)}.${iso(end).slice(5, 7)}.` : 'vom Jahr'} />
      </div>
    </Card>
  );
}

function Mini({ value, label }: { value: number | string; label: string }) {
  return (
    <div className="rounded-xl bg-card2 p-2">
      <div className="text-lg font-bold tabular-nums">{value}</div>
      <div className="text-[11px] text-muted">{label}</div>
    </div>
  );
}
