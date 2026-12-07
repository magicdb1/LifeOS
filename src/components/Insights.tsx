import { Card } from './ui';
import { computeInsights, computeRecords, useInsightData } from '../lib/insights';

/** 💡 Observations about your data (records, trends, best weekday). `max` limits how many. */
export function InsightsCard({ max = 5 }: { max?: number }) {
  const data = useInsightData();
  if (!data) return null;
  const list = computeInsights(data).slice(0, max);
  return (
    <Card title="💡 Insights">
      {list.length === 0 ? (
        <p className="text-sm text-muted">Sobald du ein paar Wochen dabei bist, findest du hier Muster und Rekorde aus deinen Daten.</p>
      ) : (
        <ul className="space-y-3">
          {list.map((i) => (
            <li key={i.text} className="flex gap-3 text-sm">
              <span className="text-lg leading-5">{i.icon}</span>
              <span>{i.text}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** 🏆 All-time bests. */
export function RecordsCard() {
  const data = useInsightData();
  if (!data) return null;
  const rows = computeRecords(data);
  if (!rows.length) return null;
  return (
    <Card title="🏆 Rekorde">
      <ul className="divide-y divide-line">
        {rows.map((r) => (
          <li key={r.label} className="flex items-center gap-3 py-2">
            <span className="text-lg">{r.icon}</span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm">{r.label}</span>
              {r.hint && <span className="block truncate text-xs text-muted">{r.hint}</span>}
            </span>
            <span className="font-bold tabular-nums">{r.value}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
