import type { ReactNode } from 'react';
import { useSettings } from '../lib/hooks';
import { avatarById, frameById } from '../lib/shop';

/** The chosen avatar emoji inside the chosen frame (both from the XP shop). `badge`: e.g. "Lvl 6" below. */
export function Avatar({ size = 80, badge, frameId, avatarId }: { size?: number; badge?: ReactNode; frameId?: string; avatarId?: string }) {
  const settings = useSettings();
  const frame = frameById(frameId ?? settings.frame);
  const avatar = avatarById(avatarId ?? settings.avatar);
  const ring = Math.max(3, Math.round(size / 20));
  return (
    <span className="relative inline-grid shrink-0 place-items-center rounded-full" style={{ width: size, height: size, padding: ring, background: frame.background }}>
      <span className="grid h-full w-full place-items-center rounded-full bg-card" style={{ fontSize: size * 0.45 }}>
        {avatar.emoji}
      </span>
      {badge && (
        <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-accent px-2 py-0.5 text-xs font-bold leading-none tabular-nums text-black">{badge}</span>
      )}
    </span>
  );
}
