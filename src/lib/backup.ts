import { db, TABLES, SYNCED_TABLES, setSetting } from '../db/schema';
import { today } from './dates';
import { remapV1, writeTables, type TableData } from './migrate';

export async function exportBackup() {
  const data: Record<string, unknown[]> = {};
  for (const t of TABLES) data[t] = await db.table(t).toArray();
  // device-specific sync state is not part of a backup
  data.settings = (data.settings as { key: string }[]).filter((s) => !s.key.startsWith('sync.'));
  const json = JSON.stringify({ app: 'lifeos', version: 2, exportedAt: new Date().toISOString(), data }, null, 2);
  const name = `lifeos-backup-${today()}.json`;
  const file = new File([json], name, { type: 'application/json' });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
    } catch (e) {
      if ((e as Error).name === 'AbortError') return false;
      throw e;
    }
  } else {
    const url = URL.createObjectURL(file);
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  await setSetting('lastBackup', new Date().toISOString());
  return true;
}

/** Deletes all synced rows through the hooks, so the deletions are synchronised too. */
async function deleteSyncedRows() {
  await db.transaction('rw', SYNCED_TABLES.map((t) => db.table(t)), async () => {
    for (const t of SYNCED_TABLES) await db.table(t).toCollection().delete();
  });
}

export async function importBackup(file: File) {
  const parsed = JSON.parse(await file.text());
  if (parsed?.app !== 'lifeos' || typeof parsed.data !== 'object') throw new Error('Keine gültige LifeOS-Sicherung');
  let data = parsed.data as TableData;
  if (parsed.version === 1) data = remapV1(data);
  // fresh timestamps so restored rows win against other devices
  for (const t of SYNCED_TABLES) data[t] = (data[t] ?? []).map((r) => ({ ...r, updatedAt: undefined }));
  data.settings = (data.settings ?? []).filter((s) => !String(s.key).startsWith('sync.'));
  // one transaction: if writing the backup fails, nothing is deleted (and no deletions get synced)
  await db.transaction('rw', TABLES.map((t) => db.table(t)), async () => {
    await deleteSyncedRows();
    await writeTables(data);
  });
}

export async function wipeAll() {
  await deleteSyncedRows();
}
