import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/schema';
import { Button, Card, Empty, IconButton, Page, ProgressBar, Stat } from '../components/ui';
import { GradeForm, LearnList, SubjectForm } from '../components/LehreForms';
import { CategoriesSheet, useCategories } from '../components/Categories';
import { ExamsCard } from '../components/Exams';
import { formatGrade, gradeColor } from '../lib/grades';
import { categoryStats, finalGrade, semestersOf, subjectStats } from '../lib/lehre';
import { useSettings } from '../lib/hooks';
import { fmt } from '../lib/dates';

export default function Lehre() {
  const { rounding } = useSettings();
  const subjects = useLiveQuery(() => db.subjects.orderBy('name').toArray(), []);
  const grades = useLiveQuery(() => db.grades.toArray(), []);
  const learn = useLiveQuery(() => db.learnItems.toArray(), []);
  const categories = useCategories();
  const [semester, setSemester] = useState<number | 'alle'>('alle');
  const [sheet, setSheet] = useState<'subject' | 'grade' | 'categories' | null>(null);
  const [k, setK] = useState(0);
  const open = (s: 'subject' | 'grade' | 'categories') => { setK((x) => x + 1); setSheet(s); };

  if (!subjects || !grades || !learn || !categories) return null;
  const stats = subjectStats(subjects, grades, rounding, semester);
  const cats = categoryStats(categories, stats);
  const total = finalGrade(cats);
  const semesters = semestersOf(subjects, grades);
  const insufficient = stats.filter((s) => s.rounded !== null && s.rounded < 4).length;
  const recent = [...grades].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
  const learned = learn.filter((l) => l.status === 'gelernt').length;

  return (
    <Page title="Lehre" subtitle="Noten & Lernfortschritt" action={<IconButton onClick={() => open('grade')} aria-label="Note hinzufügen">+</IconButton>}>
      {subjects.length === 0 ? (
        <Empty icon="🎓" text="Importiere deine Notenübersicht aus dem Schulportal oder lege Fächer selbst an.">
          <div className="flex justify-center gap-2">
            <Link to="/lehre/import">
              <Button>Importieren</Button>
            </Link>
            <Button variant="secondary" onClick={() => open('subject')}>Fach anlegen</Button>
          </div>
        </Empty>
      ) : (
        <>
          <ExamsCard quickAdd />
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
            <Stat label="Prov. Abschluss" value={total === null ? '–' : total.toFixed(2)} className={gradeColor(total)} />
            <Stat label="Noten" value={stats.reduce((n, s) => n + s.grades.length, 0)} />
            <Stat label="Ungenügend" value={insufficient} className={insufficient ? 'text-rose-400' : ''} />
          </div>

          {cats.map(({ category, subjects: rows, avg: catAvg }) => {
            if (!rows.length) return null;
            const graded = rows.filter((r) => r.grades.length);
            const empty = rows.filter((r) => !r.grades.length);
            const item = ({ subject, grades: gs, avg, rounded }: (typeof rows)[number]) => (
              <li key={subject.id}>
                <Link to={`/lehre/fach/${subject.id}`} className="flex items-center gap-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className={`truncate ${gs.length ? 'font-medium' : 'text-muted'}`}>{subject.name}</div>
                    {gs.length > 0 && (
                      <div className="text-xs text-muted">
                        {gs.length} {gs.length === 1 ? 'Note' : 'Noten'}
                        {avg !== null && ` · Ø ${formatGrade(avg, 0.1)}`}
                      </div>
                    )}
                  </div>
                  {gs.length > 0 && <span className={`text-xl font-bold tabular-nums ${gradeColor(rounded)}`}>{formatGrade(rounded, rounding)}</span>}
                  <span className="text-muted">›</span>
                </Link>
              </li>
            );
            return (
              <Card
                key={category.id}
                title={`${category.name}${category.weight ? ` · ${category.weight}%` : ''}`}
                action={<span className={`text-sm font-semibold tabular-nums ${gradeColor(catAvg)}`}>Ø {catAvg === null ? '–' : catAvg.toFixed(2)}</span>}
              >
                <ul className="-my-2 divide-y divide-line">{graded.map(item)}</ul>
                {empty.length > 0 && (
                  <details className={graded.length ? 'mt-3' : ''}>
                    <summary className="cursor-pointer text-xs text-muted">{empty.length} {empty.length === 1 ? 'Fach' : 'Fächer'} ohne Noten</summary>
                    <ul className="divide-y divide-line">{empty.map(item)}</ul>
                  </details>
                )}
              </Card>
            );
          })}
          <button onClick={() => open('categories')} className="w-full text-center text-sm text-accent">
            Bereiche & Gewichtung bearbeiten
          </button>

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
      <CategoriesSheet key={`c${k}`} open={sheet === 'categories'} onClose={() => setSheet(null)} categories={categories} />
    </Page>
  );
}
