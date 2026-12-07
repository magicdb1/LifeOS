import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/schema';
import { Button, Card, Empty, IconButton, Page, ProgressBar, Stat } from '../components/ui';
import { CATEGORIES, GradeForm, LearnList, SubjectForm } from '../components/LehreForms';
import { formatGrade, gradeColor } from '../lib/grades';
import { overall, semestersOf, subjectStats } from '../lib/lehre';
import { useSettings } from '../lib/hooks';
import { fmt } from '../lib/dates';

export default function Lehre() {
  const { rounding } = useSettings();
  const subjects = useLiveQuery(() => db.subjects.orderBy('name').toArray(), []);
  const grades = useLiveQuery(() => db.grades.toArray(), []);
  const learn = useLiveQuery(() => db.learnItems.toArray(), []);
  const [semester, setSemester] = useState<number | 'alle'>('alle');
  const [sheet, setSheet] = useState<'subject' | 'grade' | null>(null);
  const [k, setK] = useState(0);
  const open = (s: 'subject' | 'grade') => { setK((x) => x + 1); setSheet(s); };

  if (!subjects || !grades || !learn) return null;
  const stats = subjectStats(subjects, grades, rounding, semester);
  const total = overall(stats);
  const semesters = semestersOf(subjects, grades);
  const insufficient = stats.filter((s) => s.rounded !== null && s.rounded < 4).length;
  const recent = [...grades].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
  const learned = learn.filter((l) => l.status === 'gelernt').length;

  return (
    <Page title="Lehre" subtitle="Noten & Lernfortschritt" action={<IconButton onClick={() => open('grade')} aria-label="Note hinzufügen">+</IconButton>}>
      {subjects.length === 0 ? (
        <Empty icon="🎓" text="Lege deine Fächer an oder importiere deine Noten.">
          <div className="flex justify-center gap-2">
            <Button onClick={() => open('subject')}>Fach anlegen</Button>
            <Link to="/lehre/import">
              <Button variant="secondary">Importieren</Button>
            </Link>
          </div>
        </Empty>
      ) : (
        <>
          {semesters.length > 0 && (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {(['alle', ...semesters] as const).map((s) => (
                <button key={s} onClick={() => setSemester(s)} className={`shrink-0 rounded-full px-3 py-1 text-sm ${semester === s ? 'bg-accent text-black' : 'bg-card2 text-muted'}`}>
                  {s === 'alle' ? 'Alle' : `${s}. Semester`}
                </button>
              ))}
            </div>
          )}
          <div className="grid grid-cols-3 gap-3">
            <Stat label="Schnitt" value={formatGrade(total, 0.1)} className={gradeColor(total)} />
            <Stat label="Noten" value={stats.reduce((n, s) => n + s.grades.length, 0)} />
            <Stat label="Ungenügend" value={insufficient} className={insufficient ? 'text-rose-400' : ''} />
          </div>

          {CATEGORIES.map((cat) => {
            const rows = stats.filter((s) => s.subject.category === cat);
            if (!rows.length) return null;
            const catAvg = overall(rows);
            return (
              <Card key={cat} title={cat} action={<span className={`text-sm font-semibold tabular-nums ${gradeColor(catAvg)}`}>Ø {formatGrade(catAvg, 0.1)}</span>}>
                <ul className="-my-2 divide-y divide-line">
                  {rows.map(({ subject, grades: gs, avg, rounded }) => (
                    <li key={subject.id}>
                      <Link to={`/lehre/fach/${subject.id}`} className="flex items-center gap-3 py-2.5">
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium">{subject.name}</div>
                          <div className="text-xs text-muted">
                            {gs.length} {gs.length === 1 ? 'Note' : 'Noten'}
                            {avg !== null && ` · exakt ${avg.toFixed(2)}`}
                          </div>
                        </div>
                        <span className={`text-xl font-bold tabular-nums ${gradeColor(rounded)}`}>{formatGrade(rounded, rounding)}</span>
                        <span className="text-muted">›</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </Card>
            );
          })}

          {recent.length > 0 && (
            <Card title="Letzte Noten">
              <ul className="-my-2 divide-y divide-line">
                {recent.map((g) => (
                  <li key={g.id} className="flex items-center justify-between py-2 text-sm">
                    <div className="min-w-0">
                      <div className="truncate">{subjects.find((s) => s.id === g.subjectId)?.name}{g.title && <span className="text-muted"> · {g.title}</span>}</div>
                      <div className="text-xs text-muted">{fmt(g.date)}{g.weight !== 1 && ` · ×${g.weight}`}</div>
                    </div>
                    <span className={`font-bold tabular-nums ${gradeColor(g.value)}`}>{g.value}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Card title="Lernziele" action={learn.length > 0 && <span className="text-xs text-muted">{learned}/{learn.length}</span>}>
            {learn.length > 0 && <div className="mb-3"><ProgressBar value={learned / learn.length} /></div>}
            <LearnList items={learn.filter((l) => !l.subjectId)} subjects={subjects} />
            {learn.some((l) => l.subjectId) && <p className="mt-1 text-xs text-muted">Fachspezifische Lernziele findest du im jeweiligen Fach.</p>}
          </Card>

          <div className="grid grid-cols-2 gap-3">
            <Button variant="secondary" onClick={() => open('subject')}>+ Fach</Button>
            <Link to="/lehre/import" className="contents">
              <Button variant="secondary">⬇︎ Importieren</Button>
            </Link>
          </div>
        </>
      )}
      <SubjectForm key={`s${k}`} open={sheet === 'subject'} onClose={() => setSheet(null)} />
      <GradeForm key={`g${k}`} open={sheet === 'grade'} onClose={() => setSheet(null)} subjects={subjects} />
    </Page>
  );
}
