import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Project, type ProjectStatus } from '../db/schema';
import { Button, Empty, Input, Label, Segmented, Sheet, Textarea, COLORS } from './ui';
import { addTodo, currentKey } from '../lib/todos';
import { fmt } from '../lib/dates';
import { deleteWithUndo } from '../lib/undo';

/** Ideas are stored in the `projects` table (type 'idee'); older 'projekt' rows are shown too. */
const STATUS_LABEL: Record<ProjectStatus, string> = { aktiv: 'Offen', pausiert: 'Später', fertig: 'Umgesetzt' };
const ORDER: ProjectStatus[] = ['aktiv', 'pausiert', 'fertig'];

export function IdeaList() {
  const ideas = useLiveQuery(() => db.projects.toArray(), []);
  const [name, setName] = useState('');
  const [open, setOpen] = useState<Project | null>(null);
  const [query, setQuery] = useState('');

  async function add() {
    if (!name.trim()) return;
    await db.projects.add({ name: name.trim(), type: 'idee', status: 'aktiv', color: COLORS[4], createdAt: new Date().toISOString() } as Project);
    setName('');
  }

  if (!ideas) return null;
  const filtered = ideas.filter((i) => !query || `${i.name} ${i.description ?? ''}`.toLowerCase().includes(query.toLowerCase()));

  return (
    <>
      <div className="flex gap-2">
        <Input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} placeholder="💡 Neue Idee festhalten …" enterKeyHint="done" />
        <Button onClick={add} disabled={!name.trim()}>+</Button>
      </div>
      {ideas.length > 5 && <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="🔍 Suchen" />}
      {ideas.length === 0 ? (
        <Empty icon="💡" text="Halte hier deine Ideen fest, bevor sie verloren gehen." />
      ) : (
        ORDER.map((status) => {
          const items = filtered.filter((i) => i.status === status).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
          if (!items.length) return null;
          return (
            <section key={status} className="rounded-2xl border border-line bg-card p-4">
              <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">
                {STATUS_LABEL[status]} · {items.length}
              </h2>
              <ul className="-my-2 divide-y divide-line">
                {items.map((i) => (
                  <li key={i.id}>
                    <button onClick={() => setOpen(i)} className="w-full py-2.5 text-left">
                      <div className={status === 'fertig' ? 'text-muted line-through' : 'font-medium'}>{i.name}</div>
                      <div className="truncate text-xs text-muted">
                        {fmt(i.createdAt, 'd. MMM yyyy')}
                        {i.description && ` · ${i.description}`}
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      )}
      {open && <IdeaSheet idea={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function IdeaSheet({ idea, onClose }: { idea: Project; onClose: () => void }) {
  const [name, setName] = useState(idea.name);
  const [description, setDescription] = useState(idea.description ?? '');
  const [status, setStatus] = useState<ProjectStatus>(idea.status);
  const [planned, setPlanned] = useState(false);

  async function save() {
    if (name.trim()) await db.projects.update(idea.id, { name: name.trim(), description: description.trim() || undefined, status });
    onClose();
  }

  return (
    <Sheet open onClose={save} title="Idee">
      <Label text="Idee">
        <Input value={name} onChange={(e) => setName(e.target.value)} />
      </Label>
      <Label text="Details">
        <Textarea rows={5} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Was, warum, wie …" />
      </Label>
      <Label text="Status">
        <Segmented value={status} onChange={setStatus} options={ORDER.map((s) => ({ value: s, label: STATUS_LABEL[s] }))} />
      </Label>
      <Button
        variant="secondary"
        className="w-full"
        disabled={planned}
        onClick={async () => {
          await addTodo(name, 'week', currentKey('week'));
          setPlanned(true);
        }}
      >
        {planned ? '✓ Als Todo für diese Woche geplant' : '📋 Als Todo für diese Woche planen'}
      </Button>
      <div className="grid grid-cols-2 gap-2">
        <Button
          variant="danger"
          onClick={async () => {
            onClose();
            await deleteWithUndo(`🗑 „${idea.name}“ gelöscht`, [{ table: db.projects, row: idea }]);
          }}
        >
          Löschen
        </Button>
        <Button onClick={save}>Speichern</Button>
      </div>
    </Sheet>
  );
}
