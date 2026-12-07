import { useEffect, type ReactNode, type ButtonHTMLAttributes, type InputHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { Link } from 'react-router-dom';

export function Page({ title, subtitle, action, back, children }: { title: string; subtitle?: ReactNode; action?: ReactNode; back?: string; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-xl px-4 pb-28 pt-safe">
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
