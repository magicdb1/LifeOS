import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/schema';
import { Button, Card, Empty, Page, Stat } from '../components/ui';
import { LogComposer, LogItem } from '../components/LogParts';
import { ProjectForm } from '../components/ProjectForm';
import { HeatmapGrid } from '../components/HeatmapGrid';
import { fmt } from '../lib/dates';

export default function ProjectDetail() {
  const id = Number(useParams().id);
  const nav = useNavigate();
  const project = useLiveQuery(() => db.projects.get(id), [id]);
  const entries = useLiveQuery(() => db.logEntries.where('projectId').equals(id).reverse().sortBy('date'), [id]);
  const [editing, setEditing] = useState(false);
  if (!project || !entries) return null;

  const perDay = new Map<string, number>();
  for (const e of entries) perDay.set(e.date, (perDay.get(e.date) ?? 0) + 1);

  async function remove() {
    if (!confirm(`„${project!.name}“ löschen? Die Log-Einträge bleiben erhalten (ohne Projekt).`)) return;
    await db.transaction('rw', db.projects, db.logEntries, async () => {
      await db.logEntries.where('projectId').equals(id).modify({ projectId: undefined });
      await db.projects.delete(id);
    });
    nav('/log');
  }

  return (
    <Page title={`${project.type === 'idee' ? '💡' : '📁'} ${project.name}`} subtitle={`${project.status} · seit ${fmt(project.createdAt)}`} back="/log">
      {project.description && <p className="text-sm text-muted whitespace-pre-wrap">{project.description}</p>}
      <div className="grid grid-cols-2 gap-3">
        <Stat label="Einträge" value={entries.length} />
        <Stat label="Aktive Tage" value={perDay.size} />
      </div>
      <Card title="Aktivität">
        <HeatmapGrid color={project.color} level={(d) => Math.min(4, (perDay.get(d) ?? 0) * 2)} />
      </Card>
      <Card title="Neuer Eintrag">
        <LogComposer projectId={id} />
      </Card>
      <Card title="Verlauf">
        {entries.length === 0 ? (
          <Empty icon="📝" text="Noch keine Einträge zu diesem Projekt." />
        ) : (
          <ul className="-my-3 divide-y divide-line">
            {entries.map((e) => (
              <LogItem key={e.id} entry={e} showDate />
            ))}
          </ul>
        )}
      </Card>
      <div className="grid grid-cols-2 gap-3">
        <Button variant="secondary" onClick={() => setEditing(true)}>
          Bearbeiten
        </Button>
        {project.type === 'idee' ? (
          <Button variant="secondary" onClick={() => db.projects.update(id, { type: 'projekt' })}>
            → Zum Projekt machen
          </Button>
        ) : (
          <Button variant="danger" onClick={remove}>
            Löschen
          </Button>
        )}
      </div>
      {project.type === 'idee' && (
        <Button variant="danger" className="w-full" onClick={remove}>
          Löschen
        </Button>
      )}
      <ProjectForm key={JSON.stringify(project)} open={editing} onClose={() => setEditing(false)} project={project} />
    </Page>
  );
}
