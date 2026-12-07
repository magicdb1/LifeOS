import { scrollToTop } from '../lib/scroll';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { SubjectCategory } from '../db/schema';
import { Button, Card, Label, Page, Segmented, Select, Textarea, Input } from '../components/ui';
import { categoryNames, ensureCategories, useCategories } from '../components/Categories';
import { SchulnetzImport } from '../components/SchulnetzImport';
import { isSchulnetz } from '../lib/import/schulnetz';
import { CSV_TEMPLATE, mapRows, readFile, type RawTable } from '../lib/import/table';
import { parseGradeText } from '../lib/import/textParser';
import { FIELD_LABELS, commitImport, guessField, type Field, type ImportRow } from '../lib/import/types';
import { gradeColor } from '../lib/grades';
import { fmt } from '../lib/dates';

type Mode = 'datei' | 'text';

export default function Import() {
  const nav = useNavigate();
  const [mode, setMode] = useState<Mode>('text');
  const names = categoryNames(useCategories());
  const [chosenCategory, setCategory] = useState<SubjectCategory | null>(null);
  const category = chosenCategory ?? names[1] ?? names[0];
  const [table, setTable] = useState<RawTable | null>(null);
  const [mapping, setMapping] = useState<Field[]>([]);
  const [defaultSubject, setDefaultSubject] = useState('');
  const [text, setText] = useState('');
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onFile(f: File | undefined) {
    setError(null);
    setResult(null);
    if (!f) return;
    try {
      const t = await readFile(f);
      setTable(t);
      setMapping(t.headers.map(guessField));
    } catch (e) {
      setError(`Datei konnte nicht gelesen werden: ${(e as Error).message}`);
    }
  }

  const preview = useMemo((): { rows: ImportRow[]; problems: string[] } => {
    if (mode === 'datei') {
      if (!table) return { rows: [], problems: [] };
      const r = mapRows(table, mapping, defaultSubject);
      return { rows: r.rows, problems: r.errors.map((e) => `Zeile ${e.line}: ${e.reason}`) };
    }
    if (isSchulnetz(text)) return { rows: [], problems: [] };
    const r = parseGradeText(text);
    return { rows: r.rows, problems: r.unparsed.map((l) => `Nicht erkannt: „${l}“`) };
  }, [mode, table, mapping, defaultSubject, text]);

  async function doImport() {
    await ensureCategories();
    const r = await commitImport(preview.rows, category);
    setResult(`✅ ${r.added} Noten importiert${r.skipped ? `, ${r.skipped} Duplikate übersprungen` : ''}${r.newSubjects ? `, ${r.newSubjects} neue Fächer angelegt` : ''}.`);
    setTable(null);
    setText('');
  }

  function downloadTemplate() {
    const url = URL.createObjectURL(new Blob(['﻿' + CSV_TEMPLATE], { type: 'text/csv;charset=utf-8' }));
    Object.assign(document.createElement('a'), { href: url, download: 'noten-vorlage.csv' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const missingRequired = mode === 'datei' && table && (!mapping.includes('value') || !mapping.includes('date') || (!mapping.includes('subject') && !defaultSubject.trim()));

  return (
    <Page title="Import" subtitle="Noten aus Datei oder Text" back="/lehre">
      <Segmented value={mode} onChange={(m) => { setMode(m); setResult(null); }} options={[{ value: 'text', label: '📋 Text einfügen' }, { value: 'datei', label: '📄 CSV / Excel' }]} />

      {result && (
        <Card>
          <p>{result}</p>
          <Button className="mt-3 w-full" onClick={() => nav('/lehre')}>Zur Übersicht</Button>
        </Card>
      )}

      {mode === 'datei' && (
        <Card title="Datei wählen">
          <input type="file" accept=".csv,.txt,.xlsx,.xls,.ods,text/csv" onChange={(e) => onFile(e.target.files?.[0])} className="block w-full text-sm text-muted file:mr-3 file:rounded-xl file:border-0 file:bg-accent file:px-4 file:py-2 file:font-semibold file:text-black" />
          <p className="mt-3 text-xs text-muted">
            Spalten: Fach, Datum, Note, Gewichtung (optional), Titel (optional), Semester (optional). Trennzeichen ; oder , werden erkannt.{' '}
            <button onClick={downloadTemplate} className="text-accent">Vorlage herunterladen</button>
          </p>
          {error && <p className="mt-2 text-sm text-rose-400">{error}</p>}
        </Card>
      )}

      {mode === 'datei' && table && (
        <Card title="Spalten zuordnen">
          <div className="space-y-2">
            {table.headers.map((h, i) => (
              <div key={i} className="flex items-center gap-2">
                <div className="w-1/2 truncate text-sm">
                  {h}
                  <div className="truncate text-xs text-muted">{table.rows.slice(0, 2).map((r) => String(r[i] ?? '')).join(', ')}</div>
                </div>
                <Select value={mapping[i]} onChange={(e) => setMapping((m) => m.map((v, j) => (j === i ? (e.target.value as Field) : v)))} className="w-1/2 !py-2">
                  {(Object.keys(FIELD_LABELS) as Field[]).map((f) => (
                    <option key={f} value={f}>{FIELD_LABELS[f]}</option>
                  ))}
                </Select>
              </div>
            ))}
          </div>
          {!mapping.includes('subject') && (
            <Label text="Keine Fach-Spalte: alle Noten diesem Fach zuordnen">
              <Input value={defaultSubject} onChange={(e) => setDefaultSubject(e.target.value)} placeholder="z.B. Mathematik" className="mt-1" />
            </Label>
          )}
          {missingRequired && <p className="mt-2 text-sm text-amber-400">Bitte mindestens Note, Datum und Fach zuordnen.</p>}
        </Card>
      )}

      {mode === 'text' && (
        <Card title="Text einfügen">
          <Textarea
            rows={8}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={'Schulportal: Notenübersicht öffnen, alles markieren (Ctrl+A bzw. „Alles auswählen“), kopieren und hier einfügen.\n\nOder einzelne Zeilen wie:\n12.03.2026  Mathematik  Prüfung Algebra  5.5\n20.03.2026  Englisch - Vocab Test  4.5  Gewichtung 0.5\n\nOder pro Fach:\nMathematik\n12.03.2026 Algebra 5.5\n02.04.2026 Geometrie 5'}
          />
          <p className="mt-2 text-xs text-muted">Jede Zeile braucht eine Note (1–6, z.B. 5.5, 5,5 oder 5+). Das Datum wird von der Zeile darüber übernommen, wenn es fehlt.</p>
        </Card>
      )}

      {mode === 'text' && isSchulnetz(text) && (
        <SchulnetzImport
          text={text}
          onDone={(m) => {
            setResult(m);
            if (m.startsWith('✅')) setText('');
            scrollToTop();
          }}
        />
      )}

      {(preview.rows.length > 0 || preview.problems.length > 0) && !missingRequired && (
        <Card title={`Vorschau · ${preview.rows.length} Noten`}>
          <Label text="Neue Fächer anlegen als">
            <Select value={category} onChange={(e) => setCategory(e.target.value as SubjectCategory)}>
              {names.map((c) => <option key={c}>{c}</option>)}
            </Select>
          </Label>
          <ul className="mt-3 max-h-80 divide-y divide-line overflow-y-auto">
            {preview.rows.map((r, i) => (
              <li key={i} className="flex items-center justify-between py-2 text-sm">
                <div className="min-w-0">
                  <div className="truncate font-medium">{r.subject}{r.title && <span className="font-normal text-muted"> · {r.title}</span>}</div>
                  <div className="text-xs text-muted">{fmt(r.date)} · ×{r.weight}{r.semester ? ` · Sem. ${r.semester}` : ''}</div>
                </div>
                <span className={`font-bold tabular-nums ${gradeColor(r.value)}`}>{r.value}</span>
              </li>
            ))}
          </ul>
          {preview.problems.length > 0 && (
            <details className="mt-3 text-xs text-amber-400">
              <summary>{preview.problems.length} Zeilen übersprungen</summary>
              <ul className="mt-1 space-y-0.5">{preview.problems.map((p, i) => <li key={i}>{p}</li>)}</ul>
            </details>
          )}
          <Button className="mt-3 w-full" onClick={doImport} disabled={!preview.rows.length}>
            {preview.rows.length} Noten importieren
          </Button>
        </Card>
      )}
    </Page>
  );
}
