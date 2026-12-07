import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { subDays } from 'date-fns';
import { db, type Exam, type Subject } from '../db/schema';
import { Button, Card, Input, Label, Select, Sheet, Textarea } from './ui';
import { GradeForm } from './LehreForms';
import { ExamQuickAdd } from './ExamQuickAdd';
import { countdown, daysUntil, urgency, useUngradedExams, useUpcomingExams } from '../lib/exams';
import { addTodo } from '../lib/todos';
import { fmt, iso, today } from '../lib/dates';
import { deleteWithUndo } from '../lib/undo';

const subjectLabel = (subjects: Subject[], id?: string) => subjects.find((s) => s.id === id)?.name;

export function ExamForm({ exam, subjectId, onClose }: { exam?: Exam; subjectId?: string; onClose: () => void }) {
  const subjects = useLiveQuery(() => db.subjects.orderBy('name').toArray(), []) ?? [];
  const [sid, setSid] = useState(exam?.subjectId ?? subjectId ?? '');
  const [title, setTitle] = useState(exam?.title ?? '');
  const [date, setDate] = useState(exam?.date ?? '');
  const [time, setTime] = useState(exam?.time ?? '');
  const [note, setNote] = useState(exam?.note ?? '');
  const [studyTodo, setStudyTodo] = useState(!exam);

  const subjectName = subjectLabel(subjects, sid);
  const label = title.trim() || (subjectName ? `Prüfung ${subjectName}` : '');
  const canSave = !!date && !!label;

  async function save() {
    if (!canSave) return;
    const data = { title: label, date, time: time || undefined, subjectId: sid || undefined, note: note.trim() || undefined };
    if (exam) await db.exams.update(exam.id, data);
    else {
      await db.exams.add({ ...data, createdAt: new Date().toISOString() } as Exam);
      if (studyTodo) {
        const dayBefore = iso(subDays(new Date(`${date}T12:00:00`), 1));
        await addTodo(`Lernen: ${label}`, 'day', dayBefore < today() ? today() : dayBefore);
      }
    }
    onClose();
  }

  return (
    <Sheet open onClose={onClose} title={exam ? 'Prüfung bearbeiten' : 'Neue Prüfung'}>
      <Label text="Fach">
        <Select value={sid} onChange={(e) => setSid(e.target.value)}>
          <option value="">– kein Fach –</option>
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Select>
      </Label>
      <Label text="Titel">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={subjectName ? `Prüfung ${subjectName}` : 'z.B. Prüfung Kapitel 3'} />
      </Label>
      <div className="grid grid-cols-2 gap-3">
        <Label text="Datum">
          <Input type="date" value={date} min={exam ? undefined : today()} onChange={(e) => setDate(e.target.value)} />
        </Label>
        <Label text="Uhrzeit (optional)">
          <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </Label>
      </div>
      <Label text="Stoff / Notizen">
        <Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="z.B. Kapitel 3–5, Taschenrechner mitnehmen" />
      </Label>
      {!exam && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={studyTodo} onChange={(e) => setStudyTodo(e.target.checked)} className="h-5 w-5 accent-[var(--accent)]" />
          Lern-Todo am Vortag erstellen
        </label>
      )}
      <Button className="w-full" onClick={save} disabled={!canSave}>
        Speichern
      </Button>
      {exam && (
        <Button
          variant="danger"
          className="w-full"
          onClick={async () => {
            onClose();
            // its open "Lernen: …" todo goes too
            const studyTodos = await db.todos.filter((t) => !t.done && t.scope === 'day' && t.title === `Lernen: ${exam.title}`).toArray();
            await deleteWithUndo(`🗑 „${exam.title}“ gelöscht${studyTodos.length ? ' (mit Lern-Todo)' : ''}`, [
              { table: db.exams, row: exam },
              ...studyTodos.map((t) => ({ table: db.todos, row: t })),
            ]);
          }}
        >
          Prüfung löschen
        </Button>
      )}
    </Sheet>
  );
}

function ExamRow({ exam, subjects, onOpen }: { exam: Exam; subjects: Subject[]; onOpen: () => void }) {
  const subject = subjectLabel(subjects, exam.subjectId);
  return (
    <li>
      <button onClick={onOpen} className="flex w-full items-center gap-3 py-2.5 text-left">
        <span className={`w-24 shrink-0 rounded-lg px-2 py-1 text-center text-xs font-semibold ${urgency(exam.date)}`}>{countdown(exam.date)}</span>
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium">{exam.title}</div>
          <div className="truncate text-xs text-muted">
            {fmt(exam.date, 'EEE d. MMM')}
            {exam.time && ` · ${exam.time}`}
            {subject && !exam.title.includes(subject) && ` · ${subject}`}
            {exam.note && ` · ${exam.note}`}
          </div>
        </div>
      </button>
    </li>
  );
}

/**
 * Upcoming exams with countdown, plus past exams waiting for their grade.
 * `withinDays` limits the list (used on the Heute page); `subjectId` filters to one subject.
 */
export function ExamsCard({ subjectId, withinDays, hideWhenEmpty = false, quickAdd = false }: { subjectId?: string; withinDays?: number; hideWhenEmpty?: boolean; quickAdd?: boolean }) {
  const upcoming = useUpcomingExams(subjectId);
  const ungraded = useUngradedExams(subjectId);
  const subjects = useLiveQuery(() => db.subjects.toArray(), []);
  const [edit, setEdit] = useState<{ exam?: Exam } | null>(null);
  const [grading, setGrading] = useState<Exam | null>(null);

  if (!upcoming || !ungraded || !subjects) return null;
  const shown = withinDays === undefined ? upcoming : upcoming.filter((e) => daysUntil(e.date) <= withinDays);
  const pending = withinDays === undefined ? ungraded : ungraded.filter((e) => daysUntil(e.date) >= -withinDays);
  if (hideWhenEmpty && !shown.length && !pending.length) return null;

  return (
    <Card
      title="📝 Prüfungen"
      action={
        !quickAdd && (
          <button className="text-sm text-accent" onClick={() => setEdit({})}>
            + Prüfung
          </button>
        )
      }
    >
      {!quickAdd && shown.length === 0 && pending.length === 0 && <p className="text-sm text-muted">Keine Prüfungen eingetragen.</p>}
      {shown.length > 0 && (
        <ul className="-my-2 divide-y divide-line">
          {shown.map((e) => (
            <ExamRow key={e.id} exam={e} subjects={subjects} onOpen={() => setEdit({ exam: e })} />
          ))}
        </ul>
      )}
      {withinDays !== undefined && upcoming.length > shown.length && (
        <p className="mt-2 text-xs text-muted">+ {upcoming.length - shown.length} weitere später</p>
      )}
      {pending.length > 0 && (
        <div className={shown.length ? 'mt-3 border-t border-line pt-3' : ''}>
          <div className="mb-1 text-xs font-medium text-muted">Vorbei – Note schon da?</div>
          <ul className="space-y-2">
            {pending.map((e) => (
              <li key={e.id} className="flex items-center gap-2">
                <button className="min-w-0 flex-1 truncate text-left text-sm" onClick={() => setEdit({ exam: e })}>
                  {e.title} <span className="text-muted">· {fmt(e.date, 'd. MMM')}</span>
                </button>
                <button className="shrink-0 rounded-lg bg-accent px-2.5 py-1 text-xs font-semibold text-black" onClick={() => setGrading(e)}>
                  Note eintragen
                </button>
                <button className="shrink-0 px-1 text-muted" title="Ohne Note abhaken" onClick={() => db.exams.update(e.id, { gradeId: 'none' })}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {quickAdd && (
        <div className={shown.length || pending.length ? 'mt-4 border-t border-line pt-4' : ''}>
          <ExamQuickAdd subjects={subjects} />
        </div>
      )}
      {edit && <ExamForm exam={edit.exam} subjectId={subjectId} onClose={() => setEdit(null)} />}
      {grading && (
        <GradeForm
          open
          subjects={subjects}
          subjectId={grading.subjectId}
          initial={{ date: grading.date, title: grading.title }}
          onSaved={(gradeId) => db.exams.update(grading.id, { gradeId })}
          onClose={() => setGrading(null)}
        />
      )}
    </Card>
  );
}
