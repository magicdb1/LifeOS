import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { addDays, differenceInDays } from 'date-fns';
import { db, setSetting, type Habit } from '../db/schema';
import { Card, Empty, IconButton, Page, ProgressRing, Sheet, SkeletonRows, SwipeRow, haptic } from '../components/ui';
import { TodoAdd, TodoItem } from '../components/TodoParts';
import { ExamsCard } from '../components/Exams';
import { Onboarding } from '../components/Onboarding';
import { PAUSE_LABEL, PauseSheet } from '../components/PauseSheet';
import { currentKey, useOverdue, useTodos } from '../lib/todos';
import { toggleCheck, useActiveHabits, useChecks } from '../lib/habits';
import { fmt, iso, streaks } from '../lib/dates';
import { defaultRecapMonth } from '../lib/insights';
import { avatarById } from '../lib/shop';
import { toast } from '../lib/toast';
import { pauseOn, streakAtRisk } from '../../supabase/functions/reminders/logic';
import { useSettings, useToday } from '../lib/hooks';
import { useSyncStatus } from '../lib/sync';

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
  const { avatar: avatarId } = useSettings();
  const [params, setParams] = useSearchParams();
  const quickCheck = params.get('check') === 'habits'; // opened from the 21:00 reminder
  const closeQuick = () => setParams({}, { replace: true });
  const [pausing, setPausing] = useState<Habit | null>(null);

  const isDone = (h: Habit) => !!checks?.get(h.id)?.has(t);
  // habits on vacation / sick today are not due (still tickable)
  const due = habits?.filter((h) => isDone(h) || !pauseOn(h.pauses, t));
  const habitsDone = due?.filter(isDone).length ?? 0;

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
      <Banner />

      {due && todos && (
        <Summary habits={[habitsDone, due.length]} todos={[todos.filter((x) => x.done).length, todos.length]} />
      )}

      <Card title="Habits" action={due && due.length > 0 && <span className="text-sm tabular-nums text-muted">{habitsDone}/{due.length}</span>}>
        {!habits || !checks ? (
          <SkeletonRows rows={3} />
        ) : habits.length === 0 ? (
          <Empty icon="🌱" text="Noch keine Habits.">
            <Link to="/habits" className="text-sm text-accent">Habits anlegen →</Link>
          </Empty>
        ) : (
          <ul className="space-y-2">
            {habits.map((h) => (
              <HabitRow key={h.id} habit={h} dates={checks.get(h.id)} today={t} onPause={() => setPausing(h)} />
            ))}
          </ul>
        )}
        {habits && habits.length > 0 && <p className="mt-2 text-center text-xs text-muted">Kreis tippen zum Abhaken · nach links wischen für eine Pause</p>}
      </Card>

      <ExamsCard withinDays={14} hideWhenEmpty />

      <Card title="Todos" action={todos && todos.length > 0 && <span className="text-sm tabular-nums text-muted">{todos.filter((x) => x.done).length}/{todos.length}</span>}>
        <TodoAdd scope="day" period={t} placeholder="Was steht heute an?" />
        {!todos ? (
          <div className="mt-2"><SkeletonRows rows={2} className="h-10" /></div>
        ) : (
          todos.length + (overdue?.length ?? 0) > 0 && (
            <ul className="mt-1 divide-y divide-line">
              {overdue?.map((x) => <TodoItem key={x.id} todo={x} hint="überfällig" />)}
              {todos.filter((x) => !x.done).map((x) => <TodoItem key={x.id} todo={x} />)}
              {todos.filter((x) => x.done).map((x) => <TodoItem key={x.id} todo={x} />)}
            </ul>
          )
        )}
        {weekOpen || monthOpen ? (
          <Link to={weekOpen ? '/todos?tab=week' : '/todos?tab=month'} className="mt-3 block text-sm text-muted">
            Ausserdem offen: {[weekOpen ? `${weekOpen} diese Woche` : '', monthOpen ? `${monthOpen} diesen Monat` : ''].filter(Boolean).join(' · ')} <span className="text-accent">›</span>
          </Link>
        ) : null}
      </Card>

      <PauseSheet key={pausing?.id ?? ''} open={!!pausing} habit={pausing ?? undefined} initialReason="krank" onClose={() => setPausing(null)} />

      <Sheet open={quickCheck && !!due?.length} onClose={closeQuick} title={habitsDone >= (due?.length ?? 0) ? 'Alles erledigt 🎉' : 'Noch offen heute'}>
        <div className="grid gap-2">
          {due?.map((h) => {
            const checked = isDone(h);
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

      <Onboarding />
    </Page>
  );
}

/** One ring for the whole day: habits due plus today's todos. */
function Summary({ habits: [hd, ht], todos: [td, tt] }: { habits: [number, number]; todos: [number, number] }) {
  const total = ht + tt;
  if (!total) return null;
  const done = hd + td;
  const all = done === total;
  return (
    <section className="flex items-center gap-4 rounded-2xl bg-card p-4">
      <ProgressRing value={done / total}>
        <span className="text-sm font-bold tabular-nums">{Math.round((done / total) * 100)}%</span>
      </ProgressRing>
      <div className="min-w-0">
        <div className="text-lg font-semibold">{all ? 'Alles erledigt 🎉' : `${done} von ${total} erledigt`}</div>
        <div className="text-sm tabular-nums text-muted">
          {[ht ? `Habits ${hd}/${ht}` : '', tt ? `Todos ${td}/${tt}` : ''].filter(Boolean).join(' · ')}
        </div>
      </div>
    </section>
  );
}

function HabitRow({ habit: h, dates, today: t, onPause }: { habit: Habit; dates: Set<string> | undefined; today: string; onPause: () => void }) {
  const [pop, setPop] = useState(false);
  const checked = !!dates?.has(t);
  const streak = dates ? streaks(dates, new Date(), h).current : 0;
  const pause = pauseOn(h.pauses, t);
  // leaving it undone today would end the streak: no rest day, freeze or pause left
  const risk = dates ? streakAtRisk(dates, t, h) > 0 : false;
  const toggle = () => {
    haptic();
    setPop(!checked);
    toggleCheck(h.id, t);
  };

  return (
    <li>
      <SwipeRow
        className="rounded-xl"
        right={{ label: checked ? '↺ Offen' : '✓ Erledigt', className: 'bg-accent text-black', run: toggle }}
        left={{ label: '🤒 Pause', className: 'bg-sky-600 text-white', run: onPause }}
      >
        <div className="flex items-center gap-3 rounded-xl bg-card2 py-1.5 pl-3 pr-1.5">
          <Link to={`/habits/${h.id}`} className="flex min-w-0 flex-1 items-center gap-3 py-1.5">
            <span className="text-2xl">{h.emoji}</span>
            <span className={`truncate font-medium ${checked ? 'text-muted line-through' : ''}`}>{h.name}</span>
          </Link>
          {pause && !checked ? (
            <span className="text-xs text-muted">{PAUSE_LABEL[pause.reason]}</span>
          ) : risk && !checked ? (
            <button
              className="rounded-full bg-orange-500/15 px-2.5 py-1 text-sm font-semibold tabular-nums text-orange-400"
              onClick={() => toast(`🔥 Deine Serie von ${streak} ist in Gefahr: heute nicht erledigt = Serie weg (kein Ruhetag oder Freeze mehr übrig).`, { ms: 6000 })}
              aria-label={`Serie ${streak}, in Gefahr`}
            >
              🔥 {streak}
            </button>
          ) : (
            streak > 0 && <span className="text-sm tabular-nums text-muted" aria-label={`Serie ${streak}`}>🔥 {streak}</span>
          )}
          <button
            onClick={toggle}
            aria-label={checked ? `${h.name}: als offen markieren` : `${h.name}: erledigt`}
            className="grid h-11 w-11 shrink-0 place-items-center"
          >
            <span
              className={`grid h-8 w-8 place-items-center rounded-full border-2 text-sm font-bold ${checked && pop ? 'animate-pop' : ''}`}
              style={{ borderColor: h.color, background: checked ? h.color : 'transparent', color: '#000' }}
            >
              {checked ? '✓' : ''}
            </span>
          </button>
        </div>
      </SwipeRow>
    </li>
  );
}

/**
 * At most one notice at the top: last month's recap (first week of a month, until opened or
 * closed), otherwise a backup reminder (no sync, last backup ≥ 7 days ago; can be put off 3 days).
 */
function Banner() {
  const { lastBackup, backupSnooze } = useSettings();
  const sync = useSyncStatus();
  const seen = useLiveQuery(async () => (await db.settings.get('recapSeen'))?.value ?? null, []);
  const hasData = useLiveQuery(async () => (await db.habits.count()) + (await db.todos.count()) + (await db.grades.count()) > 0, []);
  const month = defaultRecapMonth();
  const now = new Date();

  if (seen !== undefined && seen !== month && now.getDate() <= 7) {
    return (
      <div className="flex items-center rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-900 text-white">
        <Link to={`/recap?month=${month}`} className="flex-1 p-3 active:opacity-80">
          <span className="font-semibold">Dein {fmt(`${month}-01`, 'MMMM')}-Recap ist da</span> <span className="text-sm text-white/80">Ansehen ›</span>
        </Link>
        <button className="px-4 py-3 text-white/70" aria-label="Schliessen" onClick={() => setSetting('recapSeen', month)}>✕</button>
      </div>
    );
  }

  const backupDays = lastBackup ? differenceInDays(now, new Date(lastBackup)) : null;
  const snoozed = !!backupSnooze && backupSnooze > iso(now);
  if (hasData && !sync.email && !snoozed && (backupDays === null || backupDays >= 7)) {
    return (
      <div className="flex items-center rounded-2xl border border-amber-500/30 bg-amber-500/10 text-sm text-amber-300">
        <Link to="/settings" className="flex-1 p-3">
          {backupDays === null ? 'Noch kein Backup gemacht.' : `Letztes Backup vor ${backupDays} Tagen.`} Jetzt sichern ›
        </Link>
        <button className="px-4 py-3 opacity-70" aria-label="Später erinnern" onClick={() => setSetting('backupSnooze', iso(addDays(now, 3)))}>✕</button>
      </div>
    );
  }
  return null;
}
