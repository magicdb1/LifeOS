// Styled replacement for window.confirm(): a bottom sheet with choices, awaited like a promise.
export interface Choice<T> { label: string; value: T; variant?: 'primary' | 'secondary' | 'danger' }
export interface DialogRequest { title: string; text?: string; choices: Choice<unknown>[]; resolve: (v: unknown) => void }

let current: DialogRequest | null = null;
const listeners = new Set<(d: DialogRequest | null) => void>();
const emit = () => listeners.forEach((l) => l(current));

export function onDialog(fn: (d: DialogRequest | null) => void) {
  listeners.add(fn);
  fn(current);
  return () => void listeners.delete(fn);
}

/** Resolves with the chosen value, or null when cancelled. */
export function choose<T>(title: string, text: string | undefined, choices: Choice<T>[]): Promise<T | null> {
  current?.resolve(null);
  return new Promise((resolve) => {
    current = { title, text, choices, resolve: (v) => { current = null; emit(); resolve(v as T | null); } };
    emit();
  });
}

export async function confirmDialog(title: string, text?: string, confirmLabel = 'Löschen', danger = true) {
  return (await choose(title, text, [{ label: confirmLabel, value: true, variant: danger ? 'danger' : 'primary' }])) === true;
}
