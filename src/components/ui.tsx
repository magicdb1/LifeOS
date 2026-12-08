import { useEffect, useRef, useState, type PointerEvent, type ReactNode, type ButtonHTMLAttributes, type InputHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { Link } from 'react-router-dom';

export function Page({ title, subtitle, action, back, children }: { title: string; subtitle?: ReactNode; action?: ReactNode; back?: string; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-xl px-4 pb-8 pt-safe">
      <header className="mb-4 flex items-end justify-between gap-3 pt-2">
        <div className="min-w-0">
          {back && (
            <Link to={back} className="mb-1 inline-block text-sm text-accent">
              ‹ Zurück
            </Link>
          )}
          <h1 className="truncate text-3xl font-bold tracking-tight">{title}</h1>
          {subtitle && <div className="mt-0.5 text-sm text-muted">{subtitle}</div>}
        </div>
        {action}
      </header>
      <div className="space-y-4">{children}</div>
    </div>
  );
}

export function Card({ children, className = '', title, action }: { children: ReactNode; className?: string; title?: ReactNode; action?: ReactNode }) {
  return (
    <section className={`rounded-2xl bg-card p-4 ${className}`}>
      {(title || action) && (
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-[17px] font-semibold">{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
const variants: Record<Variant, string> = {
  primary: 'bg-accent text-black font-semibold',
  secondary: 'bg-card2 text-fg border border-line',
  ghost: 'text-accent',
  danger: 'bg-rose-500/15 text-rose-400 border border-rose-500/30',
};
export function Button({ variant = 'primary', className = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return <button {...p} className={`rounded-xl px-4 py-2.5 text-sm transition active:scale-95 disabled:opacity-40 ${variants[variant]} ${className}`} />;
}

/** Header action with a visible label, e.g. "+ Note" (clearer than a bare "+"). */
export function AddButton({ label, className = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button {...p} className={`shrink-0 rounded-full bg-accent px-3.5 py-2 text-sm font-semibold text-black active:scale-95 ${className}`}>
      + {label}
    </button>
  );
}

export function IconButton({ className = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button {...p} className={`grid h-10 w-10 place-items-center rounded-full bg-card2 text-xl text-fg active:scale-90 ${className}`} />;
}

const inputCls = 'w-full rounded-xl border border-line bg-card2 px-3 py-2.5 text-fg outline-none placeholder:text-muted focus:border-accent';
export const Input = (p: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={`${inputCls} ${p.className ?? ''}`} />;
export const Textarea = (p: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...p} className={`${inputCls} ${p.className ?? ''}`} />;
export const Select = (p: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={`${inputCls} ${p.className ?? ''}`} />;

export function Label({ text, children }: { text: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium text-muted">{text}</span>
      {children}
    </label>
  );
}

export function Sheet({ open, onClose, title, children, closeLabel = 'Fertig' }: { open: boolean; onClose: () => void; title: string; children: ReactNode; closeLabel?: string }) {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60" onClick={onClose}>
      <div className="animate-slide-up pb-safe max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-t-3xl border-t border-line bg-card px-4 pt-3" onClick={(e) => e.stopPropagation()}>
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-line" />
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-semibold">{title}</h3>
          <button onClick={onClose} className="text-sm text-accent">
            {closeLabel}
          </button>
        </div>
        <div className="space-y-3 pb-4">{children}</div>
      </div>
    </div>
  );
}

export function Empty({ icon, text, children }: { icon: string; text: string; children?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-line px-6 py-10 text-center">
      <div className="mb-2 text-4xl">{icon}</div>
      <p className="text-sm text-muted">{text}</p>
      {children && <div className="mt-4">{children}</div>}
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex rounded-xl bg-card2 p-1">
      {options.map((o) => (
        <button key={o.value} onClick={() => onChange(o.value)} className={`flex-1 rounded-lg py-1.5 text-sm transition ${value === o.value ? 'bg-card font-semibold text-fg shadow' : 'text-muted'}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Stat({ label, value, hint, className = '' }: { label: string; value: ReactNode; hint?: ReactNode; className?: string }) {
  return (
    <div className="rounded-2xl bg-card p-3">
      <div className="text-xs text-muted">{label}</div>
      <div className={`text-2xl font-bold tabular-nums ${className}`}>{value}</div>
      {hint && <div className="text-xs text-muted">{hint}</div>}
    </div>
  );
}

export function ProgressBar({ value, color = 'var(--accent)' }: { value: number; color?: string }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-card2">
      <div className="h-full rounded-full transition-all" style={{ width: `${Math.round(Math.min(1, Math.max(0, value)) * 100)}%`, background: color }} />
    </div>
  );
}

export const haptic = () => {
  if ('vibrate' in navigator) navigator.vibrate?.(10);
};

export const COLORS = ['#39d353', '#58a6ff', '#f778ba', '#ffa657', '#d2a8ff', '#ff7b72', '#79c0ff', '#e3b341'];
export function ColorPicker({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {COLORS.map((c) => (
        <button key={c} type="button" onClick={() => onChange(c)} className={`h-8 w-8 rounded-full ${value === c ? 'ring-2 ring-fg ring-offset-2 ring-offset-card' : ''}`} style={{ background: c }} />
      ))}
    </div>
  );
}

/** Grey placeholder blocks while a page loads (fade in after 150 ms, so quick loads show nothing). */
export function Skeleton({ className = '' }: { className?: string }) {
  return <div aria-hidden className={`skeleton rounded-2xl bg-card ${className}`} />;
}

/** A whole page loading: title plus a few cards, roughly the shape of the real thing. */
export function PageSkeleton({ cards = 3 }: { cards?: number }) {
  return (
    <div className="mx-auto max-w-xl px-4 pb-8 pt-safe" aria-busy="true" aria-label="Lädt">
      <div className="mb-4 pt-2">
        <Skeleton className="h-8 w-40 rounded-xl" />
        <Skeleton className="mt-2 h-4 w-28 rounded-lg" />
      </div>
      <div className="space-y-4">
        {Array.from({ length: cards }, (_, i) => (
          <Skeleton key={i} className={i === 0 ? 'h-40' : 'h-28'} />
        ))}
      </div>
    </div>
  );
}

/** Rows standing in for a list that is still loading. */
export function SkeletonRows({ rows = 3, className = 'h-14' }: { rows?: number; className?: string }) {
  return (
    <div className="space-y-2" aria-busy="true">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className={`${className} rounded-xl bg-card2`} />
      ))}
    </div>
  );
}

/** Circular progress (0–1) with content in the middle. */
export function ProgressRing({ value, size = 64, stroke = 7, children }: { value: number; size?: number; stroke?: number; children?: ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.min(1, Math.max(0, value));
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--card2)" strokeWidth={stroke} />
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--accent)" strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - v)} style={{ transition: 'stroke-dashoffset 0.4s ease-out' }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  );
}

const SWIPE_AT = 80; // px needed to trigger a swipe action

/**
 * A row that can be swiped: right for `right`, left for `left`. Vertical scrolling still works;
 * the click that follows a mouse drag is swallowed.
 */
export function SwipeRow({ children, right, left, className = '' }: {
  children: ReactNode; className?: string;
  right?: { label: string; className: string; run: () => void };
  left?: { label: string; className: string; run: () => void };
}) {
  const [dx, setDx] = useState(0);
  const drag = useRef<{ x: number; y: number; active: boolean; dx: number } | null>(null);
  const justSwiped = useRef(false);

  function down(e: PointerEvent) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    drag.current = { x: e.clientX, y: e.clientY, active: false, dx: 0 };
  }
  function move(e: PointerEvent) {
    const d = drag.current;
    if (!d) return;
    const mx = e.clientX - d.x, my = e.clientY - d.y;
    if (!d.active) {
      if (Math.abs(my) > 10 && Math.abs(my) > Math.abs(mx)) { drag.current = null; return; } // vertical scroll
      if (Math.abs(mx) < 10) return;
      d.active = true;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
    d.dx = Math.max(left ? -140 : 0, Math.min(right ? 140 : 0, mx));
    setDx(d.dx);
  }
  function up() {
    const d = drag.current;
    drag.current = null;
    if (!d?.active) return;
    if (d.dx > SWIPE_AT) { haptic(); right?.run(); }
    else if (d.dx < -SWIPE_AT) { haptic(); left?.run(); }
    setDx(0);
    justSwiped.current = true;
    setTimeout(() => (justSwiped.current = false), 80);
  }

  const action = dx > 0 ? right : dx < 0 ? left : undefined;
  return (
    <div className={`relative overflow-hidden ${className}`}>
      {action && (
        <div className={`absolute inset-0 flex items-center px-4 text-sm font-semibold ${dx > 0 ? 'justify-start' : 'justify-end'} ${action.className}`} style={{ opacity: 0.35 + Math.min(1, Math.abs(dx) / SWIPE_AT) * 0.65 }}>
          {action.label}
        </div>
      )}
      <div
        className="relative"
        style={{ transform: dx ? `translateX(${dx}px)` : undefined, transition: drag.current?.active ? 'none' : 'transform 0.2s', touchAction: 'pan-y' }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => { drag.current = null; setDx(0); }}
        onDragStart={(e) => e.preventDefault()} // a mouse drag on a link would start the browser's link drag instead
        onClickCapture={(e) => { if (justSwiped.current) { e.stopPropagation(); e.preventDefault(); } }}
      >
        {children}
      </div>
    </div>
  );
}
