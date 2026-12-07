import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { differenceInDays } from 'date-fns';
import { db } from '../db/schema';
import { Card, Empty, IconButton, Page, ProgressBar, haptic } from '../components/ui';
import { TodoAdd, TodoItem } from '../components/TodoParts';
import { ExamsCard } from '../components/Exams';
import { currentKey, useOverdue, useTodos } from '../lib/todos';
import { toggleCheck, useActiveHabits, useChecks } from '../lib/habits';
import { fmt, streaks, today } from '../lib/dates';
import { useSettings } from '../lib/hooks';
import { useSyncStatus } from '../lib/sync';
import { useState } from 'react';

function greeting() {
  const h = new Date().getHours();
  return h < 11 ? 'Guten Morgen' : h < 18 ? 'Hallo' : 'Guten Abend';
}

export default function Today() {
  const t = today();
  const habits = useActiveHabits();
  const checks = useChecks(400);
  const todos = useTodos('day', t);
  const overdue = useOverdue('day', t);
  const weekOpen = useLiveQuery(() => db.todos.where('[scope+period]').equals(['week', currentKey('week')]).filter((x) => !x.done).count(), []);
  const monthOpen = useLiveQuery(() => db.todos.where('[scope+period]').equals(['month', currentKey('month')]).filter((x) => !x.done).count(), []);
  const hasData = useLiveQuery(async () => (await db.habits.count()) + (await db.todos.count()) + (await db.grades.count()) > 0, []);
  const { lastBackup } = useSettings();
  const sync = useSyncStatus();
  const [popped, setPopped] = useState<string | null>(null);

  const backupDays = lastBackup ? differenceInDays(new Date(), new Date(lastBackup)) : null;
  const needsBackup = hasData && !sync.email && (backupDays === null || backupDays >= 7);
  const done = habits?.filter((h) => checks?.get(h.id)?.has(t)).length ?? 0;

  return (
    <Page
      title={greeting()}
      subtitle={fmt(new Date(), 'EEEE, d. MMMM')}
      action={
        <Link to="/settings">
          <IconButton aria-label="Einstellungen">⚙︎</IconButton>
        </Link>
      }
    >
      {needsBackup && (
        <Link to="/settings" className="block rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-300">
          💾 {backupDays === null ? 'Du hast noch kein Backup gemacht.' : `Letztes Backup vor ${backupDays} Tagen.`} Jetzt sichern →
        </Link>
      )}

      <Card title="Habits heute" action={habits && habits.length > 0 && <span className="text-sm tabular-nums text-muted">{done}/{habits.length}</span>}>
        {habits && habits.length === 0 ? (
          <Empty icon="🌱" text="Noch keine Habits.">
            <Link to="/habits" className="text-sm text-accent">Habits anlegen →</Link>
          </Empty>
        ) : (
          <>
            <ProgressBar value={habits?.length ? done / habits.length : 0} />
            <ul className="mt-3 space-y-2">
              {habits?.map((h) => {
                const set = checks?.get(h.id);
                const checked = !!set?.has(t);
                const s = set ? streaks(set).current : 0;
                return (
                  <li key={h.id}>
                    <button
                      onClick={() => {
                        haptic();
                        setPopped(h.id);
                        toggleCheck(h.id, t);
                      }}
                      className="flex w-full items-center gap-3 rounded-xl bg-card2 p-3 text-left active:scale-[0.98]"
                    >
                      <span className="text-2xl">{h.emoji}</span>
                      <span className={`flex-1 font-medium ${checked ? 'text-muted line-through' : ''}`}>{h.name}</span>
                      {s > 0 && <span className="text-xs text-muted tabular-nums">🔥{s}</span>}
                      <span
                        className={`grid h-8 w-8 place-items-center rounded-full border-2 text-sm font-bold ${checked && popped === h.id ? 'animate-pop' : ''}`}
                        style={{ borderColor: h.color, background: checked ? h.color : 'transparent', color: '#000' }}
                      >
                        {checked ? '✓' : ''}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </Card>

      <ExamsCard withinDays={14} hideWhenEmpty />

      <Card
        title="Todos heute"
        action={todos && todos.length > 0 && <span className="text-sm tabular-nums text-muted">{todos.filter((x) => x.done).length}/{todos.length}</span>}
      >
        <TodoAdd scope="day" period={t} placeholder="Was steht heute an?" />
        {(todos?.length ?? 0) + (overdue?.length ?? 0) > 0 && (
          <ul className="mt-1 divide-y divide-line">
            {overdue?.map((x) => <TodoItem key={x.id} todo={x} hint="überfällig" />)}
            {todos?.filter((x) => !x.done).map((x) => <TodoItem key={x.id} todo={x} />)}
            {todos?.filter((x) => x.done).map((x) => <TodoItem key={x.id} todo={x} />)}
          </ul>
        )}
        <div className="mt-3 flex gap-2 text-xs">
          <Link to="/todos?tab=week" className="flex-1 rounded-xl bg-card2 px-3 py-2 text-center">
            Woche · <b>{weekOpen ?? 0}</b> offen
          </Link>
          <Link to="/todos?tab=month" className="flex-1 rounded-xl bg-card2 px-3 py-2 text-center">
            Monat · <b>{monthOpen ?? 0}</b> offen
          </Link>
        </div>
      </Card>
    </Page>
  );
}
