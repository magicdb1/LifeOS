import type { Table } from 'dexie';
import { db } from '../db/schema';
import { toast } from './toast';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyTable = Table<any, string>;
export interface Removal { table: AnyTable; row: { id: string } }

/** Deletes rows together and offers "Rückgängig" in the toast for 5 seconds. */
export async function deleteWithUndo(text: string, items: Removal[]) {
  const tables = [...new Set(items.map((i) => i.table))];
  await db.transaction('rw', tables, async () => {
    for (const i of items) await i.table.delete(i.row.id);
  });
  toast(text, {
    ms: 5000,
    action: {
      label: 'Rückgängig',
      run: () => {
        // put stamps a new time, so the restored rows win over the delete on other devices
        db.transaction('rw', tables, async () => {
          for (const i of items) await i.table.put(i.row);
        }).catch(() => {});
      },
    },
  });
}
