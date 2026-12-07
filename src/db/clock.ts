// Hybrid clock for "last write wins": a local edit is always stamped later than anything this
// device has seen (its own writes and downloaded rows), even if this device's clock runs behind.
const KEY = 'lifeos.clock';
let last = 0;
try {
  last = Number(globalThis.localStorage?.getItem(KEY)) || 0;
} catch {
  /* no storage (tests) */
}

function save() {
  try {
    globalThis.localStorage?.setItem(KEY, String(last));
  } catch {
    /* ignore */
  }
}

/** Timestamp for a local write: wall clock, but never ≤ a timestamp already seen. */
export function stamp() {
  last = Math.max(Date.now(), last + 1);
  save();
  return last;
}

/** Remember a timestamp seen from another device. */
export function observe(ts: number) {
  if (ts > last) {
    last = ts;
    save();
  }
}
