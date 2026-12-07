import { useLiveQuery } from 'dexie-react-hooks';
import { db, setSetting, type Habit, type Purchase } from '../db/schema';
import { streaks, today } from './dates';
import { MAX_FREEZES } from '../../supabase/functions/reminders/logic';

/** Spend XP: freezes, accent colour themes and profile avatars. The level never goes down by spending. */
export const FREEZE_COST = 400;

export interface Theme { id: string; name: string; dark: string; light: string; cost: number; level: number }
export const THEMES: Theme[] = [
  { id: 'theme-standard', name: 'Standard', dark: '#39d353', light: '#1f9d3a', cost: 0, level: 1 },
  { id: 'theme-ozean', name: 'Ozean', dark: '#58a6ff', light: '#1f6feb', cost: 300, level: 3 },
  { id: 'theme-sakura', name: 'Sakura', dark: '#f778ba', light: '#c93c8a', cost: 400, level: 5 },
  { id: 'theme-sonne', name: 'Sonne', dark: '#e3b341', light: '#a37a00', cost: 600, level: 8 },
  { id: 'theme-lavendel', name: 'Lavendel', dark: '#d2a8ff', light: '#8250df', cost: 600, level: 8 },
  { id: 'theme-feuer', name: 'Feuer', dark: '#ff7b72', light: '#cf222e', cost: 900, level: 12 },
  { id: 'theme-tuerkis', name: 'Türkis', dark: '#2dd4bf', light: '#0f8a7a', cost: 1200, level: 15 },
  { id: 'theme-gold', name: 'Gold', dark: '#ffd700', light: '#9a7b00', cost: 3000, level: 25 },
];

export interface Avatar { id: string; emoji: string; name: string; cost: number; level: number }
export const AVATARS: Avatar[] = [
  { id: 'avatar-smile', emoji: '🙂', name: 'Smiley', cost: 0, level: 1 },
  { id: 'avatar-fox', emoji: '🦊', name: 'Fuchs', cost: 150, level: 2 },
  { id: 'avatar-panda', emoji: '🐼', name: 'Panda', cost: 150, level: 2 },
  { id: 'avatar-wolf', emoji: '🐺', name: 'Wolf', cost: 300, level: 4 },
  { id: 'avatar-lion', emoji: '🦁', name: 'Löwe', cost: 400, level: 6 },
  { id: 'avatar-robot', emoji: '🤖', name: 'Roboter', cost: 500, level: 7 },
  { id: 'avatar-alien', emoji: '👾', name: 'Alien', cost: 500, level: 7 },
  { id: 'avatar-dragon', emoji: '🐉', name: 'Drache', cost: 800, level: 10 },
  { id: 'avatar-unicorn', emoji: '🦄', name: 'Einhorn', cost: 1000, level: 15 },
  { id: 'avatar-crown', emoji: '👑', name: 'Krone', cost: 3000, level: 30 },
];

/** Item ids bought so far (free items are always owned), live. */
export function useOwned() {
  return useLiveQuery(async () => {
    const owned = new Set<string>([...THEMES, ...AVATARS].filter((i) => i.cost === 0).map((i) => i.id));
    for (const p of await db.purchases.toArray()) owned.add(p.item);
    return owned;
  }, []);
}

export const freezesHeld = (habit: Habit, dates: Set<string>) => streaks(dates, new Date(), habit).freezes;

/** A habit can get a freeze while it holds fewer than MAX_FREEZES. */
export async function canBuyFreeze(habit: Habit) {
  const rows = await db.habitChecks.where('habitId').equals(habit.id).toArray();
  return freezesHeld(habit, new Set(rows.map((r) => r.date))) < MAX_FREEZES;
}

/** Records the purchase (and for a freeze the bought day on the habit) in one transaction. */
export async function buy(item: { id: string; cost: number }, balance: number, habit?: Habit) {
  if (item.cost > balance) throw new Error('Zu wenig XP');
  const t = today();
  await db.transaction('rw', db.purchases, db.habits, async () => {
    if (habit) {
      const fresh = await db.habits.get(habit.id);
      if (!fresh) throw new Error('Habit nicht gefunden');
      await db.habits.update(habit.id, { boughtFreezes: [...(fresh.boughtFreezes ?? []), t] });
    } else if (await db.purchases.where('item').equals(item.id).count()) return; // already owned
    await db.purchases.add({ item: item.id, cost: item.cost, at: new Date().toISOString(), habitId: habit?.id } as Purchase);
  });
}

export const equipTheme = (id: string) => setSetting('accentTheme', id);
export const equipAvatar = (id: string) => setSetting('avatar', id);
export const themeById = (id: string | null | undefined) => THEMES.find((t) => t.id === id) ?? THEMES[0];
export const avatarById = (id: string | null | undefined) => AVATARS.find((a) => a.id === id) ?? AVATARS[0];
