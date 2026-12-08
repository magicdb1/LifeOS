import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { TodoScope } from '../db/schema';
import { Card, Empty, Page, ProgressBar, Segmented, PageSkeleton } from '../components/ui';
import { TodoAdd, TodoItem } from '../components/TodoParts';
import { IdeaList } from '../components/Ideas';
import { useToday } from '../lib/hooks';
import { currentKey, keyLabel, moveTodos, shiftKey, useOverdue, useTodos } from '../lib/todos';

type Tab = TodoScope | 'ideen';
const PLACEHOLDER: Record<TodoScope, string> = { day: 'Was steht heute an?', week: 'Was willst du diese Woche schaffen?', month: 'Ziel für diesen Monat …' };

export default function Todos() {
  const [params, setParams] = useSearchParams();
  const raw = params.get('tab');
  const tab: Tab = raw === 'week' || raw === 'month' || raw === 'ideen' ? raw : 'day';
  const setTab = (t: Tab) => setParams({ tab: t }, { replace: true });

  return (
    <Page title="Todos">
      <Segmented<Tab>
        value={tab}
        onChange={setTab}
        options={[
          { value: 'day', label: 'Tag' },
          { value: 'week', label: 'Woche' },
          { value: 'month', label: 'Monat' },
          { value: 'ideen', label: '💡 Ideen' },
        ]}
      />
      {tab === 'ideen' ? <IdeaList /> : <ScopeView key={tab} scope={tab} focusAdd={params.get('new') === '1'} />}
    </Page>
  );
}

/** `focusAdd`: opened from the "Neues Todo" home screen shortcut, so the keyboard comes up. */
function ScopeView({ scope, focusAdd }: { scope: TodoScope; focusAdd?: boolean }) {
  useToday(); // re-render after midnight, so "now" moves on
  const now = currentKey(scope);
  const [period, setPeriod] = useState(now);
  const todos = useTodos(scope, period);
  const overdue = useOverdue(scope, now);
  const isCurrent = period === now;

  if (!todos) return <PageSkeleton cards={2} />;
  const open = todos.filter((t) => !t.done);
  const done = todos.filter((t) => t.done).sort((a, b) => (b.doneAt ?? '').localeCompare(a.doneAt ?? ''));

  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <button onClick={() => setPeriod(shiftKey(scope, period, -1))} className="rounded-xl bg-card2 px-3 py-2 text-lg leading-none" aria-label="Zurück">‹</button>
        <button onClick={() => setPeriod(now)} className="min-w-0 flex-1 truncate text-center text-sm font-semibold">
          {keyLabel(scope, period)}
        </button>
        <button onClick={() => setPeriod(shiftKey(scope, period, 1))} className="rounded-xl bg-card2 px-3 py-2 text-lg leading-none" aria-label="Weiter">›</button>
      </div>

      <Card>
        <TodoAdd scope={scope} period={period} placeholder={isCurrent ? PLACEHOLDER[scope] : undefined} autoFocus={focusAdd} />
        {todos.length > 0 && (
          <div className="mt-3 flex items-center gap-3">
            <div className="flex-1"><ProgressBar value={done.length / todos.length} /></div>
            <span className="text-xs tabular-nums text-muted">{done.length}/{todos.length}</span>
          </div>
        )}
        {open.length > 0 && <ul className="mt-1 divide-y divide-line">{open.map((t) => <TodoItem key={t.id} todo={t} />)}</ul>}
        {todos.length === 0 && <p className="mt-3 text-center text-sm text-muted">Noch nichts geplant.</p>}
        {todos.length > 0 && open.length === 0 && <p className="mt-3 text-center text-sm text-muted">Alles erledigt 🎉</p>}
      </Card>

      {isCurrent && overdue && overdue.length > 0 && (
        <Card
          title={`Von früher · ${overdue.length}`}
          action={
            <button className="text-sm text-accent" onClick={() => moveTodos(overdue.map((t) => t.id), scope, now)}>
              Alle übernehmen
            </button>
          }
        >
          <ul className="-my-2 divide-y divide-line">
            {overdue.map((t) => <TodoItem key={t.id} todo={t} hint={keyLabel(scope, t.period).split(' · ')[0]} />)}
          </ul>
        </Card>
      )}

      {done.length > 0 && (
        <details className="rounded-2xl border border-line bg-card p-4">
          <summary className="cursor-pointer text-sm font-semibold uppercase tracking-wide text-muted">Erledigt · {done.length}</summary>
          <ul className="mt-1 divide-y divide-line">{done.map((t) => <TodoItem key={t.id} todo={t} />)}</ul>
        </details>
      )}

      {!isCurrent && todos.length === 0 && <Empty icon="🗓️" text="Du kannst hier schon im Voraus planen." />}
    </>
  );
}
