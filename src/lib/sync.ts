import { createClient, type Session } from '@supabase/supabase-js';
import { useSyncExternalStore } from 'react';
import { db, SYNCED_TABLES, getSetting, setSetting, keyFromId, markRemote, onLocalChange, rowId, type SyncedTable } from '../db/schema';

const URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
export const supabase = URL && KEY ? createClient(URL, KEY) : null;

interface RemoteRecord { tbl: SyncedTable; id: string; data: Record<string, unknown> | null; deleted: boolean; updated_at: number; server_ts?: string }

// ---------- status store ----------
export type SyncState = 'aus' | 'bereit' | 'läuft' | 'fehler' | 'offline';
interface Status { state: SyncState; email: string | null; lastSync: string | null; error: string | null }
let status: Status = { state: 'aus', email: null, lastSync: null, error: null };
const listeners = new Set<() => void>();
function setStatus(p: Partial<Status>) {
  status = { ...status, ...p };
  listeners.forEach((l) => l());
}
export function useSyncStatus() {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => status,
  );
}

// ---------- push / pull ----------
const CHUNK = 500;

async function push(userId: string) {
  const lastPush = await getSetting<number>('sync.lastPush', 0);
  const records = new Map<string, RemoteRecord>();
  let maxTs = lastPush;
  for (const tbl of SYNCED_TABLES) {
    const rows = await db.table(tbl).where('updatedAt').above(lastPush).toArray();
    for (const r of rows) {
      const id = rowId(tbl, r);
      records.set(`${tbl}\u0000${id}`, { tbl, id, data: r, deleted: false, updated_at: r.updatedAt });
      maxTs = Math.max(maxTs, r.updatedAt);
    }
  }
  const tombs = await db.tombstones.where('updatedAt').above(lastPush).toArray();
  for (const t of tombs) {
    const k = `${t.tbl}\u0000${t.id}`;
    const existing = records.get(k);
    if (!existing || existing.updated_at < t.updatedAt) records.set(k, { tbl: t.tbl, id: t.id, data: null, deleted: true, updated_at: t.updatedAt });
    maxTs = Math.max(maxTs, t.updatedAt);
  }
  const all = [...records.values()];
  for (let i = 0; i < all.length; i += CHUNK) {
    const chunk = all.slice(i, i + CHUNK).map((r) => ({ ...r, user_id: userId }));
    const { error } = await supabase!.from('records').upsert(chunk, { onConflict: 'user_id,tbl,id' });
    if (error) throw new Error(error.message);
  }
  await setSetting('sync.lastPush', maxTs);
  await db.tombstones.where('updatedAt').belowOrEqual(maxTs).delete();
  return all.length;
}

async function pull() {
  const lastPull = await getSetting<string | null>('sync.lastPull', null);
  // small overlap: rows committed slightly out of order are not missed (applying twice is harmless)
  const since = lastPull ? new Date(Date.parse(lastPull) - 10_000).toISOString() : '1970-01-01T00:00:00Z';
  const rows: RemoteRecord[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase!
      .from('records')
      .select('tbl,id,data,deleted,updated_at,server_ts')
      .gt('server_ts', since)
      .order('server_ts')
      .order('tbl')
      .order('id')
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    rows.push(...(data as RemoteRecord[]));
    if (!data || data.length < 1000) break;
  }
  if (!rows.length) return 0;
  await applyRemote(rows);
  await setSetting('sync.lastPull', rows.reduce((m, r) => (r.server_ts! > m ? r.server_ts! : m), lastPull ?? ''));
  return rows.length;
}

/** Last-write-wins merge of remote records into the local DB. */
export async function applyRemote(rows: RemoteRecord[]) {
  const tables = [...SYNCED_TABLES.map((t) => db.table(t)), db.tombstones];
  await db.transaction('rw', tables, async (tx) => {
    markRemote(tx);
    for (const r of rows) {
      if (!SYNCED_TABLES.includes(r.tbl)) continue;
      const table = db.table(r.tbl);
      const key = keyFromId(r.tbl, r.id);
      const local = await table.get(key);
      const localTs: number = local?.updatedAt ?? 0;
      if (r.deleted) {
        if (local && localTs <= r.updated_at) await table.delete(key);
        continue;
      }
      const tomb = await db.tombstones.get([r.tbl, r.id]);
      if (localTs > r.updated_at || (tomb && tomb.updatedAt > r.updated_at)) continue;
      await table.put({ ...r.data, updatedAt: r.updated_at });
    }
  });
}

// ---------- orchestration ----------
let running = false;
let again = false;
let debounce: ReturnType<typeof setTimeout> | undefined;
let session: Session | null = null;

export async function syncNow() {
  if (!supabase || !session) return;
  if (running) {
    again = true;
    return;
  }
  if (!navigator.onLine) return setStatus({ state: 'offline' });
  running = true;
  setStatus({ state: 'läuft', error: null });
  try {
    do {
      again = false;
      await push(session.user.id);
      await pull();
    } while (again);
    const now = new Date().toISOString();
    await setSetting('sync.lastSync', now);
    setStatus({ state: 'bereit', lastSync: now });
  } catch (e) {
    setStatus({ state: navigator.onLine ? 'fehler' : 'offline', error: (e as Error).message });
  } finally {
    running = false;
  }
}

async function resetCursors() {
  await setSetting('sync.lastPush', 0);
  await setSetting('sync.lastPull', null);
}

/** Starts background sync. Call once on app start. */
export async function initSync() {
  if (!supabase) return;
  setStatus({ lastSync: await getSetting<string | null>('sync.lastSync', null) });
  const { data } = await supabase.auth.getSession();
  session = data.session;
  setStatus({ state: session ? 'bereit' : 'aus', email: session?.user.email ?? null });

  supabase.auth.onAuthStateChange(async (event, s) => {
    const prevUser = session?.user.id;
    session = s;
    setStatus({ email: s?.user.email ?? null, state: s ? 'bereit' : 'aus', error: null });
    if (event === 'SIGNED_IN' && s && s.user.id !== prevUser) {
      // first login on this device (or another account): upload everything local, download everything remote
      if ((await getSetting<string | null>('sync.user', null)) !== s.user.id) {
        await resetCursors();
        await setSetting('sync.user', s.user.id);
      }
      setTimeout(syncNow, 0);
    }
  });

  onLocalChange(() => {
    clearTimeout(debounce);
    debounce = setTimeout(syncNow, 1500);
  });
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && syncNow());
  window.addEventListener('online', () => syncNow());
  setInterval(() => document.visibilityState === 'visible' && syncNow(), 60_000);
  if (session) syncNow();
}

export async function signIn(email: string, password: string) {
  const { error } = await supabase!.auth.signInWithPassword({ email, password });
  if (error) throw new Error(translate(error.message));
}
export async function signUp(email: string, password: string) {
  const { data, error } = await supabase!.auth.signUp({ email, password });
  if (error) throw new Error(translate(error.message));
  return { needsConfirmation: !data.session };
}
export async function signOut() {
  await supabase!.auth.signOut();
  await setSetting('sync.user', null);
  await resetCursors();
}

function translate(msg: string) {
  if (/invalid login/i.test(msg)) return 'E-Mail oder Passwort falsch.';
  if (/email not confirmed/i.test(msg)) return 'Bitte bestätige zuerst deine E-Mail (Link im Postfach).';
  if (/already registered/i.test(msg)) return 'Für diese E-Mail gibt es schon ein Konto. Bitte anmelden.';
  if (/password should be/i.test(msg)) return 'Das Passwort muss mindestens 6 Zeichen haben.';
  return msg;
}
