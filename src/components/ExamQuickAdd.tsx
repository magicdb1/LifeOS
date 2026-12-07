import { useState } from 'react';
import { subDays } from 'date-fns';
import { db, type Exam, type Subject } from '../db/schema';
import { Button, Input, Select } from './ui';
import { addTodo } from '../lib/todos';
import { iso, today } from '../lib/dates';

/** Inline form: pick a subject and a date, done. Creates the exam (and a study todo the day before). */
export function ExamQuickAdd({ subjects }: { subjects: Subject[] }) {
  const sorted = [...subjects].sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true }));
  const [sid, setSid] = useState('');
  const [date, setDate] = useState('');
  const [studyTodo, setStudyTodo] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);

  async function add() {
    const subject = sorted.find((s) => s.id === sid);
    if (!subject || !date) return;
    const title = `Prüfung ${subject.name}`;
    await db.exams.add({ title, date, subjectId: sid, createdAt: new Date().toISOString() } as Exam);
    if (studyTodo) {
      const dayBefore = iso(subDays(new Date(`${date}T12:00:00`), 1));
      await addTodo(`Lernen: ${title}`, 'day', dayBefore < today() ? today() : dayBefore);
    }
    setMsg(`✅ ${subject.name.split(' ')[0]} am ${date.split('-').reverse().join('.')} eingetragen`);
    setSid('');
    setDate('');
    setTimeout(() => setMsg(null), 3000);
  }

  return (
    <div className="space-y-2">
      <div className="text-sm text-muted">Neue Prüfung eintragen</div>
      <Select value={sid} onChange={(e) => setSid(e.target.value)}>
          <option value="">Fach wählen …</option>
          {sorted.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Select>
      <div className="flex gap-2">
        <Input type="date" aria-label="Datum der Prüfung" value={date} min={today()} onChange={(e) => setDate(e.target.value)} className="min-w-0 flex-1" />
        <Button onClick={add} disabled={!sid || !date}>
          Eintragen
        </Button>
      </div>
      <label className="flex items-center gap-2 text-sm text-muted">
        <input type="checkbox" checked={studyTodo} onChange={(e) => setStudyTodo(e.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />
        Lern-Todo am Vortag
      </label>
      {msg && <p className="text-center text-sm">{msg}</p>}
    </div>
  );
}
