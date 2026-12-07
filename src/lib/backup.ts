import { db, TABLES, setSetting } from '../db/schema';
import { today } from './dates';

export async function exportBackup() {
  const data: Record<string, unknown[]> = {};
  for (const t of TABLES) data[t] = await db.table(t).toArray();
  const json = JSON.stringify({ app: 'lifeos', version: 1, exportedAt: new Date().toISOString(), data }, null, 2);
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

export async function importBackup(file: File) {
  const parsed = JSON.parse(await file.text());
  if (parsed?.app !== 'lifeos' || typeof parsed.data !== 'object') throw new Error('Keine gültige LifeOS-Sicherung');
  await db.transaction('rw', TABLES.map((t) => db.table(t)), async () => {
    for (const t of TABLES) {
      await db.table(t).clear();
      const rows = parsed.data[t];
      if (Array.isArray(rows) && rows.length) await db.table(t).bulkAdd(rows);
    }
  });
}

export async function wipeAll() {
  await db.transaction('rw', TABLES.map((t) => db.table(t)), async () => {
    for (const t of TABLES) await db.table(t).clear();
  });
}
