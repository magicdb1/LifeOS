import { useMemo, useState } from 'react';
import { Button, Card, Input, Label, Select } from './ui';
import { categoryNames, useCategories } from './Categories';
import { commitSchulnetz, guessCategory, parseSchulnetz, subjectName } from '../lib/import/schulnetz';
import { categoryStats, finalGrade, subjectStats } from '../lib/lehre';
import { gradeColor } from '../lib/grades';
import { fmt } from '../lib/dates';
import type { Grade, Subject } from '../db/schema';

/** Preview + import for a pasted schulNetz "Notenübersicht". */
export function SchulnetzImport({ text, onDone }: { text: string; onDone: (msg: string) => void }) {
  const ov = useMemo(() => parseSchulnetz(text), [text]);
  const stored = useCategories();
  const names = useMemo(() => [...new Set([...ov.categories.map((c) => c.name), ...categoryNames(stored)])], [ov, stored]);
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [semester, setSemester] = useState(ov.semester?.toString() ?? '');
  const [includeEmpty, setIncludeEmpty] = useState(true);
  const [busy, setBusy] = useState(false);

  const catOf = useMemo(() => Object.fromEntries(ov.modules.map((m) => [m.code, overrides[m.code] ?? guessCategory(m.code, names)])), [ov, names, overrides]);
  const withGrades = ov.modules.filter((m) => m.grades.length);
  const gradeCount = withGrades.reduce((n, m) => n + m.grades.length, 0);

  // Check: do our calculations reproduce the portal's averages?
  const check = useMemo(() => {
    const subjects: Subject[] = withGrades.map((m) => ({ id: m.code, name: m.code, category: catOf[m.code], weight: 1 }));
    const grades: Grade[] = withGrades.flatMap((m) => m.grades.map((g, i) => ({ id: `${m.code}${i}`, subjectId: m.code, value: g.value, date: g.date, weight: 1, title: '' })));
    const cats = categoryStats(ov.categories.map((c, i) => ({ id: c.name, name: c.name, weight: c.weight, order: i })), subjectStats(subjects, grades, 0.5, 'alle'));
    const final = finalGrade(cats);
    return { cats, final: final === null ? null : Math.round(final * 100) / 100 };
  }, [ov, withGrades, catOf]);
  const matches = ov.portalFinal === undefined || check.final === ov.portalFinal;

  async function run() {
    setBusy(true);
    try {
      const r = await commitSchulnetz(ov, catOf, semester ? Number(semester) : undefined, includeEmpty);
      onDone(`✅ ${r.added} Noten importiert${r.skipped ? `, ${r.skipped} schon vorhanden` : ''}${r.newSubjects ? `, ${r.newSubjects} Fächer angelegt` : ''}. Bereiche & Gewichtung übernommen.`);
    } catch (e) {
      onDone(`❌ ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Card title="Notenübersicht erkannt 🎓">
        <p className="text-sm">
          {ov.semesterLabel && <>{ov.semesterLabel} · </>}
          <b>{gradeCount} Noten</b> in {withGrades.length} Fächern, {ov.modules.length - withGrades.length} Fächer noch ohne Noten.
        </p>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <Label text="Semester-Nummer für diese Noten">
            <Input inputMode="numeric" value={semester} onChange={(e) => setSemester(e.target.value.replace(/\D/g, ''))} placeholder="–" />
          </Label>
          <label className="flex items-end gap-2 pb-3 text-sm">
            <input type="checkbox" checked={includeEmpty} onChange={(e) => setIncludeEmpty(e.target.checked)} className="h-5 w-5 accent-[var(--accent)]" />
            Fächer ohne Noten auch anlegen
          </label>
        </div>
      </Card>

      {ov.categories.length > 0 && (
        <Card title="Bereiche & Gewichtung">
          <ul className="space-y-1 text-sm">
            {ov.categories.map((c) => {
              const mine = check.cats.find((x) => x.category.name === c.name)?.avg ?? null;
              const ok = mine === c.portalAvg;
              return (
                <li key={c.name} className="flex items-center justify-between gap-2">
                  <span className="truncate">
                    {c.name} <span className="text-muted">{c.weight}%</span>
                  </span>
                  <span className="shrink-0 tabular-nums">
                    {c.portalAvg === null && mine === null ? <span className="text-muted">–</span> : <>{mine?.toFixed(2) ?? '–'} {ok ? '✓' : <span className="text-amber-400">(Portal {c.portalAvg?.toFixed(2) ?? '–'})</span>}</>}
                  </span>
                </li>
              );
            })}
          </ul>
          {ov.portalFinal !== undefined && (
            <p className={`mt-3 border-t border-line pt-2 text-sm font-semibold ${matches ? '' : 'text-amber-400'}`}>
              Provisorische Abschlussnote: {check.final?.toFixed(2) ?? '–'} {matches ? '✓ wie im Portal' : `(Portal: ${ov.portalFinal.toFixed(2)}, prüfe die Bereiche unten)`}
            </p>
          )}
        </Card>
      )}

      <Card title="Fächer & Bereich">
        <ul className="-my-2 divide-y divide-line">
          {ov.modules
            .filter((m) => includeEmpty || m.grades.length)
            .map((m) => (
              <li key={m.code} className="py-2">
                <div className="flex items-center justify-between gap-2">
                  <div className={`min-w-0 truncate text-sm ${m.grades.length ? 'font-medium' : 'text-muted'}`}>{subjectName(m)}</div>
                  <div className="flex shrink-0 gap-1">
                    {m.grades.map((g, i) => (
                      <span key={i} title={fmt(g.date)} className={`text-sm font-bold tabular-nums ${gradeColor(g.value)}`}>
                        {g.value}
                      </span>
                    ))}
                  </div>
                </div>
                <Select value={catOf[m.code]} onChange={(e) => setOverrides((o) => ({ ...o, [m.code]: e.target.value }))} className="mt-1 !py-1.5 text-sm">
                  {names.map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </Select>
              </li>
            ))}
        </ul>
      </Card>

      <Button className="w-full" onClick={run} disabled={busy || (!gradeCount && !includeEmpty)}>
        {gradeCount} Noten importieren
      </Button>
      <p className="text-center text-xs text-muted">Du kannst die Übersicht später einfach erneut einfügen. Schon vorhandene Noten werden übersprungen, nur neue kommen dazu.</p>
    </>
  );
}
