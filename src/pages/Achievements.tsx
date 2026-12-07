import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Card, Page, ProgressBar } from '../components/ui';
import { announce, useBadges } from '../lib/achievements';
import { fmt } from '../lib/dates';

export default function Achievements() {
  const badges = useBadges();
  const [params] = useSearchParams();
  // badges reached via sync or older data: unlock (and announce) them now
  useEffect(() => void announce().catch(() => {}), []);
  if (!badges) return null;
  const done = badges.filter((b) => b.unlocked).length;

  return (
    <Page title="🏅 Erfolge" subtitle={`${done} von ${badges.length} freigeschaltet`} back={params.get('from') === 'review' ? '/review' : '/habits'}>
      <Card>
        <ProgressBar value={done / badges.length} />
      </Card>
      <div className="grid grid-cols-2 gap-3">
        {badges.map((b) => (
          <div key={b.id} className={`flex flex-col items-center gap-1 rounded-2xl bg-card p-4 text-center ${b.unlocked ? '' : 'opacity-60'}`}>
            <span className={`text-4xl ${b.unlocked ? '' : 'grayscale'}`}>{b.unlocked ? b.emoji : '🔒'}</span>
            <span className="font-semibold">{b.title}</span>
            <span className="text-xs text-muted">{b.desc}</span>
            {b.unlocked ? (
              <span className="mt-1 text-xs text-accent">{b.at ? `✓ ${fmt(b.at, 'd. MMM yyyy')}` : '✓ geschafft'}</span>
            ) : (
              <div className="mt-1 w-full">
                <ProgressBar value={Math.min(1, b.value / b.goal)} />
                <span className="text-xs tabular-nums text-muted">
                  {Math.min(b.value, b.goal)}/{b.goal}
                </span>
              </div>
            )}
          </div>
        ))}
      </div>
    </Page>
  );
}
