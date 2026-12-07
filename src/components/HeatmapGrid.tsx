import { useMemo } from 'react';
import { format, parseISO } from 'date-fns';
import { de } from 'date-fns/locale';
import { heatmapWeeks, today, fmt } from '../lib/dates';

const DAY_LABELS = ['Mo', '', 'Mi', '', 'Fr', '', 'So'];
const OPACITY = [0, 0.35, 0.55, 0.78, 1];

/**
 * GitHub-style grid: one column per week (Mon–Sun), last `days` days.
 * level(date) returns 0–4. If `color` is given, levels are rendered as opacity of that color.
 * Days in `frozen` (and level 0) are drawn icy blue with a ❄.
 */
export function HeatmapGrid({ level, days = 90, color, onTap, end, compact = false, frozen }: { level: (date: string) => number; days?: number; color?: string; onTap?: (date: string) => void; end?: Date; compact?: boolean; /** Days a streak freeze covered: shown as ❄. */ frozen?: Set<string> }) {
  const weeks = useMemo(() => heatmapWeeks(end ?? new Date(), days), [days, end]);
  const t = today();

  const monthLabels = weeks.map((w, i) => {
    const first = w.find(Boolean);
    if (!first) return '';
    const m = format(parseISO(first), 'MMM', { locale: de });
    const prev = i > 0 ? weeks[i - 1].find(Boolean) : null;
    return !prev || format(parseISO(prev), 'MMM') !== format(parseISO(first), 'MMM') ? m : '';
  });

  return (
    <div className={compact ? 'w-full max-w-[240px]' : 'w-full'}>
      <div className="grid gap-[3px]" style={{ gridTemplateColumns: `${compact ? '' : '18px '}repeat(${weeks.length}, minmax(0, 1fr))` }}>
        {!compact && <div />}
        {!compact &&
          monthLabels.map((m, i) => (
            <div key={i} className="h-4 overflow-visible whitespace-nowrap text-[10px] leading-4 text-muted">
              {m}
            </div>
          ))}
        {DAY_LABELS.map((dl, row) => (
          <Row key={row}>
            {!compact && <div className="text-[9px] leading-none text-muted self-center">{dl}</div>}
            {weeks.map((w, col) => {
              const d = w[row];
              if (!d) return <div key={col} className="aspect-square" />;
              const l = level(d);
              const ice = l === 0 && !!frozen?.has(d);
              const style = ice ? { background: '#7dd3fc55' } : color ? { background: l > 0 ? color : undefined, opacity: l > 0 ? OPACITY[l] : undefined } : undefined;
              const Cell = onTap ? 'button' : 'div';
              return (
                <Cell
                  key={col}
                  title={ice ? `${fmt(d)} · ❄️ Freeze` : fmt(d)}
                  onClick={onTap ? () => onTap(d) : undefined}
                  className={`aspect-square rounded-[3px] ${ice ? 'grid place-items-center text-[7px] leading-none text-sky-300' : color ? (l > 0 ? '' : 'bg-heat-0') : `bg-heat-${l}`} ${d === t ? 'ring-1 ring-fg/70' : ''}`}
                  style={style}
                >
                  {ice && !compact ? '❄' : null}
                </Cell>
              );
            })}
          </Row>
        ))}
      </div>
      {!compact && !color && (
        <div className="mt-2 flex items-center justify-end gap-1 text-[10px] text-muted">
          weniger
          {[0, 1, 2, 3, 4].map((l) => (
            <span key={l} className={`h-2.5 w-2.5 rounded-[2px] bg-heat-${l}`} />
          ))}
          mehr
        </div>
      )}
    </div>
  );
}

// `display: contents` keeps each row's cells as direct grid children
const Row = ({ children }: { children: React.ReactNode }) => <div className="contents">{children}</div>;

// Ensure Tailwind generates dynamic classes
export const _heatClasses = 'bg-heat-0 bg-heat-1 bg-heat-2 bg-heat-3 bg-heat-4';
