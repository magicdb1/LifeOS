import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { PauseSheet } from '../components/PauseSheet';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/schema';
import { AddButton, Card, Empty, IconButton, Page, Button, PageSkeleton } from '../components/ui';
import { HeatmapGrid } from '../components/HeatmapGrid';
import { HabitForm } from '../components/HabitForm';
import { dayMark, rate, totalLevel, useActiveHabits, useChecks } from '../lib/habits';
import { streaks } from '../lib/dates';

export default function Habits() {
  const habits = useActiveHabits();
  const checks = useChecks();
  const archived = useLiveQuery(() => db.habits.where('archived').equals(1).toArray(), []);
  const [adding, setAdding] = useState(false);
  const [formKey, setFormKey] = useState(0);
  // ?pause=krank|urlaub: from the "Heute krank" home screen shortcut, or the 🌴 button
  const [params, setParams] = useSearchParams();
  const pauseParam = params.get('pause');
  const pauseReason = pauseParam === 'krank' ? 'krank' : 'urlaub';

  async function move(index: number, dir: -1 | 1) {
    if (!habits) return;
    const ids = habits.map((h) => h.id);
    const j = index + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[index], ids[j]] = [ids[j], ids[index]];
    await db.transaction('rw', db.habits, () => Promise.all(ids.map((id, order) => db.habits.update(id, { order }))));
  }

  if (!habits || !checks) return <PageSkeleton cards={3} />;

  return (
    <Page
      title="Habits"
      subtitle="Die letzten 90 Tage"
      action={
        <div className="flex items-center gap-2">
          <IconButton aria-label="Pause für alle Habits" onClick={() => setParams({ pause: 'urlaub' }, { replace: true })}>🌴</IconButton>
          <Link to="/profil">
            <IconButton aria-label="Profil & Erfolge">🏅</IconButton>
          </Link>
          <AddButton label="Habit" onClick={() => { setFormKey((k) => k + 1); setAdding(true); }} />
        </div>
      }
    >
      {habits.length === 0 ? (
        <Empty icon="🌱" text="Noch keine Habits. Lege dein erstes an!">
          <Button onClick={() => setAdding(true)}>Habit anlegen</Button>
        </Empty>
      ) : (
        <>
          {habits.length > 1 && (
            <Card title="Alle zusammen">
              <HeatmapGrid level={(d) => totalLevel(habits, checks, d)} />
            </Card>
          )}
          {habits.map((h, i) => {
            const set = checks.get(h.id) ?? new Set<string>();
            const s = streaks(set, new Date(), h);
            return (
              <Card key={h.id}>
                <div className="mb-3 flex items-center gap-2">
                  <Link to={`/habits/${h.id}`} className="flex min-w-0 flex-1 items-center gap-2">
                    <span className="text-xl">{h.emoji}</span>
                    <span className="truncate font-semibold">{h.name}</span>
                  </Link>
                  <span className="text-sm text-muted tabular-nums">🔥 {s.current}{s.freezes > 0 && ` ❄️${s.freezes}`} · {Math.round(rate(set, 30, h) * 100)}% im Monat</span>
                  {habits.length > 1 && <div className="flex flex-col text-xs leading-none text-muted">
                    <button disabled={i === 0} onClick={() => move(i, -1)} className="px-1 disabled:opacity-20">▲</button>
                    <button disabled={i === habits.length - 1} onClick={() => move(i, 1)} className="px-1 disabled:opacity-20">▼</button>
                  </div>}
                </div>
                <Link to={`/habits/${h.id}`}>
                  <HeatmapGrid color={h.color} level={(d) => (set.has(d) ? 4 : 0)} mark={(d) => dayMark(h, s.frozen, d)} />
                </Link>
              </Card>
            );
          })}
        </>
      )}
      {archived && archived.length > 0 && (
        <Card title="Archiviert">
          <ul className="divide-y divide-line">
            {archived.map((h) => (
              <li key={h.id} className="flex items-center justify-between py-2">
                <Link to={`/habits/${h.id}`} className="text-muted">
                  {h.emoji} {h.name}
                </Link>
                <button className="text-sm text-accent" onClick={() => db.habits.update(h.id, { archived: 0 })}>
                  Wiederherstellen
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <HabitForm key={formKey} open={adding} onClose={() => setAdding(false)} />
      <PauseSheet key={pauseParam ?? ''} open={!!pauseParam} initialReason={pauseReason} onClose={() => setParams({}, { replace: true })} />
    </Page>
  );
}
