import { useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { YearPixels } from '../components/YearPixels';
import { avatarById } from '../lib/shop';
import { useSettings } from '../lib/hooks';
import { Card, Page, ProgressBar, Stat } from '../components/ui';
import { announce, MAX_LEVEL, useProfile, XP_CHECK, XP_TODO, GRADE_XP, levelTitle, type BadgeState } from '../lib/achievements';
import { fmt } from '../lib/dates';

export default function Profile() {
  const profile = useProfile();
  const avatar = avatarById(useSettings().avatar);
  const [params] = useSearchParams();
  // badges or levels reached via sync or older data: unlock (and announce) them now
  useEffect(() => void announce().catch(() => {}), []);
  if (!profile) return null;
  const { level: lvl, xp, stats, badges } = profile;
  const unlocked = badges.filter((b) => b.unlocked).length;
  const nextTitle = lvl.level < MAX_LEVEL ? nextTitleAt(lvl.level) : null;

  return (
    <Page title="Profil" subtitle={stats.since ? `dabei seit ${fmt(stats.since)}` : undefined} back={params.get('from') === 'review' ? '/review' : '/'}>
      <Card>
        <div className="flex items-center gap-4">
          <Link to="/shop" className="relative grid h-20 w-20 shrink-0 place-items-center rounded-full border-4 border-accent bg-accent/15 text-4xl" aria-label="Avatar ändern">
            {avatar.emoji}
            <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-accent px-2 py-0.5 text-xs font-bold leading-none tabular-nums text-black">Lvl {lvl.level}</span>
          </Link>
          <div className="min-w-0 flex-1">
            <div className="text-xl font-bold">{lvl.title}</div>
            <div className="text-sm tabular-nums text-muted">{xp.total.toLocaleString('de-CH')} XP total</div>
            {lvl.level < MAX_LEVEL ? (
              <>
                <div className="mt-2">
                  <ProgressBar value={lvl.into / lvl.needed} />
                </div>
                <div className="mt-1 text-xs tabular-nums text-muted">
                  {lvl.into}/{lvl.needed} XP bis Level {lvl.level + 1}
                  {nextTitle && ` · „${nextTitle.title}“ ab Level ${nextTitle.level}`}
                </div>
              </>
            ) : (
              <div className="mt-2 text-sm text-accent">👑 Höchstes Level erreicht!</div>
            )}
          </div>
        </div>
      </Card>

      <Card title="So verdienst du XP">
        <ul className="space-y-2 text-sm">
          <XpRow icon="🌱" text={`Habit erledigt · ${XP_CHECK} XP`} value={xp.checks} />
          <XpRow icon="📋" text={`Todo erledigt · ${XP_TODO} XP`} value={xp.todos} />
          <XpRow icon="🎓" text={`Note · 6 = ${GRADE_XP[0][1]} XP … unter 4 = ${GRADE_XP.at(-1)![1]} XP`} value={xp.grades} />
          <XpRow icon="🏅" text="Erfolge · 25–2000 XP" value={xp.badges} />
        </ul>
      </Card>

      <Link to="/shop" className="block">
        <Card title="🛒 XP-Shop" action={<span className="text-sm text-accent">Öffnen ›</span>}>
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted">Freezes, Farben & Avatare</span>
            <span className="font-semibold tabular-nums">{Math.max(0, profile.balance).toLocaleString('de-CH')} XP Guthaben</span>
          </div>
        </Card>
      </Link>

      <div className="grid grid-cols-2 gap-3">
        <Stat label="Beste Serie" value={`${stats.bestStreak} 🔥`} hint={`aktuell bis ${stats.currentBest}`} />
        <Stat label="Freezes" value={`${stats.freezes} ❄️`} />
        <Stat label="Habits erledigt" value={stats.checks} hint={`an ${stats.activeDays} Tagen`} />
        <Stat label="Todos erledigt" value={stats.todosDone} />
      </div>

      <YearPixels />

      <Card title="🏅 Erfolge" action={<span className="text-sm tabular-nums text-muted">{unlocked}/{badges.length}</span>}>
        <ProgressBar value={unlocked / badges.length} />
      </Card>
      <div className="grid grid-cols-2 gap-3">
        {badges.map((b) => <BadgeCard key={b.id} b={b} />)}
      </div>
    </Page>
  );
}

function nextTitleAt(level: number) {
  for (let l = level + 1; l <= MAX_LEVEL; l++) if (levelTitle(l) !== levelTitle(level)) return { level: l, title: levelTitle(l) };
  return null;
}

function XpRow({ icon, text, value }: { icon: string; text: string; value: number }) {
  return (
    <li className="flex items-center gap-2">
      <span>{icon}</span>
      <span className="flex-1 text-muted">{text}</span>
      <span className="font-semibold tabular-nums">{value.toLocaleString('de-CH')} XP</span>
    </li>
  );
}

function BadgeCard({ b }: { b: BadgeState }) {
  return (
    <div className={`flex flex-col items-center gap-1 rounded-2xl bg-card p-4 text-center ${b.unlocked ? '' : 'opacity-60'}`}>
      <span className={`text-4xl ${b.unlocked ? '' : 'grayscale'}`}>{b.unlocked ? b.emoji : '🔒'}</span>
      <span className="font-semibold">{b.title}</span>
      <span className="text-xs text-muted">{b.desc}</span>
      {b.unlocked ? (
        <span className="mt-1 text-xs text-accent">
          {b.at ? `✓ ${fmt(b.at, 'd. MMM yyyy')}` : '✓ geschafft'} · +{b.xp} XP
        </span>
      ) : (
        <div className="mt-1 w-full">
          <ProgressBar value={Math.min(1, b.value / b.goal)} />
          <span className="text-xs tabular-nums text-muted">
            {Math.min(b.value, b.goal)}/{b.goal} · {b.xp} XP
          </span>
        </div>
      )}
    </div>
  );
}
