import { useEffect, useState } from 'react';
import { Button, Card, Input } from './ui';
import { useSyncStatus, supabase } from '../lib/sync';
import { DEFAULT_TIMES, currentSubscription, disablePush, enablePush, isIOS, isStandalone, loadTimes, pushSupported, sendTestPush, updateTimes, type ReminderTimes } from '../lib/push';

const ROWS: { key: keyof ReminderTimes; label: string; hint: string }[] = [
  { key: 'habit_time', label: '🌱 Habits', hint: 'wenn noch Habits offen sind' },
  { key: 'exam_time', label: '📝 Prüfung morgen', hint: 'am Abend vor einer Prüfung' },
  { key: 'todo_time', label: '📋 Todos am Morgen', hint: 'offene Todos von heute' },
  { key: 'review_time', label: '📊 Rückblick', hint: 'sonntags die Woche, am 1. den Monat' },
];

export function RemindersCard() {
  const sync = useSyncStatus();
  const [sub, setSub] = useState<PushSubscription | null | undefined>(undefined);
  const [times, setTimes] = useState<ReminderTimes>(DEFAULT_TIMES);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  // checked again when the account changes (sign-out switches reminders off for this device)
  useEffect(() => {
    let alive = true;
    currentSubscription().then(async (s) => {
      if (!alive) return;
      setSub(s);
      if (s && supabase && sync.email) {
        const t = await loadTimes(s).catch(() => null);
        if (alive && t) setTimes({ ...DEFAULT_TIMES, ...t });
      }
    });
    return () => {
      alive = false;
    };
  }, [sync.email]);

  if (!supabase) return null;

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
    } catch (e) {
      setMsg(`❌ ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  async function change(key: keyof ReminderTimes, value: string | null) {
    const next = { ...times, [key]: value };
    setTimes(next);
    if (sub) await run(() => updateTimes(sub, next));
  }

  let body: React.ReactNode;
  if (!sync.email) {
    body = <p className="text-sm text-muted">Melde dich zuerst oben bei der Synchronisation an. Die Erinnerungen werden aus deinen synchronisierten Daten berechnet.</p>;
  } else if (isIOS() && !isStandalone()) {
    body = <p className="text-sm text-muted">Auf dem iPhone gehen Mitteilungen nur in der installierten App: In Safari auf Teilen → „Zum Home-Bildschirm“ tippen und LifeOS dann über das Icon öffnen.</p>;
  } else if (!pushSupported()) {
    body = <p className="text-sm text-muted">Dieser Browser unterstützt keine Push-Mitteilungen.</p>;
  } else if (typeof Notification !== 'undefined' && Notification.permission === 'denied') {
    body = <p className="text-sm text-muted">Mitteilungen sind blockiert. Erlaube sie unter iPhone-Einstellungen → Mitteilungen → LifeOS (bzw. in den Website-Einstellungen des Browsers).</p>;
  } else if (sub === undefined) {
    body = <p className="text-sm text-muted">Lade …</p>;
  } else if (!sub) {
    body = (
      <>
        <p className="mb-3 text-sm text-muted">Erhalte z.B. um 21:00 eine Mitteilung, wenn Habits noch offen sind, oder am Abend vor einer Prüfung.</p>
        <Button className="w-full" disabled={busy} onClick={() => run(async () => setSub(await enablePush(times)))}>
          🔔 Erinnerungen aktivieren
        </Button>
      </>
    );
  } else {
    body = (
      <>
        <ul className="-my-1 divide-y divide-line">
          {ROWS.map((r) => {
            const on = !!times[r.key];
            return (
              <li key={r.key} className="flex items-center gap-3 py-2.5">
                <input
                  type="checkbox"
                  checked={on}
                  onChange={(e) => change(r.key, e.target.checked ? DEFAULT_TIMES[r.key] : null)}
                  className="h-5 w-5 shrink-0 accent-[var(--accent)]"
                  aria-label={r.label}
                />
                <div className="min-w-0 flex-1">
                  <div className={on ? '' : 'text-muted'}>{r.label}</div>
                  <div className="text-xs text-muted">{r.hint}</div>
                </div>
                <Input type="time" value={times[r.key] ?? ''} disabled={!on} onChange={(e) => e.target.value && change(r.key, e.target.value)} className="!w-28 !py-1.5 text-center" />
              </li>
            );
          })}
        </ul>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const r = await sendTestPush();
                setMsg(r.devices ? `📨 Test an ${r.devices} ${r.devices === 1 ? 'Gerät' : 'Geräte'} gesendet` : 'Kein Gerät gefunden.');
              })
            }
          >
            Test senden
          </Button>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() =>
              run(async () => {
                await disablePush(sub);
                setSub(null);
              })
            }
          >
            Deaktivieren
          </Button>
        </div>
        <p className="mt-2 text-xs text-muted">Die Zeiten gelten für dieses Gerät. Mitteilungen kommen bis zu 15 Minuten nach der gewählten Zeit.</p>
      </>
    );
  }

  return (
    <Card title="Erinnerungen">
      {body}
      {msg && <p className="mt-2 text-sm">{msg}</p>}
    </Card>
  );
}
