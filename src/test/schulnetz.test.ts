import { describe, expect, it } from 'vitest';
import { guessCategory, isSchulnetz, parseSchulnetz } from '../lib/import/schulnetz';
import { categoryStats, finalGrade, subjectStats } from '../lib/lehre';
import type { Grade, Subject } from '../db/schema';

// Shortened copy of a real schulNetz overview (name removed)
const SAMPLE = `Notenübersicht von Max Muster
2026/2027 1. Semester (01.08.2026 - 13.02.2027)

IPA
Individuelle praktische Arbeit
M114
Codierungs-, Kompressions- und Verschlüsselungsverfahren einsetzen
M231
Datenschutz und Datensicherheit anwenden
4
4.2
4.20

13.11.2026
M293
Webauftritt erstellen und veröffentlichen
6
5.8
6.00

16.09.2026
5.60

04.10.2026
M319
Applikationen entwerfen und implementieren
5.5
5.6
5.90

10.09.2026
5.40

18.09.2026
M320
Objektorientiert programmieren
4.5
4.7
4.70

12.11.2026
GS
Gesellschaft
20.11.2026
SPK
Sprache und Kommunikation
6
6.0
6.00

23.10.2026
E1
Englisch 1
5.5
5.3
4.60

11.09.2026
5.20

02.10.2026
6.00

13.11.2026
W+R1
Wirtschaft und Recht 1
M106
Datenbanken abfragen, bearbeiten und warten
5
5.0
5.00

23.09.2026
M187
ICT-Arbeitsplatz mit Betriebsystem in Betrieb nehmen
5
5.0
5.00

31.08.2026
M295
Backend für Applikationen realisieren
5.5
5.5
5.50

09.11.2026
SPO
Sport
AEBA
Applikationsentwicklung Basis - Software Projekt umsetzen
Notenverlauf
Provisorische Abschlussnoten
IPA

40%
-
Informatikkompetenzen

24%
5.10
Allgemeinbildung

20%
6.00
Erweiterte Grundkompetenzen

10%
5.30
Überbetriebliche Kurse

6%
5.20
Berufsbildung

0%
-
Sport

0%
-
Provisorische Abschlussnote

5.44`;

describe('schulNetz import', () => {
  const ov = parseSchulnetz(SAMPLE);

  it('detects the format', () => {
    expect(isSchulnetz(SAMPLE)).toBe(true);
    expect(isSchulnetz('12.03.2026 Mathe 5')).toBe(false);
  });

  it('reads semester, modules and grades', () => {
    expect(ov.semester).toBe(1);
    expect(ov.semesterLabel).toBe('2026/2027 1. Semester');
    expect(ov.modules.map((m) => m.code)).toEqual(['IPA', 'M114', 'M231', 'M293', 'M319', 'M320', 'GS', 'SPK', 'E1', 'W+R1', 'M106', 'M187', 'M295', 'SPO', 'AEBA']);
    const m293 = ov.modules.find((m) => m.code === 'M293')!;
    expect(m293.name).toBe('Webauftritt erstellen und veröffentlichen');
    expect(m293.grades).toEqual([{ value: 6, date: '2026-09-16' }, { value: 5.6, date: '2026-10-04' }]);
    expect(m293.portalAvg).toBe(5.8);
    expect(ov.modules.find((m) => m.code === 'GS')!.grades).toEqual([]);
    expect(ov.modules.reduce((n, m) => n + m.grades.length, 0)).toBe(13);
  });

  it('reads Bereiche with weights and the final grade', () => {
    expect(ov.categories).toEqual([
      { name: 'IPA', weight: 40, portalAvg: null },
      { name: 'Informatikkompetenzen', weight: 24, portalAvg: 5.1 },
      { name: 'Allgemeinbildung', weight: 20, portalAvg: 6 },
      { name: 'Erweiterte Grundkompetenzen', weight: 10, portalAvg: 5.3 },
      { name: 'Überbetriebliche Kurse', weight: 6, portalAvg: 5.2 },
      { name: 'Berufsbildung', weight: 0, portalAvg: null },
      { name: 'Sport', weight: 0, portalAvg: null },
    ]);
    expect(ov.portalFinal).toBe(5.44);
  });

  it('guesses Bereiche from module codes', () => {
    const names = ov.categories.map((c) => c.name);
    const g = (c: string) => guessCategory(c, names);
    expect([g('IPA'), g('M231'), g('GS'), g('E1'), g('W+R1'), g('M106'), g('SPO'), g('AEBA')]).toEqual([
      'IPA', 'Informatikkompetenzen', 'Allgemeinbildung', 'Erweiterte Grundkompetenzen', 'Erweiterte Grundkompetenzen', 'Überbetriebliche Kurse', 'Sport', 'Berufsbildung',
    ]);
  });

  it('computes the same averages as the portal', () => {
    const names = ov.categories.map((c) => c.name);
    const subjects: Subject[] = [];
    const grades: Grade[] = [];
    for (const m of ov.modules) {
      subjects.push({ id: m.code, name: m.code, category: guessCategory(m.code, names), weight: 1 });
      m.grades.forEach((g, i) => grades.push({ id: `${m.code}${i}`, subjectId: m.code, value: g.value, date: g.date, weight: 1, title: '' }));
    }
    const cats = categoryStats(ov.categories.map((c, i) => ({ id: c.name, name: c.name, weight: c.weight, order: i })), subjectStats(subjects, grades, 0.5, 'alle'));
    for (const c of ov.categories) expect(cats.find((x) => x.category.name === c.name)!.avg).toBe(c.portalAvg);
    expect(Math.round(finalGrade(cats)! * 100) / 100).toBe(5.44);
  });
});
