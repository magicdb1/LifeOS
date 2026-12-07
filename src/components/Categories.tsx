import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, categoryId, newCategoryId, type Category } from '../db/schema';
import { DEFAULT_CATEGORIES } from '../lib/lehre';
import { Button, Input, Sheet } from './ui';

/** Stored Bereiche, sorted. Empty array until the user (or an import) creates some. */
export function useCategories(): Category[] | undefined {
  return useLiveQuery(() => db.categories.orderBy('order').toArray(), []);
}

/** Names offered when choosing a Bereich: stored ones, otherwise the defaults. */
export function categoryNames(cats: Category[] | undefined) {
  return cats && cats.length ? cats.map((c) => c.name) : DEFAULT_CATEGORIES.map((c) => c.name);
}

/** Creates the default Bereiche (with weights) if none exist yet. */
export async function ensureCategories() {
  if ((await db.categories.count()) > 0) return;
  await db.categories.bulkAdd(DEFAULT_CATEGORIES.map((c) => ({ ...c, id: categoryId(c.name) })) as Category[]);
}

interface Row { id?: string; name: string; weight: string }

export function CategoriesSheet({ open, onClose, categories }: { open: boolean; onClose: () => void; categories: Category[] }) {
  const [rows, setRows] = useState<Row[]>(() =>
    (categories.length ? categories : DEFAULT_CATEGORIES.map((c) => ({ ...c, id: undefined }))).map((c) => ({ id: c.id, name: c.name, weight: String(c.weight) })),
  );
  const total = rows.reduce((s, r) => s + (Number(r.weight.replace(',', '.')) || 0), 0);
  const set = (i: number, p: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const move = (i: number, d: -1 | 1) =>
    setRows((rs) => {
      const j = i + d;
      if (j < 0 || j >= rs.length) return rs;
      const c = [...rs];
      [c[i], c[j]] = [c[j], c[i]];
      return c;
    });

  async function save() {
    const clean = rows.filter((r) => r.name.trim());
    // ids of Bereiche that will carry another name after this save: a new Bereich must not take them
    const reserved = new Set(clean.filter((r) => r.id && r.id !== categoryId(r.name)).map((r) => r.id!));
    await db.transaction('rw', db.categories, db.subjects, async () => {
      const keep = new Set<string>();
      for (const [order, r] of clean.entries()) {
        const weight = Number(r.weight.replace(',', '.')) || 0;
        const name = r.name.trim();
        if (r.id) {
          const old = categories.find((c) => c.id === r.id);
          if (old && old.name !== name) await db.subjects.where('category').equals(old.name).modify({ category: name }); // rename cascades
          await db.categories.update(r.id, { name, weight, order });
          keep.add(r.id);
        } else {
          const id = await newCategoryId(name, reserved);
          await db.categories.put({ id, name, weight, order } as Category);
          keep.add(id);
        }
      }
      for (const c of categories) if (!keep.has(c.id)) await db.categories.delete(c.id);
    });
    onClose();
  }

  return (
    <Sheet open={open} onClose={onClose} title="Bereiche & Gewichtung">
      <p className="text-sm text-muted">Jeder Bereich zählt mit seinem Prozentsatz zur Abschlussnote, wie im Schulportal. Bereiche ohne Noten werden weggelassen.</p>
      <ul className="space-y-2">
        {rows.map((r, i) => (
          <li key={i} className="flex items-center gap-2">
            <div className="flex flex-col text-[10px] leading-none text-muted">
              <button onClick={() => move(i, -1)} className="px-1">▲</button>
              <button onClick={() => move(i, 1)} className="px-1">▼</button>
            </div>
            <Input value={r.name} onChange={(e) => set(i, { name: e.target.value })} className="flex-1 !py-2" />
            <div className="relative w-20">
              <Input inputMode="decimal" value={r.weight} onChange={(e) => set(i, { weight: e.target.value })} className="!py-2 pr-6 text-right" />
              <span className="absolute right-2 top-1/2 -translate-y-1/2 text-sm text-muted">%</span>
            </div>
            <button onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))} className="px-1 text-lg text-muted" aria-label="Entfernen">
              ×
            </button>
          </li>
        ))}
      </ul>
      <div className="flex items-center justify-between text-sm">
        <button className="text-accent" onClick={() => setRows((rs) => [...rs, { name: '', weight: '0' }])}>
          + Bereich
        </button>
        <span className={total === 100 ? 'text-muted' : 'text-amber-400'}>Total {total}%</span>
      </div>
      <Button className="w-full" onClick={save}>
        Speichern
      </Button>
    </Sheet>
  );
}
