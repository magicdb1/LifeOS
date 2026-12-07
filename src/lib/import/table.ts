import Papa from 'papaparse';
import { parseGrade } from '../grades';
import { parseDate, type Field, type ImportRow } from './types';

export interface RawTable { headers: string[]; rows: unknown[][] }

export async function readFile(file: File): Promise<RawTable> {
  if (/\.(xlsx|xls|ods)$/i.test(file.name)) {
    const XLSX = await import('xlsx');
    const wb = XLSX.read(await file.arrayBuffer(), { cellDates: true });
    const sheet = wb.Sheets[wb.SheetNames[0]];
    const data = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, blankrows: false, raw: true });
    return toTable(data);
  }
  const text = await file.text();
  const res = Papa.parse<string[]>(text.trim(), { skipEmptyLines: true, delimiter: '' });
  return toTable(res.data);
}

function toTable(data: unknown[][]): RawTable {
  const [head = [], ...rows] = data;
  return { headers: head.map((h, i) => String(h ?? `Spalte ${i + 1}`)), rows };
}

export interface MappedResult { rows: ImportRow[]; errors: { line: number; reason: string }[] }

export function mapRows(table: RawTable, mapping: Field[], defaultSubject = ''): MappedResult {
  const out: ImportRow[] = [];
  const errors: MappedResult['errors'] = [];
  const col = (f: Field) => mapping.indexOf(f);
  table.rows.forEach((r, i) => {
    const get = (f: Field) => (col(f) >= 0 ? r[col(f)] : undefined);
    const subject = String(get('subject') ?? defaultSubject).trim();
    const rawVal = get('value');
    const value = typeof rawVal === 'number' ? rawVal : parseGrade(String(rawVal ?? ''));
    const date = parseDate(get('date'));
    const weightRaw = get('weight');
    const weightText = String(weightRaw ?? '').trim();
    // "50%" means half a grade, like in the text import
    const weight = weightText === '' ? 1 : parseFloat(weightText.replace(',', '.').replace('%', '')) / (weightText.endsWith('%') ? 100 : 1);
    const semRaw = get('semester');
    const semester = semRaw === undefined || semRaw === '' ? undefined : parseInt(String(semRaw), 10) || undefined;
    if (!subject) return errors.push({ line: i + 2, reason: 'Fach fehlt' });
    if (value === null || value < 1 || value > 6) return errors.push({ line: i + 2, reason: `Ungültige Note "${rawVal}"` });
    if (!date) return errors.push({ line: i + 2, reason: `Ungültiges Datum "${get('date')}"` });
    out.push({ subject, date, value, weight: isNaN(weight) ? 1 : weight, title: String(get('title') ?? '').trim(), semester });
  });
  return { rows: out, errors };
}

export const CSV_TEMPLATE = 'Fach;Datum;Note;Gewichtung;Titel;Semester\nMathematik;12.03.2026;5.5;1;Prüfung Algebra;2\nAllgemeinbildung;20.03.2026;4.5;0.5;Vortrag;2\n';
