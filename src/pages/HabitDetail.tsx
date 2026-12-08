import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/schema';
import { Button, Card, Page, Stat, haptic, PageSkeleton } from '../components/ui';
import { confirmDialog } from '../lib/dialog';
import { HeatmapGrid } from '../components/HeatmapGrid';
import { HabitForm } from '../components/HabitForm';
import { dayMark, rate, toggleCheck } from '../lib/habits';
import { fmt, streaks, today } from '../lib/dates';
import { PAUSE_LABEL, PauseSheet, removePause } from '../components/PauseSheet';
import { FREEZE_EVERY, MAX_FREEZES } from '../../supabase/functions/reminders/logic';

export default function HabitDetail() {
  const id = useParams().id!;
  const nav = useNavigate();
  const habit = useLiveQuery(() => db.habits.get(id), [id]);
  const dates = useLiveQuery(async () => new Set((await db.habitChecks.where('habitId').equals(id).toArray()).map((c) => c.date)), [id]);
  const [editing, setEditing] = useState(false);
  const [range, setRange] = useState(90);
  const [pausing, setPausing] = useState(false);

  if (!habit || !dates) return <PageSkeleton cards={3} />;
  const s = streaks(dates, new Date(), habit);
  const t = today();
  const pauses = [...(habit.pauses ?? [])].sort((a, b) => b.from.localeCompare(a.from)); // newest first

  async function remove() {
    if (!(await confirmDialog(`„${habit!.name}“ löschen?`, 'Das Habit und alle Einträge werden endgültig gelöscht. Wenn du es nur pausieren willst, archiviere es stattdessen.'))) return;
    await db.transaction('rw', db.habits, db.habitChecks, async () => {
      await db.habitChecks.where('habitId').equals(id).delete();
      await db.habits.delete(id);
    });
    nav('/habits');
  }

  return (
    <Page title={`${habit.emoji} ${habit.name}`} subtitle={`seit ${fmt(habit.createdAt)}`} back="/habits">
      <div className="grid grid-cols-2 gap-3">
        <Stat label="Aktuelle Serie" value={`${s.current} 🔥`} hint={habit.restDays ? `noch ${s.restLeft} von ${habit.restDays} Ruhetagen diese Woche` : undefined} />
        <Stat label="Längste Serie" value={s.longest} />
        <Stat
          label="Freezes"
          value={`${s.freezes}/${MAX_FREEZES} ❄️`}
          hint={s.nextFreezeIn === null ? 'Maximum erreicht' : `nächster nach ${s.nextFreezeIn} weiteren Tagen in Serie`}
        />
        <Stat label="Freezes gebraucht" value={s.frozen.size} hint="haben deine Serie gerettet" />
        <Stat label="Letzte 30 Tage" value={`${Math.round(rate(dates, 30, habit) * 100)}%`} />
        <Stat label="Total erledigt" value={dates.size} />
      </div>
      <Card
        title={`${range} Tage`}
        action={
          <div className="flex gap-2 text-xs">
            {[90, 180, 365].map((r) => (
              <button key={r} onClick={() => setRange(r)} className={r === range ? 'font-semibold text-accent' : 'text-muted'}>
                {r}T
              </button>
            ))}
          </div>
        }
      >
        <HeatmapGrid
          days={range}
          color={habit.color}
          level={(d) => (dates.has(d) ? 4 : 0)}
          mark={(d) => dayMark(habit, s.frozen, d)}
          onTap={(d) => {
            haptic();
            toggleCheck(id, d);
          }}
        />
        <p className="mt-2 text-xs text-muted">Tippe auf einen Tag, um ihn nachträglich ab- oder auszuhaken. ❄ = ein Freeze hat die Serie gerettet, 🌴/🤒 = Pause.</p>
        <p className="mt-1 text-xs text-muted">Alle {FREEZE_EVERY} erledigten Tage in Serie verdienst du einen Freeze (max. {MAX_FREEZES}). Er wird automatisch an einem verpassten Tag eingesetzt, der sonst die Serie beenden würde.</p>
      </Card>
      <Card title="Urlaub & Krank" action={<button className="text-sm text-accent" onClick={() => setPausing(true)}>+ Pause</button>}>
        {pauses.length === 0 ? (
          <p className="text-sm text-muted">Bist du weg oder krank? Trag eine Pause ein: die Tage zählen dann nicht und deine Serie bleibt, ohne Freeze.</p>
        ) : (
          <ul className="divide-y divide-line">
            {pauses.map((p) => (
              <li key={p.from + p.to + p.reason} className="flex items-center gap-2 py-2 text-sm">
                <span className="flex-1">
                  {PAUSE_LABEL[p.reason]} · {p.from === p.to ? fmt(p.from, 'd. MMM yyyy') : `${fmt(p.from, 'd. MMM')} – ${fmt(p.to, 'd. MMM yyyy')}`}
                  {p.from <= t && t <= p.to && <span className="ml-2 text-xs text-accent">aktiv</span>}
                </span>
                <button className="px-2 text-muted" aria-label="Pause löschen" onClick={() => removePause(habit, p)}>
                  ✕
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <PauseSheet key={String(pausing)} open={pausing} onClose={() => setPausing(false)} habit={habit} />
      <div className="grid grid-cols-2 gap-3">
        <Button variant="secondary" onClick={() => setEditing(true)}>
          Bearbeiten
        </Button>
        <Button variant="secondary" onClick={() => db.habits.update(id, { archived: habit.archived ? 0 : 1 })}>
          {habit.archived ? 'Wiederherstellen' : 'Archivieren'}
        </Button>
      </div>
      <Button variant="danger" className="w-full" onClick={remove}>
        Löschen
      </Button>
      <HabitForm key={habit.id + habit.name + habit.color + habit.emoji + (habit.restDays ?? 0)} open={editing} onClose={() => setEditing(false)} habit={habit} />
    </Page>
  );
}
