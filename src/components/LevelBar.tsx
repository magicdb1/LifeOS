import { Link } from 'react-router-dom';
import { MAX_LEVEL, useProfile } from '../lib/achievements';
import { ProgressBar } from './ui';

/** Level, title and XP progress on the Today page; opens the profile. */
export function LevelBar() {
  const profile = useProfile();
  if (!profile) return <div className="h-[60px]" />; // keeps the layout from jumping
  const { level: lvl } = profile;
  return (
    <Link to="/profil" className="flex items-center gap-3 rounded-2xl bg-card p-3 active:scale-[0.99]">
      <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full border-2 border-accent bg-accent/15 text-sm font-bold tabular-nums">{lvl.level}</div>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2 text-sm">
          <span className="font-semibold">{lvl.title}</span>
          <span className="text-xs tabular-nums text-muted">{lvl.level < MAX_LEVEL ? `${lvl.into}/${lvl.needed} XP` : 'Max. Level 👑'}</span>
        </div>
        <div className="mt-1.5">
          <ProgressBar value={lvl.level < MAX_LEVEL ? lvl.into / lvl.needed : 1} />
        </div>
      </div>
      <span className="text-muted">›</span>
    </Link>
  );
}
