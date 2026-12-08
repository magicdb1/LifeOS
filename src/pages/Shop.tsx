import { useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Button, Card, Page, PageSkeleton, Segmented, Sheet } from '../components/ui';
import { useProfile } from '../lib/achievements';
import { useActiveHabits, useChecks } from '../lib/habits';
import { useSettings } from '../lib/hooks';
import { confetti } from '../lib/confetti';
import { toast } from '../lib/toast';
import { fmt, streaks } from '../lib/dates';
import { MAX_FREEZES } from '../../supabase/functions/reminders/logic';
import { AVATARS, BOOSTER, FRAMES, FREEZE_COST, SHIELD, THEMES, avatarById, boosterUntil, buy, equipAvatar, equipFrame, equipTheme, frameById, shieldOn, themeById, useOwned } from '../lib/shop';
import { Avatar } from '../components/Avatar';
import type { Habit } from '../db/schema';

type Tab = 'hilfen' | 'look';
type Helper = 'freeze' | 'shield' | 'booster';
/** A colour, avatar or frame tapped that is not owned yet. */
interface LookItem { id: string; cost: number; level: number; name: string; preview: ReactNode; equip: () => Promise<unknown> }

export default function Shop() {
  const profile = useProfile();
  const owned = useOwned();
  const habits = useActiveHabits();
  const checks = useChecks();
  const settings = useSettings();
  const boostUntil = useLiveQuery(boosterUntil, []);
  const [tab, setTab] = useState<Tab>('hilfen');
  const [helper, setHelper] = useState<Helper | null>(null);
  const [look, setLook] = useState<LookItem | null>(null);
  const [busy, setBusy] = useState(false);
  if (!profile || !owned || !habits || !checks) return <PageSkeleton cards={3} />;
  const { balance, level } = profile;
  const lvl = level.level;
  const activeTheme = themeById(settings.accentTheme).id;
  const activeAvatar = avatarById(settings.avatar).id;
  const activeFrame = frameById(settings.frame).id;

  async function purchase(item: { id: string; cost: number }, label: string, habit?: Habit, after?: () => Promise<unknown>) {
    if (busy) return false;
    setBusy(true);
    try {
      await buy(item, balance, habit);
      await after?.();
      confetti();
      toast(`${label} gekauft · −${item.cost} XP`);
      return true;
    } catch (e) {
      toast((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  const tapLook = (has: boolean, item: LookItem) => (has ? void item.equip() : setLook(item));

  return (
    <Page title="XP-Shop" subtitle="Kaufen senkt dein Level nicht." back="/profil">
      <Card>
        <div className="flex items-end justify-between">
          <div>
            <div className="text-sm text-muted">Guthaben</div>
            <div className="text-3xl font-bold tabular-nums">{Math.max(0, balance).toLocaleString('de-CH')} XP</div>
          </div>
          <div className="text-right text-sm text-muted">Level {lvl}</div>
        </div>
        {boostUntil && <div className="mt-3 rounded-xl bg-accent/15 px-3 py-2 text-sm font-semibold text-accent">⚡ Doppelte XP bis {fmt(boostUntil, 'EEEE')}</div>}
      </Card>

      <Segmented<Tab> value={tab} onChange={setTab} options={[{ value: 'hilfen', label: 'Hilfen' }, { value: 'look', label: 'Look' }]} />

      {tab === 'hilfen' ? (
        <div className="grid grid-cols-3 gap-2">
          <Tile icon="❄️" name="Freeze" sub={`${FREEZE_COST} XP`} onClick={() => setHelper('freeze')} />
          <Tile icon="🛡️" name="Schild" sub={lvl < SHIELD.level ? `ab Level ${SHIELD.level}` : `${SHIELD.cost} XP`} locked={lvl < SHIELD.level} onClick={() => setHelper('shield')} />
          <Tile
            icon="⚡" name="Booster" active={!!boostUntil}
            sub={boostUntil ? 'läuft' : lvl < BOOSTER.level ? `ab Level ${BOOSTER.level}` : `${BOOSTER.cost} XP`}
            locked={lvl < BOOSTER.level} onClick={() => setHelper('booster')}
          />
        </div>
      ) : (
        <>
          <Section title="Farben">
            <div className="grid grid-cols-4 gap-2">
              {THEMES.map((t) => {
                const has = owned.has(t.id);
                return (
                  <Tile
                    key={t.id} name={t.name} active={activeTheme === t.id} locked={!has && lvl < t.level} sub={has ? undefined : `${t.cost} XP`}
                    icon={<span className="block h-8 w-8 rounded-full" style={{ background: t.dark }} />}
                    onClick={() => tapLook(has, { ...t, preview: <span className="block h-16 w-16 rounded-full" style={{ background: t.dark }} />, equip: () => equipTheme(t.id) })}
                  />
                );
              })}
            </div>
          </Section>
          <Section title="Avatare">
            <div className="grid grid-cols-4 gap-2">
              {AVATARS.map((a) => {
                const has = owned.has(a.id);
                return (
                  <Tile
                    key={a.id} name={a.name} icon={a.emoji} active={activeAvatar === a.id} locked={!has && lvl < a.level} sub={has ? undefined : `${a.cost} XP`}
                    onClick={() => tapLook(has, { ...a, preview: <span className="text-6xl">{a.emoji}</span>, equip: () => equipAvatar(a.id) })}
                  />
                );
              })}
            </div>
          </Section>
          <Section title="Rahmen">
            <div className="grid grid-cols-4 gap-2">
              {FRAMES.map((f) => {
                const has = owned.has(f.id);
                return (
                  <Tile
                    key={f.id} name={f.name} icon={<Avatar size={36} frameId={f.id} />} active={activeFrame === f.id} locked={!has && lvl < f.level} sub={has ? undefined : `${f.cost} XP`}
                    onClick={() => tapLook(has, { ...f, preview: <Avatar size={72} frameId={f.id} />, equip: () => equipFrame(f.id) })}
                  />
                );
              })}
            </div>
          </Section>
        </>
      )}

      {/* buying a colour, avatar or frame */}
      <Sheet open={!!look} onClose={() => setLook(null)} title={look?.name ?? ''} closeLabel="Abbrechen">
        {look && (
          <>
            <div className="grid place-items-center py-2">{look.preview}</div>
            <BuyFooter
              cost={look.cost} balance={balance} needLevel={look.level} level={lvl} busy={busy}
              onBuy={async () => { if (await purchase(look, look.name, undefined, look.equip)) setLook(null); }}
            />
          </>
        )}
      </Sheet>

      {/* freeze, shield, booster */}
      <Sheet open={!!helper} onClose={() => setHelper(null)} title={helper === 'freeze' ? '❄️ Freeze' : helper === 'shield' ? '🛡️ Streak-Schild' : '⚡ XP-Booster'} closeLabel="Fertig">
        {helper === 'freeze' && (
          <>
            <p className="text-sm text-muted">Rettet deine Serie an einem verpassten Tag. Gilt ab heute, max. {MAX_FREEZES} pro Habit. Kostet {FREEZE_COST} XP.</p>
            <HabitList habits={habits} render={(h) => {
              const held = streaks(checks.get(h.id) ?? new Set(), new Date(), h).freezes;
              const full = held >= MAX_FREEZES;
              return (
                <>
                  <span className="text-sm tabular-nums text-muted">{held}/{MAX_FREEZES}</span>
                  <SmallBuy disabled={busy || full || balance < FREEZE_COST} label={full ? 'Voll' : 'Kaufen'} onClick={() => purchase({ id: 'freeze', cost: FREEZE_COST }, `Freeze für ${h.name}`, h)} />
                </>
              );
            }} />
          </>
        )}
        {helper === 'shield' && (
          <>
            <p className="text-sm text-muted">Schützt ein Habit {SHIELD.days} Tage ab heute: verpasste Tage zählen nicht. Kostet {SHIELD.cost} XP, ab Level {SHIELD.level}.</p>
            <HabitList habits={habits} render={(h) => {
              const on = shieldOn(h);
              return on ? (
                <span className="text-sm text-accent">bis {fmt(on.to, 'd. MMM')}</span>
              ) : (
                <SmallBuy disabled={busy || lvl < SHIELD.level || balance < SHIELD.cost} label={lvl < SHIELD.level ? `Lvl ${SHIELD.level}` : 'Kaufen'} onClick={() => purchase(SHIELD, `Schild für ${h.name}`, h)} />
              );
            }} />
          </>
        )}
        {helper === 'booster' && (
          <>
            <p className="text-sm text-muted">
              {boostUntil ? `Läuft bis ${fmt(boostUntil, 'EEEE, d. MMM')}: jedes Habit und Todo gibt doppelte XP.` : `${BOOSTER.days} Tage lang doppelte XP für Habits und Todos, ab heute.`}
            </p>
            {!boostUntil && (
              <BuyFooter cost={BOOSTER.cost} balance={balance} needLevel={BOOSTER.level} level={lvl} busy={busy}
                onBuy={async () => { if (await purchase(BOOSTER, 'XP-Booster')) setHelper(null); }} />
            )}
          </>
        )}
      </Sheet>
    </Page>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 px-1 text-sm font-semibold text-muted">{title}</h2>
      {children}
    </section>
  );
}

function Tile({ icon, name, sub, active, locked, onClick }: { icon: ReactNode; name: string; sub?: string; active?: boolean; locked?: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} className={`flex flex-col items-center gap-1 rounded-2xl bg-card p-3 text-center active:scale-95 ${active ? 'ring-2 ring-accent' : ''}`}>
      <span className={`grid h-10 place-items-center text-3xl ${locked ? 'opacity-45' : ''}`}>{icon}</span>
      <span className="w-full truncate text-sm font-medium">{name}</span>
      <span className={`text-xs ${active ? 'font-semibold text-accent' : 'text-muted'}`}>{active ? 'Aktiv' : locked ? `🔒 ${sub ?? ''}` : (sub ?? 'Benutzen')}</span>
    </button>
  );
}

function HabitList({ habits, render }: { habits: Habit[]; render: (h: Habit) => ReactNode }) {
  if (!habits.length) return <p className="text-sm text-muted">Noch keine Habits.</p>;
  return (
    <ul className="divide-y divide-line">
      {habits.map((h) => (
        <li key={h.id} className="flex items-center gap-3 py-2.5">
          <span className="text-xl">{h.emoji}</span>
          <span className="min-w-0 flex-1 truncate font-medium">{h.name}</span>
          {render(h)}
        </li>
      ))}
    </ul>
  );
}

function SmallBuy({ label, disabled, onClick }: { label: string; disabled: boolean; onClick: () => void }) {
  return (
    <button disabled={disabled} onClick={onClick} className="rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-black disabled:opacity-30">
      {label}
    </button>
  );
}

/** Price, what is left afterwards, and why it can't be bought yet. */
function BuyFooter({ cost, balance, needLevel, level, busy, onBuy }: { cost: number; balance: number; needLevel: number; level: number; busy: boolean; onBuy: () => void }) {
  const reason = level < needLevel ? `Ab Level ${needLevel} (du bist Level ${level}).` : balance < cost ? `Dir fehlen noch ${cost - balance} XP.` : null;
  return (
    <div className="space-y-2">
      <p className="text-center text-sm text-muted">{reason ?? `Danach bleiben dir ${(balance - cost).toLocaleString('de-CH')} XP.`}</p>
      <Button className="w-full" disabled={busy || !!reason} onClick={onBuy}>
        Kaufen für {cost} XP
      </Button>
    </div>
  );
}
