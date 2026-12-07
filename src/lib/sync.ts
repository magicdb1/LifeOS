import { createClient, type Session } from '@supabase/supabase-js';
import { useSyncExternalStore } from 'react';
import { db, SYNCED_TABLES, getSetting, setSetting, keyFromId, markRemote, onLocalChange, rowId, type OutboxEntry, type SyncedTable } from '../db/schema';
import { observe, stamp } from '../db/clock';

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

/** Current state of every queued local change: the row, or a delete marker if it is gone. */
export async function collectOutbox() {
  const entries = await db.outbox.toArray();
  const records: RemoteRecord[] = [];
  const byTable = new Map<SyncedTable, OutboxEntry[]>();
  for (const e of entries) {
    if (!byTable.has(e.tbl)) byTable.set(e.tbl, []);
    byTable.get(e.tbl)!.push(e);
  }
  for (const [tbl, list] of byTable) {
    if (!SYNCED_TABLES.includes(tbl)) continue;
    const rows = await db.table(tbl).bulkGet(list.map((e) => keyFromId(tbl, e.id)));
    const tombs = await db.tombstones.bulkGet(list.map((e) => [tbl, e.id] as [string, string]));
    list.forEach((e, i) => {
      const row = rows[i];
      if (row) records.push({ tbl, id: e.id, data: row, deleted: false, updated_at: row.updatedAt ?? stamp() });
      else records.push({ tbl, id: e.id, data: null, deleted: true, updated_at: tombs[i]?.updatedAt ?? stamp() });
    });
  }
  return { entries, records };
}

/** Remove uploaded entries, unless the row changed again in the meantime (newer seq). */
export async function ackOutbox(entries: OutboxEntry[]) {
  await db.transaction('rw', db.outbox, db.tombstones, async () => {
    for (const e of entries) {
      const cur = await db.outbox.get([e.tbl, e.id]);
      if (cur && cur.seq === e.seq) {
        await db.outbox.delete([e.tbl, e.id]);
        await db.tombstones.delete([e.tbl, e.id]);
      }
    }
  });
}

/** Queue local rows for upload (first sign-in on this device; `since` for the one-time migration). */
export async function enqueueAll(since = 0) {
  const seq = stamp();
  const entries: OutboxEntry[] = [];
  for (const tbl of SYNCED_TABLES) {
    const rows = since ? await db.table(tbl).where('updatedAt').above(since).toArray() : await db.table(tbl).toArray();
    for (const r of rows) entries.push({ tbl, id: rowId(tbl, r), seq });
  }
  const tombs = since ? await db.tombstones.where('updatedAt').above(since).toArray() : await db.tombstones.toArray();
  for (const t of tombs) entries.push({ tbl: t.tbl, id: t.id, seq });
  await db.outbox.bulkPut(entries);
}

async function push(userId: string) {
  const { entries, records } = await collectOutbox();
  for (let i = 0; i < records.length; i += CHUNK) {
    const chunk = records.slice(i, i + CHUNK).map((r) => ({ ...r, user_id: userId }));
    const { error } = await supabase!.from('records').upsert(chunk, { onConflict: 'user_id,tbl,id' });
    if (error) throw new Error(error.message);
  }
  await ackOutbox(entries);
  return records.length;
}

const PAGE = 1000; // Supabase returns at most 1000 rows per request

/**
 * Reads all rows from `since` on, page by page. Pages continue from the last server_ts seen
 * (not from a row offset), so a row edited on another device while paging cannot shift the
 * remaining rows and make one of them be skipped.
 */
export async function fetchAllSince(
  since: string,
  fetchPage: (cursor: string, skip: number, size: number) => Promise<RemoteRecord[]>,
): Promise<RemoteRecord[]> {
  const rows: RemoteRecord[] = [];
  let cursor = since;
  let skip = 0; // rows with server_ts === cursor that were already read
  for (;;) {
    const page = await fetchPage(cursor, skip, PAGE);
    rows.push(...page);
    if (page.length < PAGE) return rows;
    const last = page[page.length - 1].server_ts!;
    if (last === cursor) skip += page.length;
    else {
      cursor = last;
      skip = page.filter((r) => r.server_ts === last).length;
    }
  }
}

async function pull() {
  const lastPull = await getSetting<string | null>('sync.lastPull', null);
  // small overlap: rows committed slightly out of order are not missed (applying twice is harmless)
  const since = lastPull ? new Date(Date.parse(lastPull) - 10_000).toISOString() : '1970-01-01T00:00:00Z';
  const rows = await fetchAllSince(since, async (cursor, skip, size) => {
    const { data, error } = await supabase!
      .from('records')
      .select('tbl,id,data,deleted,updated_at,server_ts')
      .gte('server_ts', cursor)
      .order('server_ts')
      .order('tbl')
      .order('id')
      .range(skip, skip + size - 1);
    if (error) throw new Error(error.message);
    return (data ?? []) as RemoteRecord[];
  });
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
      observe(r.updated_at); // later local edits get a newer stamp, even if this clock is behind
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
let running: Promise<void> | null = null;
let again = false;
let debounce: ReturnType<typeof setTimeout> | undefined;
let session: Session | null = null;

/** Starts a sync, or (if one is running) asks it for another round. Resolves when the running sync is done. */
export function syncNow(): Promise<void> {
  if (!supabase || !session) return Promise.resolve();
  if (running) {
    again = true;
    return running;
  }
  if (!navigator.onLine) {
    setStatus({ state: 'offline' });
    return Promise.resolve();
  }
  running = runSync().finally(() => {
    running = null;
  });
  return running;
}

async function runSync() {
  setStatus({ state: 'läuft', error: null });
  try {
    do {
      again = false;
      if (!session) return; // signed out meanwhile
      await push(session.user.id);
      await pull();
    } while (again);
    const now = new Date().toISOString();
    await setSetting('sync.lastSync', now);
    setStatus({ state: 'bereit', lastSync: now });
  } catch (e) {
    setStatus({ state: navigator.onLine ? 'fehler' : 'offline', error: (e as Error).message });
  }
}

/** Waits until no sync is running any more. */
async function syncIdle() {
  while (running) await running;
}

/** Remove all synced data from this device (not from the server). */
export async function clearLocalData() {
  const tables = [...SYNCED_TABLES.map((t) => db.table(t)), db.tombstones, db.outbox];
  await db.transaction('rw', tables, async (tx) => {
    markRemote(tx); // no tombstones: this must not delete anything in the cloud
    for (const t of tables) await t.clear();
  });
  await setSetting('sync.lastPull', null);
}

/** Pending local changes not uploaded yet. */
export const pendingChanges = () => db.outbox.count();

/** Starts background sync. Call once on app start. */
export async function initSync() {
  if (!supabase) return;
  setStatus({ lastSync: await getSetting<string | null>('sync.lastSync', null) });
  // one-time switch from the old "lastPush" timestamp to the outbox queue
  if (!(await getSetting<boolean>('sync.outbox', false))) {
    // everything, not only rows after the old marker: edits stuck behind a marker from a fast clock get uploaded too
    // (the server ignores rows it already has in the same or a newer version)
    if (await getSetting<string | null>('sync.user', null)) await enqueueAll();
    await setSetting('sync.outbox', true);
  }
  const { data } = await supabase.auth.getSession();
  session = data.session;
  setStatus({ state: session ? 'bereit' : 'aus', email: session?.user.email ?? null });

  supabase.auth.onAuthStateChange(async (event, s) => {
    const prevUser = session?.user.id;
    session = s;
    setStatus({ email: s?.user.email ?? null, state: s ? 'bereit' : 'aus', error: null });
    if (event === 'SIGNED_IN' && s && s.user.id !== prevUser) {
      const known = await getSetting<string | null>('sync.user', null);
      if (known !== s.user.id) {
        // data kept from a different account must not end up in this one
        if (known) await clearLocalData();
        // first login on this device: upload what is here, download everything
        else await enqueueAll();
        await setSetting('sync.lastPull', null);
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
/**
 * keepData: data stays on this device for the same account (a different account signing in later
 * starts empty). Otherwise everything is uploaded first, then removed from this device.
 */
export async function signOut(keepData: boolean, beforeSignOut?: () => Promise<void>) {
  await syncNow();
  await syncIdle(); // a sync started earlier must not write into the device after it was cleared
  if (!keepData && (await pendingChanges()) > 0) {
    throw new Error('Es sind noch Änderungen nicht hochgeladen. Verbinde dich mit dem Internet und versuche es nochmal.');
  }
  // still signed in here (e.g. to remove this device's reminders, whose row belongs to this account)
  await beforeSignOut?.();
  await supabase!.auth.signOut();
  session = null; // no new sync can start from here on
  await syncIdle();
  if (!keepData) {
    await clearLocalData();
    await setSetting('sync.user', null);
    await setSetting('sync.lastSync', null);
  }
}

function translate(msg: string) {
  if (/invalid login/i.test(msg)) return 'E-Mail oder Passwort falsch.';
  if (/email not confirmed/i.test(msg)) return 'Bitte bestätige zuerst deine E-Mail (Link im Postfach).';
  if (/already registered/i.test(msg)) return 'Für diese E-Mail gibt es schon ein Konto. Bitte anmelden.';
  if (/password should be/i.test(msg)) return 'Das Passwort muss mindestens 6 Zeichen haben.';
  return msg;
}
