import type { Recap } from './insights';
import { levelTitle } from './achievements';

/** A 1080×1350 share picture of a monthly recap. */
export async function recapImage(r: Recap): Promise<Blob> {
  const W = 1080, H = 1350;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#059669');
  bg.addColorStop(1, '#0f172a');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);

  const font = (size: number, weight = 800) => `${weight} ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  const text = (s: string, x: number, y: number, size: number, opts: { weight?: number; color?: string; align?: CanvasTextAlign } = {}) => {
    g.font = font(size, opts.weight);
    g.fillStyle = opts.color ?? '#fff';
    g.textAlign = opts.align ?? 'left';
    g.fillText(s, x, y);
  };

  text('🎬 LifeOS · Monats-Recap', 80, 130, 40, { weight: 600, color: 'rgba(255,255,255,0.8)' });
  text(r.label, 80, 230, 96);

  const tiles: [string, string][] = [
    [String(r.habitsDone), 'Habits erledigt'],
    [String(r.todosDone), 'Todos erledigt'],
    [`+${r.xp.toLocaleString('de-CH')}`, 'XP verdient'],
    [String(r.bestStreak?.count ?? 0), 'beste Serie 🔥'],
  ];
  tiles.forEach(([n, label], k) => {
    const x = 80 + (k % 2) * 470, y = 330 + Math.floor(k / 2) * 290;
    g.fillStyle = 'rgba(255,255,255,0.14)';
    g.beginPath();
    g.roundRect(x, y, 440, 250, 36);
    g.fill();
    text(n, x + 40, y + 140, 96);
    text(label, x + 40, y + 205, 36, { weight: 500, color: 'rgba(255,255,255,0.8)' });
  });

  let y = 1000;
  if (r.topHabit) { text(`Top-Habit: ${r.topHabit.emoji} ${r.topHabit.name} (${r.topHabit.count}×)`, 80, y, 44, { weight: 700 }); y += 70; }
  text(r.levelTo > r.levelFrom ? `⬆️ Level ${r.levelFrom} → ${r.levelTo} · ${levelTitle(r.levelTo)}` : `Level ${r.levelTo} · ${levelTitle(r.levelTo)}`, 80, y, 44, { weight: 700 }); y += 70;
  if (r.badges.length) text(`Neue Erfolge: ${r.badges.map((b) => b.emoji).join(' ')}`, 80, y, 44, { weight: 700 });

  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('Bild konnte nicht erstellt werden'))), 'image/png'));
}
