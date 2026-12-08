import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, setSetting, type Exam, type Habit } from '../db/schema';
import { Button, COLORS, Input, Label, Sheet } from './ui';
import { today } from '../lib/dates';

const SUGGESTIONS = [
  { emoji: '📚', name: 'Lesen' },
  { emoji: '🏃', name: 'Sport' },
  { emoji: '💧', name: 'Genug trinken' },
  { emoji: '🧘', name: 'Meditieren' },
  { emoji: '🛏️', name: 'Vor 23 Uhr schlafen' },
  { emoji: '📵', name: 'Kein Handy im Bett' },
  { emoji: '🇬🇧', name: 'Englisch üben' },
  { emoji: '🧹', name: 'Aufräumen' },
];

/** First start (no data yet): pick a few habits, optionally the next exam, done. */
export function Onboarding() {
  const state = useLiveQuery(async () => ({
    onboarded: !!(await db.settings.get('onboarded'))?.value,
    empty: (await db.habits.count()) + (await db.todos.count()) + (await db.grades.count()) + (await db.exams.count()) === 0,
  }), []);
  const [step, setStep] = useState(0);
  const [picked, setPicked] = useState<string[]>([]);
  const [own, setOwn] = useState('');
  const [examTitle, setExamTitle] = useState('');
  const [examDate, setExamDate] = useState('');

  // stays open through the steps, even after the first habits made the database non-empty
  const open = !!state && !state.onboarded && (state.empty || step > 0);
  if (!open) return null;

  const finish = () => setSetting('onboarded', true);
  const toggle = (name: string) => setPicked((p) => (p.includes(name) ? p.filter((x) => x !== name) : [...p, name]));

  async function saveHabits() {
    const list = [...SUGGESTIONS.filter((s) => picked.includes(s.name)), ...(own.trim() ? [{ emoji: '⭐', name: own.trim() }] : [])];
    const now = new Date().toISOString();
    await db.habits.bulkAdd(list.map((s, i) => ({ name: s.name, emoji: s.emoji, color: COLORS[i % COLORS.length], createdAt: now, archived: 0, order: i }) as Habit));
    setStep(1);
  }

  async function saveExam() {
    if (examTitle.trim() && examDate) await db.exams.add({ title: examTitle.trim(), date: examDate, createdAt: new Date().toISOString() } as Exam);
    setStep(2);
  }

  const count = picked.length + (own.trim() ? 1 : 0);

  return (
    <Sheet open onClose={finish} title={['Willkommen bei LifeOS 👋', 'Nächste Prüfung?', 'Bereit!'][step]} closeLabel="Überspringen">
      {step === 0 && (
        <>
          <p className="text-sm text-muted">Womit willst du anfangen? Wähle 2–3 Gewohnheiten, mehr kannst du jederzeit hinzufügen.</p>
          <div className="flex flex-wrap gap-2">
            {SUGGESTIONS.map((s) => {
              const on = picked.includes(s.name);
              return (
                <button
                  key={s.name}
                  onClick={() => toggle(s.name)}
                  aria-pressed={on}
                  className={`rounded-full border px-3 py-2 text-sm transition active:scale-95 ${on ? 'border-accent bg-accent/15 font-semibold text-fg' : 'border-line bg-card2 text-fg'}`}
                >
                  {s.emoji} {s.name}
                </button>
              );
            })}
          </div>
          <Label text="Oder eigenes">
            <Input value={own} onChange={(e) => setOwn(e.target.value)} placeholder="z.B. Gitarre üben" />
          </Label>
          <Button className="w-full" disabled={count === 0} onClick={saveHabits}>
            {count ? `${count} ${count === 1 ? 'Habit' : 'Habits'} anlegen` : 'Wähle mindestens eins'}
          </Button>
          <p className="text-center text-sm text-muted">
            Schon ein Konto? <Link to="/settings" onClick={finish} className="text-accent">Anmelden & synchronisieren</Link>
          </p>
        </>
      )}
      {step === 1 && (
        <>
          <p className="text-sm text-muted">Steht eine Prüfung an? Dann zeigt dir LifeOS den Countdown auf der Startseite.</p>
          <Label text="Was">
            <Input value={examTitle} onChange={(e) => setExamTitle(e.target.value)} placeholder="z.B. Prüfung Mathematik" />
          </Label>
          <Label text="Wann">
            <Input type="date" min={today()} value={examDate} onChange={(e) => setExamDate(e.target.value)} />
          </Label>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => setStep(2)}>Später</Button>
            <Button disabled={!examTitle.trim() || !examDate} onClick={saveExam}>Eintragen</Button>
          </div>
        </>
      )}
      {step === 2 && (
        <>
          <ul className="space-y-3 text-sm">
            <li className="flex gap-3"><span className="text-xl">⭕</span><span><b>Kreis tippen</b> hakt ein Habit für heute ab.</span></li>
            <li className="flex gap-3"><span className="text-xl">👈</span><span><b>Nach links wischen</b> trägt eine Pause ein, wenn du krank oder weg bist. Deine Serie bleibt.</span></li>
            <li className="flex gap-3"><span className="text-xl">📋</span><span><b>Todos</b> für heute trägst du direkt auf der Startseite ein.</span></li>
          </ul>
          <Button className="w-full" onClick={finish}>Los geht's</Button>
        </>
      )}
    </Sheet>
  );
}
