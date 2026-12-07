import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { addMonths, addWeeks, isAfter, parseISO } from 'date-fns';
import { db, type Review as ReviewT } from '../db/schema';
import { Card, Label, Page, Segmented, Stat, Textarea } from '../components/ui';
import { keyToDate } from '../lib/todos';
import { iso, periodKey, periodLabel, periodRange, rangeDays, today, type Period } from '../lib/dates';
import { weightedAverage, gradeColor } from '../lib/grades';

function Delta({ now, before, unit = '', invert = false }: { now: number | null; before: number | null; unit?: string; invert?: boolean }) {
  if (now === null || before === null) return null;
  const d = now - before;
  if (Math.abs(d) < 0.005) return <span className="text-muted">= wie davor</span>;
  const good = invert ? d < 0 : d > 0;
  return (
    <span className={good ? 'text-emerald-400' : 'text-rose-400'}>
      {d > 0 ? '↑' : '↓'} {Math.abs(Math.round(d * 10) / 10)}
      {unit} vs. davor
    </span>
  );
}

async function summarize(period: Period, ref: Date) {
  const [from, to] = periodRange(period, ref);
  const end = isAfter(to, new Date()) ? new Date() : to;
  const days = from > end ? [] : rangeDays(from, end);
  const a = iso(from), b = iso(to);
  const key = periodKey(period, ref);
  const [habits, checks, todos, projects, grades, subjects] = await Promise.all([
    db.habits.toArray(),
    db.habitChecks.where('date').between(a, b, true, true).toArray(),
    db.todos.toArray(),
    db.projects.toArray(),
    db.grades.where('date').between(a, b, true, true).toArray(),
    db.subjects.toArray(),
  ]);
  const habitStats = habits
    .filter((h) => !h.archived || checks.some((c) => c.habitId === h.id))
    .map((h) => {
      const valid = days.filter((d) => d >= h.createdAt.slice(0, 10));
      const done = new Set(checks.filter((c) => c.habitId === h.id).map((c) => c.date));
      return { habit: h, days, done, rate: valid.length ? valid.filter((d) => done.has(d)).length / valid.length : null };
    })
    .filter((h) => h.rate !== null);
  const rates = habitStats.map((h) => h.rate!);
  const inPeriod = todos.filter((t) => {
    if (t.scope === 'day') return t.period >= a && t.period <= b;
    if (t.scope === period) return t.period === key;
    if (period === 'month' && t.scope === 'week') {
      const start = iso(keyToDate('week', t.period));
      return start >= a && start <= b;
    }
    return false;
  });
  const newIdeas = projects.filter((p) => p.createdAt.slice(0, 10) >= a && p.createdAt.slice(0, 10) <= b);
  return {
    habitStats,
    habitRate: rates.length ? rates.reduce((s, r) => s + r, 0) / rates.length : null,
    todosTotal: inPeriod.length,
    todosDone: inPeriod.filter((t) => t.done).length,
    goals: inPeriod.filter((t) => t.scope !== 'day').sort((x, y) => y.done - x.done),
    newIdeas,
    grades: grades.map((g) => ({ ...g, subject: subjects.find((s) => s.id === g.subjectId)?.name ?? '?' })),
    gradeAvg: weightedAverage(grades),
  };
}

export default function Review() {
  // ?period=month&ref=2026-11-15 — used by the weekly/monthly summary push
  const [params] = useSearchParams();
  const [period, setPeriod] = useState<Period>(params.get('period') === 'month' ? 'month' : 'week');
  const [ref, setRef] = useState(() => {
    const r = params.get('ref');
    return r && /^\d{4}-\d{2}-\d{2}$/.test(r) ? parseISO(r) : new Date();
  });
  useEffect(() => {
    const r = params.get('ref');
    if (params.get('period')) setPeriod(params.get('period') === 'month' ? 'month' : 'week');
    if (r && /^\d{4}-\d{2}-\d{2}$/.test(r)) setRef(parseISO(r));
  }, [params]);
  const key = periodKey(period, ref);
  const shift = (n: number) => setRef((r) => (period === 'week' ? addWeeks(r, n) : addMonths(r, n)));
  const isCurrent = key === periodKey(period, new Date());

  const data = useLiveQuery(async () => {
    const prevRef = period === 'week' ? addWeeks(ref, -1) : addMonths(ref, -1);
    const [now, prev] = await Promise.all([summarize(period, ref), summarize(period, prevRef)]);
    return { now, prev };
  }, [period, key]);
  const saved = useLiveQuery(() => db.reviews.where('[period+key]').equals([period, key]).first(), [period, key]);
  const archive = useLiveQuery(() => db.reviews.filter((r) => r.period === period).toArray(), [period]);

  const [form, setForm] = useState({ wins: '', learnings: '', focus: '' });
  useEffect(() => {
    setForm({ wins: saved?.wins ?? '', learnings: saved?.learnings ?? '', focus: saved?.focus ?? '' });
  }, [saved?.id, key, period]); // eslint-disable-line react-hooks/exhaustive-deps

  async function persist(next = form) {
    const empty = !next.wins.trim() && !next.learnings.trim() && !next.focus.trim();
    if (saved) {
      if (empty) await db.reviews.delete(saved.id);
      else await db.reviews.update(saved.id, { ...next });
    } else if (!empty) await db.reviews.add({ period, key, ...next } as ReviewT);
  }

  const n = data?.now, p = data?.prev;
  const label = periodLabel(period, ref);
  const t = today();

  return (
    <Page title="Rückblick">
      <Segmented value={period} onChange={(v) => { setPeriod(v); setRef(new Date()); }} options={[{ value: 'week', label: 'Woche' }, { value: 'month', label: 'Monat' }]} />
      <div className="flex items-center gap-2">
        <button onClick={() => shift(-1)} aria-label="Vorher" className="grid h-9 w-9 place-items-center rounded-full bg-card text-lg">‹</button>
        <div className="flex-1 text-center">
          <div className="font-semibold">{label}</div>
          {!isCurrent && <button onClick={() => setRef(new Date())} className="text-xs text-accent">zurück zu jetzt</button>}
        </div>
        <button onClick={() => shift(1)} disabled={isCurrent} aria-label="Nächste" className="grid h-9 w-9 place-items-center rounded-full bg-card text-lg disabled:opacity-25">›</button>
      </div>

      {n && p && (
        <>
          {n.habitRate === null && !n.todosTotal && n.gradeAvg === null && !n.newIdeas.length ? (
            <p className="py-2 text-center text-sm text-muted">In diesem Zeitraum gibt es noch nichts auszuwerten.</p>
          ) : (
            <div className="grid grid-cols-2 gap-3 [&>*:last-child:nth-child(odd)]:col-span-2">
              {n.habitRate !== null && <Stat label="Habits erledigt" value={`${Math.round(n.habitRate * 100)}%`} hint={<Delta now={n.habitRate * 100} before={p.habitRate === null ? null : p.habitRate * 100} unit="%" />} />}
              {n.todosTotal > 0 && <Stat label="Todos erledigt" value={`${n.todosDone}/${n.todosTotal}`} hint={<Delta now={n.todosDone} before={p.todosDone} />} />}
              {n.gradeAvg !== null && <Stat label="Noten-Schnitt" value={n.gradeAvg.toFixed(2)} className={gradeColor(n.gradeAvg)} hint={`${n.grades.length} neue Noten`} />}
              {n.newIdeas.length > 0 && <Stat label="Neue Ideen" value={n.newIdeas.length} hint={<Delta now={n.newIdeas.length} before={p.newIdeas.length} />} />}
            </div>
          )}

          {n.habitStats.length > 0 && (
            <Card title="Habits">
              <ul className="space-y-3">
                {n.habitStats.map(({ habit, days, done, rate }) => (
                  <li key={habit.id}>
                    <div className="mb-1 flex justify-between text-sm">
                      <span>{habit.emoji} {habit.name}</span>
                      <span className="tabular-nums text-muted">{Math.round(rate! * 100)}%</span>
                    </div>
                    <div className="flex flex-wrap gap-[3px]">
                      {days.map((d) => (
                        <span key={d} title={d} className={`h-3.5 w-3.5 rounded-[3px] ${done.has(d) ? '' : 'bg-heat-0'} ${d === t ? 'ring-1 ring-fg/60' : ''}`} style={done.has(d) ? { background: habit.color } : undefined} />
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {(n.goals.length > 0 || n.newIdeas.length > 0) && (
          <Card title={period === 'week' ? 'Wochenziele' : 'Monatsziele'}>
            {n.goals.length > 0 && (
              <ul className="space-y-1 text-sm">
                {n.goals.map((g) => (
                  <li key={g.id} className="flex gap-2">
                    <span className={g.done ? 'text-accent' : 'text-muted'}>{g.done ? '✓' : '○'}</span>
                    <span className={g.done ? '' : 'text-muted'}>{g.title}</span>
                  </li>
                ))}
              </ul>
            )}
            {n.newIdeas.length > 0 && <p className={`text-sm ${n.goals.length ? 'mt-2' : ''}`}>💡 Neue Ideen: {n.newIdeas.map((i) => i.name).join(', ')}</p>}
          </Card>
          )}

          {n.grades.length > 0 && (
            <Card title="Neue Noten">
              <ul className="space-y-1 text-sm">
                {n.grades.map((g) => (
                  <li key={g.id} className="flex justify-between">
                    <span className="truncate">{g.subject}{g.title && <span className="text-muted"> · {g.title}</span>}</span>
                    <span className={`font-bold ${gradeColor(g.value)}`}>{g.value}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </>
      )}

      <Card title="Reflexion">
        <div className="space-y-3">
          {([
            ['wins', 'Was lief gut? 🎉'],
            ['learnings', 'Was habe ich gelernt? 🧠'],
            ['focus', period === 'week' ? 'Fokus nächste Woche 🎯' : 'Fokus nächster Monat 🎯'],
          ] as const).map(([field, text]) => (
            <Label key={field} text={text}>
              <Textarea rows={2} value={form[field]} onChange={(e) => setForm((f) => ({ ...f, [field]: e.target.value }))} onBlur={() => persist()} />
            </Label>
          ))}
          <p className="text-xs text-muted">Wird automatisch gespeichert.</p>
        </div>
      </Card>

      {archive && archive.length > 0 && (
        <Card title="Archiv">
          <ul className="-my-2 divide-y divide-line">
            {[...archive].sort((x, y) => y.key.localeCompare(x.key)).map((r) => (
              <li key={r.id}>
                <button
                  className="w-full py-2 text-left"
                  onClick={() => {
                    const d = r.period === 'week' ? isoWeekToDate(r.key) : parseISO(`${r.key}-01`);
                    setRef(d);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                >
                  <div className={`text-sm ${r.key === key ? 'text-accent' : ''}`}>{periodLabel(r.period, r.period === 'week' ? isoWeekToDate(r.key) : parseISO(`${r.key}-01`))}</div>
                  <div className="truncate text-xs text-muted">{r.wins || r.learnings || r.focus}</div>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </Page>
  );
}

function isoWeekToDate(key: string) {
  const [y, w] = key.split('-W').map(Number);
  const jan4 = new Date(y, 0, 4);
  const monday = new Date(jan4);
  monday.setDate(jan4.getDate() - ((jan4.getDay() + 6) % 7) + (w - 1) * 7);
  return monday;
}
