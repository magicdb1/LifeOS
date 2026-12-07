import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type ProjectType } from '../db/schema';
import { Card, Empty, IconButton, Input, Page, Segmented } from '../components/ui';
import { LogComposer, LogItem, useProjects } from '../components/LogParts';
import { ProjectForm } from '../components/ProjectForm';
import { fmt } from '../lib/dates';

type Tab = 'zeitstrahl' | 'projekte' | 'ideen';

export default function Log() {
  const [tab, setTab] = useState<Tab>('zeitstrahl');
  const [query, setQuery] = useState('');
  const [tag, setTag] = useState<string | null>(null);
  const [form, setForm] = useState<{ open: boolean; type: ProjectType; key: number }>({ open: false, type: 'projekt', key: 0 });
  const projects = useProjects();
  const entries = useLiveQuery(() => db.logEntries.orderBy('date').reverse().toArray(), []);
  const counts = useMemo(() => {
    const m = new Map<number, { n: number; last: string }>();
    for (const e of entries ?? []) {
      if (!e.projectId) continue;
      const c = m.get(e.projectId) ?? { n: 0, last: e.date };
      m.set(e.projectId, { n: c.n + 1, last: c.last > e.date ? c.last : e.date });
    }
    return m;
  }, [entries]);

  const allTags = useMemo(() => [...new Set((entries ?? []).flatMap((e) => e.tags))].sort(), [entries]);
  const filtered = (entries ?? []).filter((e) => (!tag || e.tags.includes(tag)) && (!query || e.text.toLowerCase().includes(query.toLowerCase())));
  const byDay = useMemo(() => {
    const groups: [string, typeof filtered][] = [];
    for (const e of filtered) {
      const last = groups.at(-1);
      if (last && last[0] === e.date) last[1].push(e);
      else groups.push([e.date, [e]]);
    }
    return groups;
  }, [filtered]);

  const list = (type: ProjectType) => {
    const items = projects.filter((p) => p.type === type).sort((a, b) => (a.status === 'fertig' ? 1 : 0) - (b.status === 'fertig' ? 1 : 0) || (counts.get(b.id)?.last ?? b.createdAt).localeCompare(counts.get(a.id)?.last ?? a.createdAt));
    if (!items.length) return <Empty icon={type === 'idee' ? '💡' : '📁'} text={type === 'idee' ? 'Halte hier deine Ideen fest.' : 'Noch keine Projekte.'} />;
    return (
      <div className="space-y-2">
        {items.map((p) => (
          <Link key={p.id} to={`/log/project/${p.id}`} className="flex items-center gap-3 rounded-2xl border border-line bg-card p-3">
            <span className="h-10 w-1.5 rounded-full" style={{ background: p.color }} />
            <div className="min-w-0 flex-1">
              <div className={`truncate font-semibold ${p.status === 'fertig' ? 'text-muted line-through' : ''}`}>{p.name}</div>
              <div className="truncate text-xs text-muted">
                {p.status} · {counts.get(p.id)?.n ?? 0} Einträge{counts.get(p.id) ? ` · zuletzt ${fmt(counts.get(p.id)!.last, 'd. MMM')}` : ''}
              </div>
            </div>
            <span className="text-muted">›</span>
          </Link>
        ))}
      </div>
    );
  };

  return (
    <Page
      title="Log"
      subtitle="Projekte & Ideen"
      action={
        <IconButton onClick={() => setForm((f) => ({ open: true, type: tab === 'ideen' ? 'idee' : 'projekt', key: f.key + 1 }))} aria-label="Neu">
          +
        </IconButton>
      }
    >
      <Segmented value={tab} onChange={setTab} options={[{ value: 'zeitstrahl', label: 'Zeitstrahl' }, { value: 'projekte', label: 'Projekte' }, { value: 'ideen', label: 'Ideen' }]} />
      {tab === 'zeitstrahl' && (
        <>
          <Card>
            <LogComposer />
          </Card>
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="🔍 Suchen" />
          {allTags.length > 0 && (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {allTags.map((t) => (
                <button key={t} onClick={() => setTag(tag === t ? null : t)} className={`shrink-0 rounded-full px-3 py-1 text-xs ${tag === t ? 'bg-accent text-black' : 'bg-card2 text-muted'}`}>
                  #{t}
                </button>
              ))}
            </div>
          )}
          {byDay.length === 0 ? (
            <Empty icon="📝" text={entries?.length ? 'Keine Treffer.' : 'Noch keine Einträge.'} />
          ) : (
            byDay.map(([date, items]) => (
              <Card key={date} title={fmt(date, 'EEEE, d. MMMM yyyy')}>
                <ul className="-my-3 divide-y divide-line">
                  {items.map((e) => (
                    <LogItem key={e.id} entry={e} project={projects.find((p) => p.id === e.projectId)} />
                  ))}
                </ul>
              </Card>
            ))
          )}
        </>
      )}
      {tab === 'projekte' && list('projekt')}
      {tab === 'ideen' && list('idee')}
      <ProjectForm key={form.key} open={form.open} defaultType={form.type} onClose={() => setForm((f) => ({ ...f, open: false }))} />
    </Page>
  );
}
