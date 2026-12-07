import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { today } from './dates';
import { db } from '../db/schema';
import type { Rounding } from './grades';

export type Theme = 'system' | 'dark' | 'light';
export interface Settings { rounding: Rounding; theme: Theme; lastBackup: string | null; passMark: number }
const DEFAULTS: Settings = { rounding: 0.5, theme: 'system', lastBackup: null, passMark: 4 };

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

export function applyTheme(theme: Theme) {
  const dark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0b0b0f' : '#f4f4f7');
}
