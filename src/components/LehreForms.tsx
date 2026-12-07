import { useState } from 'react';
import { db, newCategoryId, type Category, type Grade, type LearnItem, type Subject, type SubjectCategory } from '../db/schema';
import { Button, Input, Label, Select, Sheet } from './ui';
import { categoryNames, ensureCategories, useCategories } from './Categories';
import { today } from '../lib/dates';
import { parseGrade } from '../lib/grades';
import { announce, xpForGrade } from '../lib/achievements';
import { deleteWithUndo } from '../lib/undo';

export function SubjectForm({ open, onClose, subject }: { open: boolean; onClose: () => void; subject?: Subject }) {
  const cats = categoryNames(useCategories());
  const [name, setName] = useState(subject?.name ?? '');
  const [category, setCategory] = useState<SubjectCategory>(subject?.category ?? cats[1] ?? cats[0]);
  const [semester, setSemester] = useState(subject?.semester?.toString() ?? '');
  const [weight, setWeight] = useState(subject?.weight?.toString() ?? '1');

  async function save() {
    if (!name.trim()) return;
    const data = { name: name.trim(), category, semester: semester ? Number(semester) : undefined, weight: Number(weight.replace(',', '.')) || 1 };
    await ensureCategories();
    if (!(await db.categories.where('name').equals(category).count())) await db.categories.put({ id: await newCategoryId(category), name: category, weight: 0, order: 99 } as Category);
    if (subject) await db.subjects.update(subject.id, data);
    else await db.subjects.add(data as Subject);
    onClose();
  }

  return (
    <Sheet open={open} onClose={onClose} title={subject ? 'Fach bearbeiten' : 'Neues Fach'}>
      <Label text="Name">
        <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="z.B. Mathematik" />
      </Label>
      <Label text="Bereich">
        <Select value={category} onChange={(e) => setCategory(e.target.value as SubjectCategory)}>
          {[...new Set([...cats, category])].map((c) => (
            <option key={c}>{c}</option>
          ))}
        </Select>
      </Label>
      <div className="grid grid-cols-2 gap-3">
        <Label text="Semester (optional)">
          <Input inputMode="numeric" value={semester} onChange={(e) => setSemester(e.target.value.replace(/\D/g, ''))} placeholder="–" />
        </Label>
        <Label text="Gewicht im Bereich">
          <Input inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} />
        </Label>
      </div>
      <Button className="w-full" onClick={save} disabled={!name.trim()}>
        Speichern
      </Button>
    </Sheet>
  );
}

export function GradeForm({ open, onClose, subjects, grade, subjectId, initial, onSaved }: { open: boolean; onClose: () => void; subjects: Subject[]; grade?: Grade; subjectId?: string; initial?: { date?: string; title?: string }; onSaved?: (gradeId: string) => void }) {
  const [sid, setSid] = useState<string>(grade?.subjectId ?? subjectId ?? subjects[0]?.id ?? '');
  const [value, setValue] = useState(grade?.value.toString() ?? '');
  const [weight, setWeight] = useState(grade?.weight.toString() ?? '1');
  const [date, setDate] = useState(grade?.date ?? initial?.date ?? today());
  const [title, setTitle] = useState(grade?.title ?? initial?.title ?? '');
  const [semester, setSemester] = useState(grade?.semester?.toString() ?? '');
  const parsed = parseGrade(value);

  async function save() {
    if (sid === '' || parsed === null) return;
    const data = { subjectId: sid, value: parsed, weight: Number(weight.replace(',', '.')) || 1, date, title: title.trim(), semester: semester ? Number(semester) : undefined };
    if (grade) await db.grades.update(grade.id, data);
    else {
      const id = (await db.grades.add(data as Grade)) as string;
      onSaved?.(id);
      setValue('');
      setTitle('');
    }
    onClose();
    if (!grade) announce([`🎓 Note ${parsed} · +${xpForGrade(parsed)} XP`]).catch(() => {});
    else announce().catch(() => {});
  }

  return (
    <Sheet open={open} onClose={onClose} title={grade ? 'Note bearbeiten' : 'Neue Note'}>
      {subjects.length === 0 ? (
        <p className="text-sm text-muted">Lege zuerst ein Fach an.</p>
      ) : (
        <>
          <Label text="Fach">
            <Select value={sid} onChange={(e) => setSid(e.target.value)}>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.category})
                </option>
              ))}
            </Select>
          </Label>
          <div className="grid grid-cols-2 gap-3">
            <Label text="Note (1–6, auch 5.5 oder 5+)">
              <Input autoFocus inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} placeholder="5.5" className={value && parsed === null ? '!border-rose-500' : ''} />
            </Label>
            <Label text="Gewicht (1 = normal)">
              <Input inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} />
            </Label>
          </div>
          <Label text="Titel">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="z.B. Prüfung Kapitel 3" />
          </Label>
          <div className="grid grid-cols-2 gap-3">
            <Label text="Datum">
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value || today())} />
            </Label>
            <Label text="Semester">
              <Input inputMode="numeric" value={semester} onChange={(e) => setSemester(e.target.value.replace(/\D/g, ''))} placeholder="–" />
            </Label>
          </div>
          <Button className="w-full" onClick={save} disabled={sid === '' || parsed === null}>
            Speichern
          </Button>
          {grade && (
            <Button
              variant="danger"
              className="w-full"
              onClick={async () => {
                await db.grades.delete(grade.id);
                onClose();
              }}
            >
              Note löschen
            </Button>
          )}
        </>
      )}
    </Sheet>
  );
}

const NEXT: Record<LearnItem['status'], LearnItem['status']> = { offen: 'in Arbeit', 'in Arbeit': 'gelernt', gelernt: 'offen' };
const ICON: Record<LearnItem['status'], string> = { offen: '○', 'in Arbeit': '◐', gelernt: '●' };

export function LearnList({ items, subjects, subjectId }: { items: LearnItem[]; subjects: Subject[]; subjectId?: string }) {
  const [title, setTitle] = useState('');
  async function add() {
    if (!title.trim()) return;
    await db.learnItems.add({ title: title.trim(), status: 'offen', subjectId, date: today() } as LearnItem);
    setTitle('');
  }
  return (
    <div>
      <ul className="mb-3 divide-y divide-line">
        {items.map((it) => (
          <li key={it.id} className="flex items-center gap-3 py-2">
            <button onClick={() => db.learnItems.update(it.id, { status: NEXT[it.status] })} className={`text-xl ${it.status === 'gelernt' ? 'text-accent' : it.status === 'in Arbeit' ? 'text-amber-400' : 'text-muted'}`} aria-label={it.status}>
              {ICON[it.status]}
            </button>
            <div className="min-w-0 flex-1">
              <div className={`truncate ${it.status === 'gelernt' ? 'text-muted line-through' : ''}`}>{it.title}</div>
              {subjectId === undefined && it.subjectId && <div className="text-xs text-muted">{subjects.find((s) => s.id === it.subjectId)?.name}</div>}
            </div>
            <button onClick={() => deleteWithUndo(`🗑 „${it.title}“ gelöscht`, [{ table: db.learnItems, row: it }])} className="px-2 text-muted" aria-label="Löschen">
              ×
            </button>
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} placeholder="Leistungsziel / Thema hinzufügen" />
        <Button onClick={add} disabled={!title.trim()}>
          +
        </Button>
      </div>
      <p className="mt-2 text-xs text-muted">Tippe auf den Kreis: offen → in Arbeit → gelernt</p>
    </div>
  );
}
