import { useRef, useState, type PointerEvent } from 'react';
import { toast } from '../lib/toast';
import { db, type Todo, type TodoScope } from '../db/schema';
import { Button, Input, Label, Sheet, Textarea, haptic } from './ui';
import { addTodo, currentKey, keyLabel, moveTodos, shiftKey, toggleTodo } from '../lib/todos';

export function TodoAdd({ scope, period, placeholder }: { scope: TodoScope; period: string; placeholder?: string }) {
  const [title, setTitle] = useState('');
  async function add() {
    if (!title.trim()) return;
    await addTodo(title, scope, period);
    setTitle('');
  }
  return (
    <div className="flex gap-2">
      <Input value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} placeholder={placeholder ?? 'Neues Todo …'} enterKeyHint="done" />
      <Button onClick={add} disabled={!title.trim()} aria-label="Hinzufügen">
        +
      </Button>
    </div>
  );
}

/** Delete with a 5-second "Rückgängig" in the toast. */
export async function deleteTodoWithUndo(todo: Todo) {
  await db.todos.delete(todo.id);
  toast(`🗑 „${todo.title}“ gelöscht`, {
    ms: 5000,
    action: {
      label: 'Rückgängig',
      run: async () => {
        await db.todos.put(todo); // re-created rows get a newer timestamp, so they win over the tombstone
        await db.tombstones.delete(['todos', todo.id]);
      },
    },
  });
}

const SWIPE = 80; // px needed to trigger

export function TodoItem({ todo, hint }: { todo: Todo; hint?: string }) {
  const [editing, setEditing] = useState(false);
  const [pop, setPop] = useState(false);
  const [dx, setDx] = useState(0);
  const drag = useRef<{ x: number; y: number; active: boolean; dx: number } | null>(null);
  const justSwiped = useRef(false);

  const toggle = () => {
    haptic();
    setPop(!todo.done);
    toggleTodo(todo);
  };

  function down(e: PointerEvent) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    drag.current = { x: e.clientX, y: e.clientY, active: false, dx: 0 };
  }
  function move(e: PointerEvent) {
    const d = drag.current;
    if (!d) return;
    const mx = e.clientX - d.x, my = e.clientY - d.y;
    if (!d.active) {
      if (Math.abs(my) > 10 && Math.abs(my) > Math.abs(mx)) { drag.current = null; return; } // vertical scroll
      if (Math.abs(mx) < 10) return;
      d.active = true;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
    d.dx = Math.max(-140, Math.min(140, mx));
    setDx(d.dx);
  }
  function up() {
    const d = drag.current;
    drag.current = null;
    if (!d?.active) return;
    if (d.dx > SWIPE) toggle();
    else if (d.dx < -SWIPE) { haptic(); deleteTodoWithUndo(todo); }
    setDx(0);
    // ignore the click a mouse drag produces on release
    justSwiped.current = true;
    setTimeout(() => (justSwiped.current = false), 80);
  }

  const reveal = Math.min(1, Math.abs(dx) / SWIPE);
  return (
    <li className="relative overflow-hidden">
      {dx !== 0 && (
        <div className={`absolute inset-0 flex items-center px-4 text-sm font-semibold ${dx > 0 ? 'justify-start bg-accent text-black' : 'justify-end bg-rose-500 text-white'}`} style={{ opacity: 0.35 + reveal * 0.65 }}>
          {dx > 0 ? (todo.done ? '↺ Wieder offen' : '✓ Erledigt') : '🗑 Löschen'}
        </div>
      )}
      <div
        className="relative flex items-start gap-3 bg-card py-2.5"
        style={{ transform: dx ? `translateX(${dx}px)` : undefined, transition: drag.current?.active ? 'none' : 'transform 0.2s', touchAction: 'pan-y' }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => { drag.current = null; setDx(0); }}
        onClickCapture={(e) => {
          if (justSwiped.current) { e.stopPropagation(); e.preventDefault(); }
        }}
      >
      <button
        onClick={toggle}
        className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 text-xs font-bold ${todo.done ? 'border-accent bg-accent text-black' : 'border-muted'} ${pop && todo.done ? 'animate-pop' : ''}`}
        aria-label={todo.done ? 'Als offen markieren' : 'Erledigt'}
      >
        {todo.done ? '✓' : ''}
      </button>
      <button className="min-w-0 flex-1 text-left" onClick={() => setEditing(true)}>
        <div className={`leading-snug ${todo.done ? 'text-muted line-through' : ''}`}>{todo.title}</div>
        {(hint || todo.note) && <div className="truncate text-xs text-muted">{[hint, todo.note].filter(Boolean).join(' · ')}</div>}
      </button>
      </div>
      {editing && <TodoSheet todo={todo} onClose={() => setEditing(false)} />}
    </li>
  );
}

function TodoSheet({ todo, onClose }: { todo: Todo; onClose: () => void }) {
  const [title, setTitle] = useState(todo.title);
  const [note, setNote] = useState(todo.note ?? '');
  const targets: { label: string; scope: TodoScope; period: string }[] = [
    { label: 'Heute', scope: 'day', period: currentKey('day') },
    { label: 'Morgen', scope: 'day', period: shiftKey('day', currentKey('day'), 1) },
    { label: 'Diese Woche', scope: 'week', period: currentKey('week') },
    { label: 'Nächste Woche', scope: 'week', period: shiftKey('week', currentKey('week'), 1) },
    { label: 'Dieser Monat', scope: 'month', period: currentKey('month') },
    { label: 'Nächster Monat', scope: 'month', period: shiftKey('month', currentKey('month'), 1) },
  ];

  async function save() {
    if (title.trim()) await db.todos.update(todo.id, { title: title.trim(), note: note.trim() || undefined });
    onClose();
  }

  return (
    <Sheet open onClose={save} title="Todo">
      <Label text="Titel">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} />
      </Label>
      <Label text="Notiz">
        <Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="optional" />
      </Label>
      <div>
        <div className="mb-1 text-xs font-medium text-muted">Verschieben · jetzt: {keyLabel(todo.scope, todo.period)}</div>
        <div className="grid grid-cols-2 gap-2">
          {targets.map((t) => {
            const active = t.scope === todo.scope && t.period === todo.period;
            return (
              <button
                key={t.label}
                disabled={active}
                onClick={async () => {
                  await moveTodos([todo.id], t.scope, t.period);
                  await save();
                }}
                className={`rounded-xl px-3 py-2 text-sm ${active ? 'bg-accent/20 text-accent' : 'bg-card2'}`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 pt-1">
        <Button
          variant="danger"
          onClick={async () => {
            onClose();
            await deleteTodoWithUndo(todo);
          }}
        >
          Löschen
        </Button>
        <Button onClick={save}>Speichern</Button>
      </div>
    </Sheet>
  );
}
