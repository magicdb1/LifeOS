import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type LogEntry, type Project } from '../db/schema';
import { Button, Input, Select, Textarea, Sheet, Label } from './ui';
import { fmt, today } from '../lib/dates';

export const MOODS = ['😞', '😕', '😐', '🙂', '😄'];

export function parseTags(text: string) {
  return [...new Set([...text.matchAll(/#([\p{L}\d_-]+)/gu)].map((m) => m[1].toLowerCase()))];
}

export function useProjects() {
  return useLiveQuery(() => db.projects.toArray(), []) ?? [];
}

/** Quick entry box. #tags in text are extracted automatically. */
export function LogComposer({ projectId, date }: { projectId?: number; date?: string }) {
  const projects = useProjects();
  const [text, setText] = useState('');
  const [pid, setPid] = useState<number | ''>(projectId ?? '');
  const [mood, setMood] = useState<number | undefined>();
  const [day, setDay] = useState(date ?? today());

  async function save() {
    if (!text.trim()) return;
    await db.logEntries.add({
      text: text.trim(),
      date: day,
      projectId: pid === '' ? undefined : pid,
      tags: parseTags(text),
      mood,
      createdAt: new Date().toISOString(),
    } as LogEntry);
    setText('');
    setMood(undefined);
  }

  const active = projects.filter((p) => p.status !== 'fertig');
  return (
    <div className="space-y-2">
      <Textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="Was hast du gemacht, gelernt oder dir ausgedacht? #tags möglich" />
      <div className="flex gap-2">
        {projectId === undefined && (
          <Select value={pid} onChange={(e) => setPid(e.target.value === '' ? '' : Number(e.target.value))} className="flex-1">
            <option value="">Kein Projekt</option>
            {active.map((p) => (
              <option key={p.id} value={p.id}>
                {p.type === 'idee' ? '💡' : '📁'} {p.name}
              </option>
            ))}
          </Select>
        )}
        <Input type="date" value={day} onChange={(e) => setDay(e.target.value || today())} className="!w-auto flex-1" />
      </div>
      <div className="flex items-center justify-between">
        <div className="flex gap-1">
          {MOODS.map((m, i) => (
            <button key={i} onClick={() => setMood(mood === i + 1 ? undefined : i + 1)} className={`h-9 w-9 rounded-full text-lg transition ${mood === i + 1 ? 'scale-110 bg-accent/25' : 'opacity-50'}`}>
              {m}
            </button>
          ))}
        </div>
        <Button onClick={save} disabled={!text.trim()}>
          Speichern
        </Button>
      </div>
    </div>
  );
}

export function LogItem({ entry, project, showDate = false }: { entry: LogEntry; project?: Project; showDate?: boolean }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(entry.text);
  return (
    <li className="py-3">
      <button className="w-full text-left" onClick={() => setEditing(true)}>
        <div className="mb-1 flex items-center gap-2 text-xs text-muted">
          {showDate && <span>{fmt(entry.date, 'EEE, d. MMM')}</span>}
          {project && (
            <span className="rounded-full px-2 py-0.5" style={{ background: project.color + '33', color: project.color }}>
              {project.name}
            </span>
          )}
          {entry.mood && <span>{MOODS[entry.mood - 1]}</span>}
        </div>
        <p className="whitespace-pre-wrap text-[15px] leading-snug">{entry.text}</p>
      </button>
      <Sheet open={editing} onClose={() => setEditing(false)} title="Eintrag bearbeiten">
        <Label text="Text">
          <Textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} />
        </Label>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="danger" onClick={() => db.logEntries.delete(entry.id)}>
            Löschen
          </Button>
          <Button
            onClick={async () => {
              await db.logEntries.update(entry.id, { text, tags: parseTags(text) });
              setEditing(false);
            }}
          >
            Speichern
          </Button>
        </div>
        {project && (
          <Link to={`/log/project/${project.id}`} className="block text-center text-sm text-accent">
            Zum Projekt „{project.name}“
          </Link>
        )}
      </Sheet>
    </li>
  );
}
