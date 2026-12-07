import { useLiveQuery } from 'dexie-react-hooks';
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

export function applyTheme(theme: Theme) {
  const dark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0b0b0f' : '#f4f4f7');
}
