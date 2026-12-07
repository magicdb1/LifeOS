import { Link, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { differenceInDays } from 'date-fns';
import { db } from '../db/schema';
import { Card, Empty, IconButton, Page, Sheet, haptic } from '../components/ui';
import { TodoAdd, TodoItem } from '../components/TodoParts';
import { ExamsCard } from '../components/Exams';
import { currentKey, useOverdue, useTodos } from '../lib/todos';
import { toggleCheck, useActiveHabits, useChecks } from '../lib/habits';
import { fmt, streaks } from '../lib/dates';
import { LevelBar } from '../components/LevelBar';
import { defaultRecapMonth } from '../lib/insights';
import { PAUSE_LABEL } from '../components/PauseSheet';
import { avatarById } from '../lib/shop';
import { pauseOn, streakAtRisk } from '../../supabase/functions/reminders/logic';
import { useSettings, useToday } from '../lib/hooks';
import { useSyncStatus } from '../lib/sync';
import { useState } from 'react';

function greeting() {
  const h = new Date().getHours();
  return h < 11 ? 'Guten Morgen' : h < 18 ? 'Hallo' : 'Guten Abend';
}

export default function Today() {
  const t = useToday(); // updates after midnight
  const habits = useActiveHabits();
  const checks = useChecks();
  const todos = useTodos('day', t);
  const overdue = useOverdue('day', t);
  const weekOpen = useLiveQuery(() => db.todos.where('[scope+period]').equals(['week', currentKey('week')]).filter((x) => !x.done).count(), [t]);
  const monthOpen = useLiveQuery(() => db.todos.where('[scope+period]').equals(['month', currentKey('month')]).filter((x) => !x.done).count(), [t]);
  const hasData = useLiveQuery(async () => (await db.habits.count()) + (await db.todos.count()) + (await db.grades.count()) > 0, []);
  const { lastBackup, avatar: avatarId } = useSettings();
  const sync = useSyncStatus();
  const [popped, setPopped] = useState<string | null>(null);
  const [params, setParams] = useSearchParams();
  const quickCheck = params.get('check') === 'habits'; // opened from the 21:00 reminder
  const closeQuick = () => setParams({}, { replace: true });

  const backupDays = lastBackup ? differenceInDays(new Date(), new Date(lastBackup)) : null;
  const needsBackup = hasData && !sync.email && (backupDays === null || backupDays >= 7);
  const done = habits?.filter((h) => checks?.get(h.id)?.has(t)).length ?? 0;
  // habits on vacation / sick today are not due (still tickable)
  const due = habits?.filter((h) => checks?.get(h.id)?.has(t) || !pauseOn(h.pauses, t));
  const atRisk = habits?.filter((h) => { const set = checks?.get(h.id); return !!set && streakAtRisk(set, t, h) > 0; }).length ?? 0;

  return (
    <Page
      title={greeting()}
      subtitle={fmt(new Date(), 'EEEE, d. MMMM')}
      action={
        <div className="flex items-center gap-2">
          <Link to="/profil">
            <IconButton aria-label="Profil">{avatarById(avatarId).emoji}</IconButton>
          </Link>
          <Link to="/settings">
            <IconButton aria-label="Einstellungen">⚙︎</IconButton>
          </Link>
        </div>
      }
    >
      <LevelBar />
      <RecapBanner />
      {needsBackup && (
        <Link to="/settings" className="block rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-300">
          💾 {backupDays === null ? 'Du hast noch kein Backup gemacht.' : `Letztes Backup vor ${backupDays} Tagen.`} Jetzt sichern →
        </Link>
      )}

      <Card title="🌱 Habits" action={habits && habits.length > 0 && <span className="text-sm tabular-nums text-muted">{done}/{due!.length}</span>}>
        {habits && habits.length === 0 ? (
          <Empty icon="🌱" text="Noch keine Habits.">
            <Link to="/habits" className="text-sm text-accent">Habits anlegen →</Link>
          </Empty>
        ) : (
          <>
          {atRisk > 0 && (
            <p className="mb-2 rounded-xl bg-orange-500/10 px-3 py-2 text-sm text-orange-400">
              ⚠️ {atRisk === 1 ? '1 Serie ist' : `${atRisk} Serien sind`} in Gefahr: heute nicht erledigt = Serie weg (kein Ruhetag oder Freeze mehr übrig).
            </p>
          )}
          <ul className="space-y-2">
              {habits?.map((h) => {
                const set = checks?.get(h.id);
                const checked = !!set?.has(t);
                const st = set ? streaks(set, new Date(), h) : null;
                const s = st?.current ?? 0;
                const pause = pauseOn(h.pauses, t);
                // leaving it undone today would end the streak: no rest day, freeze or pause left
                const risk = set ? streakAtRisk(set, t, h) : 0;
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
                      {pause && !checked ? (
                        <span className="text-xs text-muted">{PAUSE_LABEL[pause.reason]}</span>
                      ) : (
                        s > 0 && (
                          <span className={`text-xs tabular-nums ${risk ? 'rounded-full bg-orange-500/15 px-2 py-0.5 font-semibold text-orange-400' : 'text-muted'}`} title={risk ? 'Heute nicht erledigt = Serie weg' : undefined}>
                            {risk ? '⚠️ ' : ''}🔥{s}{st!.freezes > 0 && ` ❄️${st!.freezes}`}
                          </span>
                        )
                      )}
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
        title="📋 Todos heute"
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
        {weekOpen || monthOpen ? (
          <Link to={weekOpen ? '/todos?tab=week' : '/todos?tab=month'} className="mt-3 block text-sm text-muted">
            Ausserdem offen: {[weekOpen ? `${weekOpen} diese Woche` : '', monthOpen ? `${monthOpen} diesen Monat` : ''].filter(Boolean).join(' · ')} <span className="text-accent">›</span>
          </Link>
        ) : null}
      </Card>
      <Sheet open={quickCheck && !!due?.length} onClose={closeQuick} title={done >= (due?.length ?? 0) ? '🎉 Alles erledigt!' : 'Noch offen heute'}>
        <div className="grid gap-2">
          {due?.map((h) => {
            const checked = !!checks?.get(h.id)?.has(t);
            return (
              <button
                key={h.id}
                onClick={() => {
                  haptic();
                  toggleCheck(h.id, t);
                }}
                className={`flex items-center gap-3 rounded-2xl p-4 text-left text-lg active:scale-[0.98] ${checked ? 'bg-card2 text-muted' : 'bg-card2'}`}
              >
                <span className="text-2xl">{h.emoji}</span>
                <span className={`flex-1 font-medium ${checked ? 'line-through' : ''}`}>{h.name}</span>
                <span className="grid h-9 w-9 place-items-center rounded-full border-2 font-bold text-black" style={{ borderColor: h.color, background: checked ? h.color : 'transparent' }}>
                  {checked ? '✓' : ''}
                </span>
              </button>
            );
          })}
        </div>
      </Sheet>
    </Page>
  );
}

/** In the first week of a month: last month's recap is ready (until it was opened). */
function RecapBanner() {
  const seen = useLiveQuery(async () => (await db.settings.get('recapSeen'))?.value ?? null, []);
  const month = defaultRecapMonth();
  if (seen === undefined || seen === month || new Date().getDate() > 7) return null;
  return (
    <Link to={`/recap?month=${month}`} className="block rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-900 p-3 text-white active:scale-[0.99]">
      <span className="font-semibold">🎬 Dein {fmt(`${month}-01`, 'MMMM')}-Recap ist da!</span> <span className="text-sm text-white/80">Ansehen ›</span>
    </Link>
  );
}
