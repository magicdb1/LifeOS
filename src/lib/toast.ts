// Tiny global toast: a bar above the tab bar, optionally with an action (e.g. "Rückgängig").
export interface Toast { id: number; text: string; action?: { label: string; run: () => void }; ms: number }

let current: Toast | null = null;
const listeners = new Set<(t: Toast | null) => void>();
let timer: ReturnType<typeof setTimeout> | undefined;
let seq = 0;

export function toast(text: string, opts: { action?: Toast['action']; ms?: number } = {}) {
  current = { id: ++seq, text, action: opts.action, ms: opts.ms ?? 3500 };
  listeners.forEach((l) => l(current));
  clearTimeout(timer);
  timer = setTimeout(dismissToast, current.ms);
}

export function dismissToast() {
  current = null;
  listeners.forEach((l) => l(null));
}

export function onToast(fn: (t: Toast | null) => void) {
  listeners.add(fn);
  fn(current);
  return () => void listeners.delete(fn);
}

/** Streak lengths that get a celebration. */
export const MILESTONES = [7, 14, 30, 50, 100, 200, 365];
export function milestoneText(days: number) {
  if (days >= 365) return 'Ein ganzes Jahr!';
  if (days >= 100) return 'Dreistellig!';
  if (days >= 30) return 'Ein ganzer Monat!';
  if (days >= 14) return 'Zwei Wochen am Stück!';
  return 'Eine ganze Woche!';
}
