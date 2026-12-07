import { useState } from 'react';
import { db, type Habit } from '../db/schema';
import { Button, ColorPicker, Input, Label, Sheet, COLORS } from './ui';

const EMOJIS = ['💪', '📚', '🏃', '💧', '🧘', '😴', '🥗', '✍️', '🎸', '💻', '🧹', '🚭', '🦷', '☀️', '🙏', '📵'];

export function HabitForm({ open, onClose, habit }: { open: boolean; onClose: () => void; habit?: Habit }) {
  const [name, setName] = useState(habit?.name ?? '');
  const [emoji, setEmoji] = useState(habit?.emoji ?? '💪');
  const [color, setColor] = useState(habit?.color ?? COLORS[0]);

  async function save() {
    if (!name.trim()) return;
    if (habit) await db.habits.update(habit.id, { name: name.trim(), emoji, color });
    else {
      const count = await db.habits.count();
      await db.habits.add({ name: name.trim(), emoji, color, createdAt: new Date().toISOString(), archived: 0, order: count } as Habit);
      setName('');
    }
    onClose();
  }

  return (
    <Sheet open={open} onClose={onClose} title={habit ? 'Habit bearbeiten' : 'Neues Habit'}>
      <Label text="Name">
        <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="z.B. 20 Min. lesen" onKeyDown={(e) => e.key === 'Enter' && save()} />
      </Label>
      <Label text="Symbol">
        <div className="flex flex-wrap gap-2">
          <Input value={emoji} onChange={(e) => setEmoji(e.target.value)} className="!w-14 text-center" maxLength={4} />
          {EMOJIS.map((e) => (
            <button key={e} type="button" onClick={() => setEmoji(e)} className={`h-11 w-11 rounded-xl text-xl ${emoji === e ? 'bg-accent/25' : 'bg-card2'}`}>
              {e}
            </button>
          ))}
        </div>
      </Label>
      <Label text="Farbe">
        <ColorPicker value={color} onChange={setColor} />
      </Label>
      <Button className="w-full" onClick={save} disabled={!name.trim()}>
        Speichern
      </Button>
    </Sheet>
  );
}
