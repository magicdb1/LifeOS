import { useEffect, useState } from 'react';
import { dismissToast, onToast, type Toast } from '../lib/toast';

export function Toaster() {
  const [t, setT] = useState<Toast | null>(null);
  useEffect(() => onToast(setT), []);
  if (!t) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+68px)] z-50 flex justify-center px-4">
      <div key={t.id} className="animate-slide-up pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-2xl bg-fg px-4 py-3 text-sm text-bg shadow-lg">
        <span className="min-w-0 flex-1">{t.text}</span>
        {t.action && (
          <button
            className="-my-2 -mr-2 shrink-0 px-3 py-2 font-semibold text-accent"
            onClick={() => {
              t.action!.run();
              dismissToast();
            }}
          >
            {t.action.label}
          </button>
        )}
      </div>
    </div>
  );
}
