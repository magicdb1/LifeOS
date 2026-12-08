import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { today } from './dates';
import { db } from '../db/schema';
import type { Rounding } from './grades';
import { themeById } from './shop';

export type Theme = 'system' | 'dark' | 'light';
/** `accentTheme` / `avatar` / `frame`: ids of items from the XP shop (see lib/shop.ts). */
export interface Settings { rounding: Rounding; theme: Theme; lastBackup: string | null; passMark: number; accentTheme: string | null; avatar: string | null; frame: string | null;
  /** Einfacher Modus: no XP, levels, shop or badge toasts, just habits and todos. */
  simpleMode: boolean;
  /** First-start setup done (or skipped). */
  onboarded: boolean;
  /** Backup reminder hidden until this day (YYYY-MM-DD). */
  backupSnooze: string | null }
const DEFAULTS: Settings = { rounding: 0.5, theme: 'system', lastBackup: null, passMark: 4, accentTheme: null, avatar: null, frame: null, simpleMode: false, onboarded: false, backupSnooze: null };

export function useSettings(): Settings {
  const rows = useLiveQuery(() => db.settings.toArray(), []);
  const s = { ...DEFAULTS };
  for (const r of rows ?? []) (s as Record<string, unknown>)[r.key] = r.value;
  return s;
}

/** Today's date (YYYY-MM-DD) that updates after midnight, also when the app comes back from the background. */
export function useToday() {
  const [day, setDay] = useState(today);
  useEffect(() => {
    const check = () => setDay(today());
    const timer = setInterval(check, 60_000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
  return day;
}

/** Light/dark mode plus the accent colour bought in the XP shop (none = the stylesheet's green). */
export function applyTheme(theme: Theme, accentTheme: string | null = null) {
  const dark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  const accent = accentTheme ? themeById(accentTheme) : null;
  if (accent && accent.cost > 0) document.documentElement.style.setProperty('--accent', dark ? accent.dark : accent.light);
  else document.documentElement.style.removeProperty('--accent');
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0b0b0f' : '#f4f4f7');
}
