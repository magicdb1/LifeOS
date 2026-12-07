import { useLiveQuery } from 'dexie-react-hooks';
import { db, setSetting, type Habit, type Purchase } from '../db/schema';
import { addDays, parseISO } from 'date-fns';
import { iso, streaks, today } from './dates';
import { MAX_FREEZES } from '../../supabase/functions/reminders/logic';

/** Spend XP: freezes, shields, boosters, colours, avatars and frames. The level never goes down by spending. */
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
    const owned = new Set<string>([...THEMES, ...AVATARS, ...FRAMES].filter((i) => i.cost === 0).map((i) => i.id));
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

// ---------- one-off items: shield and booster ----------

/** 🛡️ Protects one habit for 7 days from today on (stored as a pause with reason 'schild'). */
export const SHIELD = { id: 'shield', cost: 600, level: 8, days: 7 };
/** ⚡ Habit and todo XP count double on 3 days from the day it is bought. */
export const BOOSTER = { id: 'booster', cost: 150, level: 5, days: 3 };

const plus = (d: string, n: number) => iso(addDays(parseISO(d), n));

/** The shield protecting a habit on `d`, if any. */
export const shieldOn = (habit: Pick<Habit, 'pauses'>, d = today()) => habit.pauses?.find((p) => p.reason === 'schild' && p.from <= d && d <= p.to);

/** Every day a bought XP booster ran. */
export function boostDaysOf(purchases: Purchase[]) {
  const days = new Set<string>();
  for (const p of purchases) if (p.item === BOOSTER.id) for (let i = 0; i < BOOSTER.days; i++) days.add(plus(iso(new Date(p.at)), i));
  return days;
}

/** The last day of the booster running today, or null. */
export async function boosterUntil() {
  const days = boostDaysOf(await db.purchases.where('item').equals(BOOSTER.id).toArray());
  let d = today();
  if (!days.has(d)) return null;
  while (days.has(plus(d, 1))) d = plus(d, 1);
  return d;
}

/**
 * Records the purchase in one transaction: a freeze adds a bought day to the habit, a shield a
 * 7-day 'schild' pause; colours, avatars and frames are bought once.
 */
export async function buy(item: { id: string; cost: number }, balance: number, habit?: Habit) {
  if (item.cost > balance) throw new Error('Zu wenig XP');
  const t = today();
  await db.transaction('rw', db.purchases, db.habits, async () => {
    if (item.id === 'freeze' || item.id === SHIELD.id) {
      const fresh = habit && (await db.habits.get(habit.id));
      if (!fresh) throw new Error('Habit nicht gefunden');
      if (item.id === 'freeze') await db.habits.update(fresh.id, { boughtFreezes: [...(fresh.boughtFreezes ?? []), t] });
      else {
        if (shieldOn(fresh, t)) throw new Error('Für dieses Habit läuft schon ein Schild');
        await db.habits.update(fresh.id, { pauses: [...(fresh.pauses ?? []), { from: t, to: plus(t, SHIELD.days - 1), reason: 'schild' as const }] });
      }
    } else if (item.id === BOOSTER.id) {
      if (boostDaysOf(await db.purchases.where('item').equals(BOOSTER.id).toArray()).has(t)) throw new Error('Es läuft schon ein Booster');
    } else if (await db.purchases.where('item').equals(item.id).count()) return; // already owned
    await db.purchases.add({ item: item.id, cost: item.cost, at: new Date().toISOString(), habitId: habit?.id } as Purchase);
  });
}

// ---------- profile frames ----------

export interface Frame { id: string; name: string; background: string; cost: number; level: number }
export const FRAMES: Frame[] = [
  { id: 'frame-none', name: 'Standard', background: 'var(--accent)', cost: 0, level: 1 },
  { id: 'frame-silber', name: 'Silber', background: 'linear-gradient(135deg, #f5f5f5, #9ca3af, #e5e7eb, #6b7280)', cost: 250, level: 4 },
  { id: 'frame-gold', name: 'Gold', background: 'linear-gradient(135deg, #fff3b0, #e3b341, #b7791f, #ffd700)', cost: 800, level: 10 },
  { id: 'frame-regenbogen', name: 'Regenbogen', background: 'conic-gradient(#ff7b72, #ffa657, #e3b341, #39d353, #58a6ff, #d2a8ff, #f778ba, #ff7b72)', cost: 1500, level: 15 },
  { id: 'frame-feuer', name: 'Feuer', background: 'conic-gradient(#7c2d12, #ea580c, #facc15, #ea580c, #b91c1c, #7c2d12)', cost: 2500, level: 20 },
];
export const equipFrame = (id: string) => setSetting('frame', id);
export const frameById = (id: string | null | undefined) => FRAMES.find((f) => f.id === id) ?? FRAMES[0];

export const equipTheme = (id: string) => setSetting('accentTheme', id);
export const equipAvatar = (id: string) => setSetting('avatar', id);
export const themeById = (id: string | null | undefined) => THEMES.find((t) => t.id === id) ?? THEMES[0];
export const avatarById = (id: string | null | undefined) => AVATARS.find((a) => a.id === id) ?? AVATARS[0];
