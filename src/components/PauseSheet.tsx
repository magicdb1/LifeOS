import { useState } from 'react';
import { addDays } from 'date-fns';
import { db, type Habit, type Pause } from '../db/schema';
import { fmt, iso, today } from '../lib/dates';
import { Button, Input, Label, Segmented, Sheet } from './ui';
import { toast } from '../lib/toast';

export const PAUSE_LABEL: Record<Pause['reason'], string> = { urlaub: '🌴 Urlaub', krank: '🤒 Krank', schild: '🛡️ Schild' };

/** Adds a pause (vacation / sick) to one habit or to all active ones. Paused days never break a streak. */
export function PauseSheet({ open, onClose, habit, initialReason = 'urlaub' }: { open: boolean; onClose: () => void; habit?: Habit; initialReason?: Pause['reason'] }) {
  const [reason, setReason] = useState<Pause['reason']>(initialReason);
  const [from, setFrom] = useState(today());
  const [to, setTo] = useState(initialReason === 'krank' ? today() : iso(addDays(new Date(), 6)));
  const [all, setAll] = useState(!habit);
  const valid = !!from && !!to && from <= to;

  async function save() {
    if (!valid) return;
    const targets = all || !habit ? await db.habits.where('archived').equals(0).toArray() : [habit];
    const pause: Pause = { from, to, reason };
    await db.transaction('rw', db.habits, () =>
      Promise.all(targets.map((h) => db.habits.update(h.id, { pauses: [...(h.pauses ?? []), pause].sort((a, b) => a.from.localeCompare(b.from)) }))),
    );
    toast(`${PAUSE_LABEL[reason]} eingetragen: ${from === to ? fmt(from, 'd. MMM') : `${fmt(from, 'd. MMM')} – ${fmt(to, 'd. MMM')}`}${targets.length > 1 ? ` für ${targets.length} Habits` : ''}. Deine Serie ist geschützt.`);
    onClose();
  }

  return (
    <Sheet open={open} onClose={onClose} title={habit ? 'Pause eintragen' : 'Pause für alle Habits'} closeLabel="Abbrechen">
      <Segmented<Pause['reason']>
        value={reason}
        onChange={(r) => {
          setReason(r);
          if (r === 'krank') { setFrom(today()); setTo(today()); }
        }}
        options={[
          { value: 'urlaub', label: PAUSE_LABEL.urlaub },
          { value: 'krank', label: PAUSE_LABEL.krank },
        ]}
      />
      <div className="grid grid-cols-2 gap-3">
        <Label text="Von">
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </Label>
        <Label text="Bis">
          <Input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
        </Label>
      </div>
      {habit && (
        <label className="flex items-center gap-3 text-sm">
          <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} className="h-5 w-5 accent-[var(--accent)]" />
          Für alle aktiven Habits
        </label>
      )}
      <p className="text-xs text-muted">
        An diesen Tagen zählt das Habit nicht: keine verpassten Tage, kein Ruhetag oder Freeze wird verbraucht, keine Erinnerung. Erledigst du es trotzdem, zählt es für die Serie.
      </p>
      <Button className="w-full" onClick={save} disabled={!valid}>
        Speichern
      </Button>
    </Sheet>
  );
}

/** Removes one pause from a habit. */
export function removePause(habit: Habit, p: Pause) {
  return db.habits.update(habit.id, { pauses: (habit.pauses ?? []).filter((x) => !(x.from === p.from && x.to === p.to && x.reason === p.reason)) });
}
