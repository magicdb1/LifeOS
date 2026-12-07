// Tiny canvas confetti, no dependency. Lighter and shorter when the system asks for reduced motion.

const COLORS = ['#39d353', '#58a6ff', '#f778ba', '#ffa657', '#d2a8ff', '#e3b341', '#ff7b72'];

/** `big`: a burst from both bottom corners (level up); otherwise one from the middle. */
export function confetti({ big = false } = {}) {
  if (typeof window === 'undefined') return;
  const calm = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const canvas = document.createElement('canvas');
  const dpr = window.devicePixelRatio || 1;
  const w = window.innerWidth, h = window.innerHeight;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  Object.assign(canvas.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: '60' });
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(dpr, dpr);

  const origins = big ? [{ x: 0, y: h, dir: 1 }, { x: w, y: h, dir: -1 }] : [{ x: w / 2, y: h * 0.6, dir: 0 }];
  const parts = origins.flatMap((o) =>
    Array.from({ length: (big ? 90 : 70) / (calm ? 2 : 1) }, () => {
      const angle = o.dir === 0 ? -Math.PI / 2 + (Math.random() - 0.5) * 1.6 : -Math.PI / 2 + o.dir * (0.25 + Math.random() * 0.55);
      const speed = (big ? 14 : 10) + Math.random() * 8;
      return {
        x: o.x, y: o.y,
        vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
        size: 5 + Math.random() * 5, rot: Math.random() * Math.PI, spin: (Math.random() - 0.5) * 0.3,
        color: COLORS[Math.floor(Math.random() * COLORS.length)],
      };
    }),
  );

  const start = performance.now();
  const DURATION = (big ? 3200 : 2400) * (calm ? 0.6 : 1);
  const frame = (now: number) => {
    const t = now - start;
    ctx.clearRect(0, 0, w, h);
    ctx.globalAlpha = Math.max(0, 1 - Math.max(0, t - DURATION * 0.6) / (DURATION * 0.4)); // fade out at the end
    for (const p of parts) {
      p.vy += 0.35; // gravity
      p.vx *= 0.985;
      p.vy *= 0.985;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.spin;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      ctx.restore();
    }
    if (t < DURATION) requestAnimationFrame(frame);
    else canvas.remove();
  };
  requestAnimationFrame(frame);
}
