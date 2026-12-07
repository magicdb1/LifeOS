import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { format, parseISO } from 'date-fns';
import { de } from 'date-fns/locale';
import { computeRecap, defaultRecapMonth, useInsightData, type Recap as RecapT } from '../lib/insights';
import { levelTitle } from '../lib/achievements';
import { confetti } from '../lib/confetti';
import { setSetting } from '../db/schema';
import { recapImage } from '../lib/recapImage';
import { toast } from '../lib/toast';

const SLIDE_MS = 6000;
const BG = [
  'from-emerald-600 to-teal-900',
  'from-sky-600 to-indigo-900',
  'from-fuchsia-600 to-purple-900',
  'from-amber-500 to-orange-800',
  'from-rose-600 to-red-900',
  'from-violet-600 to-indigo-900',
  'from-teal-500 to-emerald-900',
  'from-zinc-700 to-zinc-950',
];


export default function Recap() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const month = /^\d{4}-\d{2}$/.test(params.get('month') ?? '') ? params.get('month')! : defaultRecapMonth();
  const data = useInsightData();
  const recap = useMemo(() => (data ? computeRecap(data, month) : null), [data, month]);
  const [i, setI] = useState(0);
  const slides = recap ? buildSlides(recap) : [];
  const last = slides.length - 1;

  useEffect(() => void setSetting('recapSeen', month), [month]);
  // auto-advance, except on the last slide
  useEffect(() => {
    if (!slides.length || i >= last) return;
    const t = setTimeout(() => setI((x) => Math.min(last, x + 1)), SLIDE_MS);
    return () => clearTimeout(t);
  }, [i, last, slides.length]);
  useEffect(() => {
    if (recap && i === last && recap.levelTo > recap.levelFrom) confetti({ big: true });
    else if (recap && i === last) confetti();
  }, [i, last, recap]);

  if (!recap) return null;
  const close = () => nav(-1);

  async function save() {
    try {
      const blob = await recapImage(recap!);
      const file = new File([blob], `LifeOS-${recap!.month}.png`, { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: `Mein ${recap!.label}` });
      else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = file.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        toast('📸 Bild gespeichert');
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') toast(`❌ ${(e as Error).message}`);
    }
  }

  return (
    <div className={`fixed inset-0 z-[45] flex flex-col bg-gradient-to-br ${BG[i % BG.length]} text-white transition-colors duration-500`}>
      {/* story progress */}
      <div className="flex gap-1 px-3 pt-[calc(env(safe-area-inset-top)+12px)]">
        {slides.map((_, k) => (
          <div key={k} className="h-1 flex-1 overflow-hidden rounded-full bg-white/30">
            <div className={`h-full bg-white ${k === i ? 'animate-[grow_6s_linear_forwards]' : ''}`} style={{ width: k < i ? '100%' : k === i && i === last ? '100%' : k === i ? undefined : '0%' }} />
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between px-4 pt-3 text-sm text-white/80">
        <span>🎬 Monats-Recap</span>
        <button onClick={close} className="px-2 text-xl leading-none" aria-label="Schliessen">✕</button>
      </div>

      {/* tap left = back, right = next */}
      <div className="relative flex flex-1 items-center justify-center px-8 text-center">
        <button className="absolute inset-y-0 left-0 w-1/3" aria-label="Zurück" onClick={() => setI((x) => Math.max(0, x - 1))} />
        <button className="absolute inset-y-0 right-0 w-2/3" aria-label="Weiter" onClick={() => setI((x) => Math.min(last, x + 1))} disabled={i === last} />
        <div key={i} className="pointer-events-none animate-recap-in">{slides[i]}</div>
      </div>

      {i === last && (
        <div className="grid gap-2 px-6 pb-[calc(env(safe-area-inset-bottom)+24px)]">
          <button onClick={save} className="rounded-2xl bg-white py-3 font-semibold text-black">📸 Als Bild speichern</button>
          <button onClick={() => setI(0)} className="py-2 text-sm text-white/80">Nochmal ansehen</button>
        </div>
      )}
    </div>
  );
}

function Big({ children }: { children: ReactNode }) {
  return <div className="text-7xl font-black tabular-nums tracking-tight">{children}</div>;
}
function Small({ children }: { children: ReactNode }) {
  return <div className="mt-3 text-lg text-white/85">{children}</div>;
}

function buildSlides(r: RecapT): ReactNode[] {
  const month = format(parseISO(`${r.month}-01`), 'MMMM', { locale: de });
  const s: ReactNode[] = [
    <>
      <div className="text-6xl">🎬</div>
      <div className="mt-4 text-4xl font-black">Dein {month}</div>
      <Small>So lief dein Monat. Tippe, um weiterzugehen.</Small>
    </>,
    <>
      <div className="text-lg text-white/85">Habits erledigt</div>
      <Big>{r.habitsDone}</Big>
      <Small>
        an {r.activeDays} Tagen · {Math.round(r.rate * 100)}% von allem
        {r.perfectDays > 0 && <><br />✨ {r.perfectDays} perfekte {r.perfectDays === 1 ? 'Tag' : 'Tage'}</>}
      </Small>
    </>,
  ];
  if (r.topHabit) {
    s.push(
      <>
        <div className="text-lg text-white/85">Dein Top-Habit</div>
        <div className="my-3 text-8xl">{r.topHabit.emoji}</div>
        <div className="text-3xl font-black">{r.topHabit.name}</div>
        <Small>
          {r.topHabit.count}× erledigt
          {r.bestStreak && <><br />🔥 Beste Serie: {r.bestStreak.count} ({r.bestStreak.emoji} {r.bestStreak.name})</>}
        </Small>
      </>,
    );
  }
  if (r.bestWeekday) {
    s.push(
      <>
        <div className="text-lg text-white/85">Dein stärkster Tag</div>
        <div className="mt-3 text-5xl font-black">{r.bestWeekday}</div>
        <Small>An keinem Tag hast du mehr Habits geschafft.</Small>
      </>,
    );
  }
  s.push(
    <>
      <div className="text-lg text-white/85">Todos erledigt</div>
      <Big>{r.todosDone}</Big>
      <Small>{r.busiestTodoDay ? `Produktivster Tag: ${format(parseISO(r.busiestTodoDay.date), 'EEEE, d. MMM', { locale: de })} mit ${r.busiestTodoDay.count}` : 'Nächsten Monat packst du mehr an! 💪'}</Small>
    </>,
    <>
      <div className="text-lg text-white/85">Verdient</div>
      <Big>+{r.xp.toLocaleString('de-CH')} XP</Big>
      <Small>
        {r.levelTo > r.levelFrom ? (
          <>⬆️ Level {r.levelFrom} → <b>{r.levelTo}</b><br />Du bist jetzt „{levelTitle(r.levelTo)}“</>
        ) : (
          <>Level {r.levelTo} „{levelTitle(r.levelTo)}“</>
        )}
      </Small>
    </>,
  );
  if (r.badges.length) {
    s.push(
      <>
        <div className="text-lg text-white/85">Neue Erfolge</div>
        <div className="my-4 text-6xl leading-tight">{r.badges.map((b) => b.emoji).join(' ')}</div>
        <Small>{r.badges.map((b) => b.title).join(' · ')}</Small>
      </>,
    );
  }
  s.push(
    <>
      <div className="text-3xl font-black">Dein {month} in Zahlen</div>
      <div className="mt-6 grid grid-cols-2 gap-3 text-left">
        <Tile n={r.habitsDone} label="Habits" />
        <Tile n={r.todosDone} label="Todos" />
        <Tile n={`+${r.xp}`} label="XP" />
        <Tile n={r.bestStreak?.count ?? 0} label="beste Serie 🔥" />
      </div>
      <Small>Stark gemacht! 🎉</Small>
    </>,
  );
  return s;
}

function Tile({ n, label }: { n: ReactNode; label: string }) {
  return (
    <div className="rounded-2xl bg-white/15 p-4">
      <div className="text-3xl font-black tabular-nums">{n}</div>
      <div className="text-sm text-white/80">{label}</div>
    </div>
  );
}
