import { useState } from 'react';
import { Card, Page } from '../components/ui';
import { useProfile } from '../lib/achievements';
import { useActiveHabits, useChecks } from '../lib/habits';
import { useSettings } from '../lib/hooks';
import { confirmDialog } from '../lib/dialog';
import { confetti } from '../lib/confetti';
import { toast } from '../lib/toast';
import { fmt, streaks } from '../lib/dates';
import { MAX_FREEZES } from '../../supabase/functions/reminders/logic';
import { AVATARS, BOOSTER, FRAMES, FREEZE_COST, SHIELD, THEMES, avatarById, boosterUntil, buy, equipAvatar, equipFrame, equipTheme, frameById, shieldOn, themeById, useOwned } from '../lib/shop';
import { useLiveQuery } from 'dexie-react-hooks';
import { Avatar } from '../components/Avatar';
import type { Habit } from '../db/schema';

export default function Shop() {
  const profile = useProfile();
  const owned = useOwned();
  const habits = useActiveHabits();
  const checks = useChecks();
  const settings = useSettings();
  const [busy, setBusy] = useState(false);
  const boostUntil = useLiveQuery(boosterUntil, []);
  if (!profile || !owned || !habits || !checks) return null;
  const { balance, level } = profile;
  const activeTheme = themeById(settings.accentTheme).id;
  const activeAvatar = avatarById(settings.avatar).id;
  const activeFrame = frameById(settings.frame).id;

  async function purchase(item: { id: string; cost: number }, label: string, habit?: Habit, after?: () => Promise<unknown>) {
    if (busy) return;
    if (!(await confirmDialog(`${label} kaufen?`, `Kostet ${item.cost} XP. Dir bleiben danach ${balance - item.cost} XP. Dein Level bleibt gleich.`, `Kaufen für ${item.cost} XP`, false))) return;
    setBusy(true);
    try {
      await buy(item, balance, habit);
      await after?.();
      confetti();
      toast(`🛒 ${label} gekauft! −${item.cost} XP`);
    } catch (e) {
      toast(`❌ ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Page title="🛒 XP-Shop" subtitle="Gib deine XP aus. Dein Level sinkt dadurch nicht." back="/profil">
      {boostUntil && (
        <div className="rounded-2xl bg-accent/15 p-3 text-center text-sm font-semibold text-accent">⚡ Doppelte XP bis {fmt(boostUntil, 'EEEE')}!</div>
      )}
      <Card>
        <div className="flex items-center justify-between">
          <div>
            <div className="text-xs text-muted">Guthaben</div>
            <div className="text-3xl font-bold tabular-nums">{Math.max(0, balance).toLocaleString('de-CH')} XP</div>
          </div>
          <div className="text-right text-xs text-muted">
            <div>Level {level.level}</div>
            <div>{profile.spent.toLocaleString('de-CH')} XP ausgegeben</div>
          </div>
        </div>
      </Card>

      <Card title="❄️ Freezes" action={<span className="text-sm text-muted">{FREEZE_COST} XP</span>}>
        <p className="mb-3 text-xs text-muted">Ein Freeze rettet deine Serie an einem verpassten Tag. Gilt ab heute (nicht rückwirkend), max. {MAX_FREEZES} pro Habit gleichzeitig.</p>
        {habits.length === 0 ? (
          <p className="text-sm text-muted">Noch keine Habits.</p>
        ) : (
          <ul className="divide-y divide-line">
            {habits.map((h) => {
              const held = streaks(checks.get(h.id) ?? new Set(), new Date(), h).freezes;
              const full = held >= MAX_FREEZES;
              return (
                <li key={h.id} className="flex items-center gap-3 py-2">
                  <span className="text-xl">{h.emoji}</span>
                  <span className="min-w-0 flex-1 truncate font-medium">{h.name}</span>
                  <span className="text-sm tabular-nums text-muted">{'❄️'.repeat(held) || '–'} {held}/{MAX_FREEZES}</span>
                  <BuyButton
                    disabled={busy || full || balance < FREEZE_COST}
                    label={full ? 'Voll' : 'Kaufen'}
                    onClick={() => purchase({ id: 'freeze', cost: FREEZE_COST }, `Freeze für ${h.emoji} ${h.name}`, h)}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Card title="🛡️ Streak-Schild" action={<span className="text-sm text-muted">{SHIELD.cost} XP</span>}>
        <p className="mb-3 text-xs text-muted">Schützt ein Habit {SHIELD.days} Tage lang ab heute: verpasste Tage zählen nicht, ohne Freeze oder Ruhetag. Ab Level {SHIELD.level}.</p>
        <ul className="divide-y divide-line">
          {habits.map((h) => {
            const on = shieldOn(h);
            return (
              <li key={h.id} className="flex items-center gap-3 py-2">
                <span className="text-xl">{h.emoji}</span>
                <span className="min-w-0 flex-1 truncate font-medium">{h.name}</span>
                {on && <span className="text-xs text-accent">🛡️ bis {fmt(on.to, 'd. MMM')}</span>}
                <BuyButton
                  disabled={busy || !!on || level.level < SHIELD.level || balance < SHIELD.cost}
                  label={level.level < SHIELD.level ? `🔒 Lvl ${SHIELD.level}` : on ? 'Aktiv' : 'Kaufen'}
                  onClick={() => purchase(SHIELD, `Schild für ${h.emoji} ${h.name}`, h)}
                />
              </li>
            );
          })}
        </ul>
      </Card>

      <Card title="⚡ XP-Booster" action={<span className="text-sm text-muted">{BOOSTER.cost} XP</span>}>
        <div className="flex items-center gap-3">
          <p className="flex-1 text-xs text-muted">
            {boostUntil
              ? `⚡ Läuft bis ${fmt(boostUntil, 'EEEE, d. MMM')}: jedes Habit und Todo gibt doppelte XP!`
              : `${BOOSTER.days} Tage lang doppelte XP für Habits und Todos (ab heute). Ab Level ${BOOSTER.level}.`}
          </p>
          <BuyButton
            disabled={busy || !!boostUntil || level.level < BOOSTER.level || balance < BOOSTER.cost}
            label={level.level < BOOSTER.level ? `🔒 Lvl ${BOOSTER.level}` : boostUntil ? 'Aktiv' : 'Kaufen'}
            onClick={() => purchase(BOOSTER, 'XP-Booster (3 Tage ×2)')}
          />
        </div>
      </Card>

      <Card title="🖼️ Rahmen">
        <div className="grid grid-cols-3 gap-2">
          {FRAMES.map((f) => {
            const has = owned.has(f.id), locked = level.level < f.level, active = activeFrame === f.id;
            return (
              <button
                key={f.id}
                disabled={busy || (!has && (locked || balance < f.cost))}
                onClick={() => (has ? equipFrame(f.id) : purchase(f, `Rahmen „${f.name}“`, undefined, () => equipFrame(f.id)))}
                className={`flex flex-col items-center gap-1 rounded-xl p-3 disabled:opacity-40 ${active ? 'bg-card2 ring-2 ring-accent' : 'bg-card2'}`}
              >
                <Avatar size={48} frameId={f.id} />
                <span className="text-xs font-semibold">{f.name}</span>
                <span className="text-[11px] text-muted">{status(has, active, locked, f.level, f.cost)}</span>
              </button>
            );
          })}
        </div>
      </Card>

      <Card title="🎨 Farben">
        <div className="grid grid-cols-2 gap-2">
          {THEMES.map((t) => {
            const has = owned.has(t.id), locked = level.level < t.level, active = activeTheme === t.id;
            return (
              <button
                key={t.id}
                disabled={busy || (!has && (locked || balance < t.cost))}
                onClick={() => (has ? equipTheme(t.id) : purchase(t, `Farbe „${t.name}“`, undefined, () => equipTheme(t.id)))}
                className={`flex items-center gap-3 rounded-xl p-3 text-left disabled:opacity-40 ${active ? 'bg-card2 ring-2 ring-accent' : 'bg-card2'}`}
              >
                <span className="h-8 w-8 shrink-0 rounded-full" style={{ background: t.dark }} />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{t.name}</span>
                  <span className="block text-xs text-muted">{status(has, active, locked, t.level, t.cost)}</span>
                </span>
              </button>
            );
          })}
        </div>
      </Card>

      <Card title="🙂 Avatare">
        <div className="grid grid-cols-3 gap-2">
          {AVATARS.map((a) => {
            const has = owned.has(a.id), locked = level.level < a.level, active = activeAvatar === a.id;
            return (
              <button
                key={a.id}
                disabled={busy || (!has && (locked || balance < a.cost))}
                onClick={() => (has ? equipAvatar(a.id) : purchase(a, `Avatar ${a.emoji} ${a.name}`, undefined, () => equipAvatar(a.id)))}
                className={`flex flex-col items-center gap-1 rounded-xl p-3 disabled:opacity-40 ${active ? 'bg-card2 ring-2 ring-accent' : 'bg-card2'}`}
              >
                <span className={`text-3xl ${!has && locked ? 'grayscale' : ''}`}>{a.emoji}</span>
                <span className="text-xs font-semibold">{a.name}</span>
                <span className="text-[11px] text-muted">{status(has, active, locked, a.level, a.cost)}</span>
              </button>
            );
          })}
        </div>
      </Card>
    </Page>
  );
}

function status(has: boolean, active: boolean, locked: boolean, level: number, cost: number) {
  if (active) return '✓ Aktiv';
  if (has) return 'Benutzen';
  if (locked) return `🔒 ab Level ${level}`;
  return `${cost} XP`;
}

function BuyButton({ label, disabled, onClick }: { label: string; disabled: boolean; onClick: () => void }) {
  return (
    <button disabled={disabled} onClick={onClick} className="rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-black disabled:opacity-30">
      {label}
    </button>
  );
}
