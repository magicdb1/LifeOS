import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { db, type Grade } from '../db/schema';
import { Button, Card, Empty, Page, Stat, PageSkeleton } from '../components/ui';
import { confirmDialog } from '../lib/dialog';
import { GradeForm, LearnList, SubjectForm } from '../components/LehreForms';
import { ExamsCard } from '../components/Exams';
import { formatGrade, gradeColor, roundGrade, weightedAverage } from '../lib/grades';
import { useSettings } from '../lib/hooks';
import { fmt } from '../lib/dates';

export default function SubjectDetail() {
  const id = useParams().id!;
  const nav = useNavigate();
  const { rounding } = useSettings();
  const subject = useLiveQuery(() => db.subjects.get(id), [id]);
  const grades = useLiveQuery(() => db.grades.where('subjectId').equals(id).sortBy('date'), [id]);
  const learn = useLiveQuery(() => db.learnItems.where('subjectId').equals(id).toArray(), [id]);
  const allSubjects = useLiveQuery(() => db.subjects.toArray(), []);
  const [edit, setEdit] = useState<{ kind: 'subject' } | { kind: 'grade'; grade?: Grade } | null>(null);
  const [k, setK] = useState(0);
  if (!subject || !grades || !learn || !allSubjects) return <PageSkeleton cards={3} />;

  const avg = weightedAverage(grades);
  // running average for chart
  const chart = grades.map((g, i) => ({ date: fmt(g.date, 'd.M.'), note: g.value, schnitt: Math.round(weightedAverage(grades.slice(0, i + 1))! * 100) / 100 }));
  // what grade is needed for next 0.5 step (with weight 1)
  const target = avg !== null ? Math.min(6, roundGrade(avg, 0.5) + 0.5) : null;
  const sumW = grades.reduce((s, g) => s + g.weight, 0);
  const sumV = grades.reduce((s, g) => s + g.value * g.weight, 0);
  const needed = target !== null ? (target - 0.25) * (sumW + 1) - sumV : null;

  async function remove() {
    if (!(await confirmDialog(`„${subject!.name}“ löschen?`, `Das Fach und ${grades!.length} ${grades!.length === 1 ? 'Note' : 'Noten'} werden endgültig gelöscht.`))) return;
    await db.transaction('rw', [db.subjects, db.grades, db.learnItems, db.exams], async () => {
      await db.exams.where('subjectId').equals(id).modify({ subjectId: undefined });
      await db.grades.where('subjectId').equals(id).delete();
      await db.learnItems.where('subjectId').equals(id).modify({ subjectId: undefined });
      await db.subjects.delete(id);
    });
    nav('/lehre');
  }

  return (
    <Page title={subject.name} subtitle={`${subject.category}${subject.semester ? ` · ${subject.semester}. Semester` : ''}`} back="/lehre">
      <div className="grid grid-cols-3 gap-3">
        <Stat label="Zeugnisnote" value={formatGrade(avg, rounding)} className={gradeColor(avg)} />
        <Stat label="Exakt" value={avg === null ? '–' : avg.toFixed(2)} />
        <Stat label="Noten" value={grades.length} />
      </div>
      {needed !== null && target !== null && avg !== null && roundGrade(avg, 0.5) < 6 && (
        <p className="rounded-xl bg-card2 p-3 text-sm text-muted">
          🎯 Für eine {target.toFixed(1)} brauchst du bei der nächsten Note (Gewicht 1) mindestens{' '}
          <b className="text-fg">{needed <= 1 ? '1.0' : needed > 6 ? 'mehr als 6 – braucht mehrere Noten' : (Math.ceil(needed * 10) / 10).toFixed(1)}</b>.
        </p>
      )}

      {grades.length >= 2 && (
        <Card title="Verlauf">
          <div className="h-48">
            <ResponsiveContainer>
              <LineChart data={chart} margin={{ top: 5, right: 5, left: -25, bottom: 0 }}>
                <CartesianGrid stroke="var(--line)" strokeDasharray="3 3" />
                <XAxis dataKey="date" tick={{ fill: 'var(--muted)', fontSize: 11 }} stroke="var(--line)" />
                <YAxis domain={[1, 6]} ticks={[1, 2, 3, 4, 5, 6]} tick={{ fill: 'var(--muted)', fontSize: 11 }} stroke="var(--line)" />
                <ReferenceLine y={4} stroke="#f43f5e" strokeDasharray="4 4" />
                <Tooltip contentStyle={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 12 }} />
                <Line type="monotone" dataKey="note" name="Note" stroke="var(--muted)" dot={{ r: 3 }} strokeWidth={1} />
                <Line type="monotone" dataKey="schnitt" name="Schnitt" stroke="var(--accent)" dot={false} strokeWidth={2.5} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}

      <ExamsCard subjectId={id} />

      <Card title="Noten" action={<button className="text-sm text-accent" onClick={() => { setK((x) => x + 1); setEdit({ kind: 'grade' }); }}>+ Note</button>}>
        {grades.length === 0 ? (
          <Empty icon="📄" text="Noch keine Noten." />
        ) : (
          <ul className="-my-2 divide-y divide-line">
            {[...grades].reverse().map((g) => (
              <li key={g.id}>
                <button className="flex w-full items-center justify-between py-2.5 text-left" onClick={() => { setK((x) => x + 1); setEdit({ kind: 'grade', grade: g }); }}>
                  <div className="min-w-0">
                    <div className="truncate">{g.title || 'Note'}</div>
                    <div className="text-xs text-muted">
                      {fmt(g.date)} · Gewicht {g.weight}
                      {g.semester ? ` · Sem. ${g.semester}` : ''}
                    </div>
                  </div>
                  <span className={`text-lg font-bold tabular-nums ${gradeColor(g.value)}`}>{g.value}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Lernziele">
        <LearnList items={learn} subjects={allSubjects} subjectId={id} />
      </Card>

      <div className="grid grid-cols-2 gap-3">
        <Button variant="secondary" onClick={() => { setK((x) => x + 1); setEdit({ kind: 'subject' }); }}>Fach bearbeiten</Button>
        <Button variant="danger" onClick={remove}>Fach löschen</Button>
      </div>

      <SubjectForm key={`s${k}`} open={edit?.kind === 'subject'} onClose={() => setEdit(null)} subject={subject} />
      <GradeForm key={`g${k}`} open={edit?.kind === 'grade'} onClose={() => setEdit(null)} subjects={allSubjects} subjectId={id} grade={edit?.kind === 'grade' ? edit.grade : undefined} />
    </Page>
  );
}
