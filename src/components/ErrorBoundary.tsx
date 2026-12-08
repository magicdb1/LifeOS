import { Component, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { exportBackup } from '../lib/backup';
import { Button } from './ui';

interface Props { children: ReactNode; pathname: string }
interface State { error: Error | null; at: string | null }

const RELOAD_KEY = 'lifeos.chunkReload';

/** A page part that failed to download (e.g. after an update): one automatic reload fixes it. */
const isChunkError = (e: Error) => /dynamically imported module|Importing a module script failed|Failed to fetch dynamically|ChunkLoadError/i.test(e.message);

/**
 * Shows a recovery screen instead of a blank app when a page crashes, with a way to save
 * the data first. Going to another page tries again.
 */
class Boundary extends Component<Props, State> {
  state: State = { error: null, at: null };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    if (state.error && state.at !== null && state.at !== props.pathname) return { error: null, at: null };
    if (state.error && state.at === null) return { at: props.pathname };
    return null;
  }

  componentDidCatch(error: Error) {
    console.error('Seite abgestürzt', error);
    if (isChunkError(error)) {
      const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0);
      if (Date.now() - last > 30_000) {
        sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
        window.location.reload();
      }
    }
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="mx-auto max-w-xl px-4 pb-8 pt-safe">
        <div className="mt-10 space-y-4 rounded-2xl bg-card p-5 text-center">
          <div className="text-5xl" aria-hidden>🛠️</div>
          <h1 className="text-xl font-bold">Hier ist etwas schiefgelaufen</h1>
          <p className="text-sm text-muted">
            Deine Daten sind sicher auf dem Gerät gespeichert. Lade die App neu oder sichere zur Vorsicht zuerst ein Backup.
          </p>
          <pre className="max-h-32 overflow-auto rounded-xl bg-card2 p-3 text-left text-xs text-muted whitespace-pre-wrap">{error.message}</pre>
          <div className="flex flex-col gap-2">
            <Button onClick={() => window.location.reload()}>Neu laden</Button>
            <Button variant="secondary" onClick={() => exportBackup().catch((e) => alert(`Backup fehlgeschlagen: ${(e as Error).message}`))}>
              Backup erstellen
            </Button>
            <Button variant="ghost" onClick={() => (window.location.hash = '#/')}>Zur Startseite</Button>
          </div>
        </div>
      </div>
    );
  }
}

export function ErrorBoundary({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  return <Boundary pathname={pathname}>{children}</Boundary>;
}
