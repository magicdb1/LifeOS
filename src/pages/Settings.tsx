import { useEffect, useState } from 'react';
import { db, setSetting } from '../db/schema';
import { Button, Card, Label, Page, Segmented } from '../components/ui';
import { confirmDialog } from '../lib/dialog';
import { exportBackup, importBackup, wipeAll } from '../lib/backup';
import { useSettings, type Theme } from '../lib/hooks';
import { SyncCard } from '../components/SyncCard';
import { useSyncStatus } from '../lib/sync';
import { RemindersCard } from '../components/RemindersCard';
import { WidgetCard } from '../components/WidgetCard';
import type { Rounding } from '../lib/grades';
import { fmt } from '../lib/dates';

export default function Settings() {
  const s = useSettings();
  const sync = useSyncStatus();
  const [msg, setMsg] = useState<string | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [usage, setUsage] = useState<string | null>(null);

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted).catch(() => {});
    navigator.storage?.estimate?.().then((e) => e.usage !== undefined && setUsage(`${(e.usage / 1024).toFixed(0)} KB`)).catch(() => {});
  }, []);

  async function doExport() {
    try {
      const ok = await exportBackup();
      if (ok) setMsg('✅ Backup erstellt.');
    } catch (e) {
      setMsg(`❌ ${(e as Error).message}`);
    }
  }

  async function doImport(f?: File) {
    if (!f) return;
    if (!(await confirmDialog('Backup wiederherstellen?', 'Alle aktuellen Daten werden durch das Backup ersetzt.', 'Wiederherstellen'))) return;
    try {
      await importBackup(f);
      setMsg('✅ Backup wiederhergestellt.');
    } catch (e) {
      setMsg(`❌ ${(e as Error).message}`);
    }
  }

  async function doWipe() {
    if (!(await confirmDialog('Wirklich ALLE Daten löschen?', 'Bei aktiver Synchronisation werden sie auch auf deinen anderen Geräten gelöscht. Das kann nicht rückgängig gemacht werden. Mach vorher ein Backup, wenn du unsicher bist.', 'Alles endgültig löschen'))) return;
    await wipeAll();
    setMsg('Alle Daten gelöscht.');
  }

  return (
    <Page title="Einstellungen" back="/">
      {msg && <div className="rounded-xl bg-card2 p-3 text-sm">{msg}</div>}

      <SyncCard />

      <RemindersCard />

      <WidgetCard />

      <Card title="Darstellung">
        <Segmented<Theme> value={s.theme} onChange={(v) => setSetting('theme', v)} options={[{ value: 'system', label: 'System' }, { value: 'dark', label: 'Dunkel' }, { value: 'light', label: 'Hell' }]} />
        <label className="mt-4 flex items-start gap-3">
          <span className="min-w-0 flex-1">
            <span className="block font-medium">Einfacher Modus</span>
            <span className="block text-sm text-muted">Ohne XP, Level, Shop und Erfolgs-Meldungen. Nur Habits, Todos und Noten. Deine XP zählen im Hintergrund weiter.</span>
          </span>
          <input type="checkbox" role="switch" checked={s.simpleMode} onChange={(e) => setSetting('simpleMode', e.target.checked)} className="mt-1 h-6 w-6 shrink-0 accent-[var(--accent)]" />
        </label>
      </Card>

      <Card title="Noten">
        <Label text="Zeugnisnote runden auf">
          <Segmented<string> value={String(s.rounding)} onChange={(v) => setSetting('rounding', Number(v) as Rounding)} options={[{ value: '0.5', label: '0.5' }, { value: '0.1', label: '0.1' }, { value: '0.01', label: 'exakt' }]} />
        </Label>
      </Card>

      <Card title="Speicher">
        <p className="text-sm text-muted">
          Dauerhafter Speicher: <b className="text-fg">{persisted === null ? 'unbekannt' : persisted ? 'aktiv ✅' : 'nicht garantiert'}</b>
          {usage && <> · belegt: {usage}</>}
        </p>
        {persisted === false && <p className="mt-1 text-xs text-muted">Tipp: Füge die App zum Home-Bildschirm hinzu, dann löscht iOS die Daten nicht automatisch.</p>}
      </Card>

      <details open={!sync.email} className="group rounded-2xl bg-card p-4">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2">
          <h2 className="text-[17px] font-semibold">Backup</h2>
          <span className="text-sm text-muted">
            {s.lastBackup ? fmt(s.lastBackup, 'd. MMM yyyy') : 'noch nie'} <span className="inline-block transition group-open:rotate-90">›</span>
          </span>
        </summary>
        <p className="mb-3 mt-3 text-sm text-muted">
          Zusätzlich zur Synchronisation kannst du ein Backup als Datei speichern, z.B. in iCloud Drive über „In Dateien sichern“. Es schützt auch vor versehentlichem Löschen, das sonst auf alle Geräte übertragen wird.
          <br />
          Letztes Backup: <b className="text-fg">{s.lastBackup ? fmt(s.lastBackup, 'd. MMM yyyy, HH:mm') : 'noch nie'}</b>
        </p>
        <div className="grid grid-cols-2 gap-3">
          <Button onClick={doExport}>Backup erstellen</Button>
          <label className="cursor-pointer rounded-xl border border-line bg-card2 px-4 py-2.5 text-center text-sm active:scale-95">
            Wiederherstellen
            <input type="file" accept="application/json,.json" className="hidden" onChange={(e) => { doImport(e.target.files?.[0]); e.target.value = ''; }} />
          </label>
        </div>
      </details>

      <Card title="Gefahrenzone">
        <Button variant="danger" className="w-full" onClick={doWipe}>Alle Daten löschen</Button>
      </Card>

      <p className="text-center text-xs text-muted">LifeOS · DB v{db.verno}</p>
    </Page>
  );
}
