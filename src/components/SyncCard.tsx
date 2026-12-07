import { useState } from 'react';
import { Button, Card, Input, Label } from './ui';
import { signIn, signOut, signUp, supabase, syncNow, useSyncStatus } from '../lib/sync';
import { currentSubscription, disablePush } from '../lib/push';
import { choose } from '../lib/dialog';

async function askSignOut() {
  const choice = await choose('Abmelden', 'Deine Daten bleiben in der Cloud. Die Erinnerungen werden für dieses Gerät ausgeschaltet.', [
    { label: 'Abmelden und Daten von diesem Gerät entfernen', value: 'clear' as const, variant: 'danger' },
    { label: 'Abmelden, Daten auf dem Gerät behalten', value: 'keep' as const, variant: 'secondary' },
  ]);
  if (!choice) return;
  // reminders are switched off only once sign-out can really go ahead
  await signOut(choice === 'keep', async () => {
    const sub = await currentSubscription();
    if (sub) await disablePush(sub).catch(() => {});
  });
}
import { fmt } from '../lib/dates';

const STATE_TEXT = { aus: 'nicht angemeldet', bereit: 'synchron ✅', 'läuft': 'synchronisiere …', fehler: 'Fehler ⚠️', offline: 'offline – wird später synchronisiert' };

export function SyncCard() {
  const s = useSyncStatus();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  if (!supabase) {
    return (
      <Card title="Synchronisation">
        <p className="text-sm text-muted">Nicht eingerichtet. Es fehlen VITE_SUPABASE_URL und VITE_SUPABASE_ANON_KEY (siehe README).</p>
      </Card>
    );
  }

  async function run(fn: () => Promise<unknown>) {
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

  if (!s.email) {
    return (
      <Card title="Synchronisation">
        <p className="mb-3 text-sm text-muted">Melde dich auf allen Geräten mit dem gleichen Konto an, dann werden deine Daten automatisch abgeglichen.</p>
        <div className="space-y-2">
          <Label text="E-Mail">
            <Input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Label>
          <Label text="Passwort">
            <Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </Label>
          {msg && <p className="text-sm">{msg}</p>}
          <div className="grid grid-cols-2 gap-3 pt-1">
            <Button disabled={busy || !email || !password} onClick={() => run(() => signIn(email.trim(), password))}>
              Anmelden
            </Button>
            <Button
              variant="secondary"
              disabled={busy || !email || password.length < 6}
              onClick={() =>
                run(async () => {
                  const r = await signUp(email.trim(), password);
                  setMsg(r.needsConfirmation ? '📧 Konto erstellt. Bestätige den Link in deiner E-Mail und melde dich dann hier an.' : '✅ Konto erstellt.');
                })
              }
            >
              Konto erstellen
            </Button>
          </div>
        </div>
      </Card>
    );
  }

  return (
    <Card title="Synchronisation">
      <p className="text-sm">
        Angemeldet als <b>{s.email}</b>
      </p>
      <p className="mt-1 text-sm text-muted">
        Status: {STATE_TEXT[s.state]}
        {s.lastSync && <> · zuletzt {fmt(s.lastSync, 'd. MMM, HH:mm')}</>}
      </p>
      {s.error && <p className="mt-1 text-xs text-rose-400">{s.error}</p>}
      {msg && <p className="mt-1 text-sm">{msg}</p>}
      <div className="mt-3 grid grid-cols-2 gap-3">
        <Button disabled={s.state === 'läuft'} onClick={() => syncNow()}>
          Jetzt synchronisieren
        </Button>
        <Button variant="secondary" disabled={busy} onClick={() => run(askSignOut)}>
          Abmelden
        </Button>
      </div>
    </Card>
  );
}
