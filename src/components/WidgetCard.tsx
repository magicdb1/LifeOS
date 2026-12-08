import { useState } from 'react';
import { Button, Card } from './ui';
import { useSyncStatus } from '../lib/sync';
import { useSettings } from '../lib/hooks';
import { themeById } from '../lib/shop';
import { widgetScript } from '../lib/widget';
import { toast } from '../lib/toast';

/** Sets up the iPhone home screen widget (via the Scriptable app; needs sync). */
export function WidgetCard() {
  const sync = useSyncStatus();
  const { accentTheme } = useSettings();
  const [open, setOpen] = useState(false);
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
  if (!url || !key) return null;

  const copy = async () => {
    const app = window.location.href.split('#')[0];
    const script = widgetScript({ url, key, app, accent: themeById(accentTheme).dark });
    try {
      await navigator.clipboard.writeText(script);
      toast('Script kopiert. Jetzt in Scriptable einfügen.');
    } catch {
      toast('Kopieren hat nicht geklappt.');
    }
  };

  return (
    <Card
      title="Home-Bildschirm-Widget"
      action={
        <button className="text-sm text-accent" onClick={() => setOpen(!open)} aria-expanded={open}>
          {open ? 'Weniger' : 'Einrichten'}
        </button>
      }
    >
      <p className="text-sm text-muted">Habits, Todos und die nächste Prüfung direkt auf dem Home-Bildschirm.</p>
      {open && (
        <div className="mt-3 space-y-3 text-sm">
          {!sync.email && <div className="rounded-xl bg-card2 p-3">Das Widget liest deine synchronisierten Daten. Melde dich zuerst oben bei der Synchronisation an.</div>}
          <ol className="list-decimal space-y-1.5 pl-5">
            <li>Die kostenlose App <b>Scriptable</b> aus dem App Store laden.</li>
            <li>Unten auf <b>Script kopieren</b> tippen.</li>
            <li>In Scriptable <b>+</b> tippen, einfügen, oben „LifeOS“ als Namen setzen.</li>
            <li>Einmal <b>▶︎</b> ausführen und mit deinem Sync-Konto anmelden.</li>
            <li>Home-Bildschirm lange drücken → <b>+</b> → Scriptable → Widget (klein oder mittel) hinzufügen.</li>
            <li>Widget lange drücken → <b>Widget bearbeiten</b> → Script: <b>LifeOS</b>.</li>
          </ol>
          <p className="text-xs text-muted">Das Widget aktualisiert sich etwa alle 15 Minuten. Das Passwort wird nicht gespeichert, nur ein Anmelde-Token im iOS-Schlüsselbund.</p>
          <Button className="w-full" onClick={copy}>Script kopieren</Button>
        </div>
      )}
    </Card>
  );
}
