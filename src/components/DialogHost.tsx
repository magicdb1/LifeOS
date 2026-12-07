import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Button, Sheet } from './ui';
import { onDialog, type DialogRequest } from '../lib/dialog';

export function DialogHost() {
  const [d, setD] = useState<DialogRequest | null>(null);
  const open = useRef<DialogRequest | null>(null);
  useEffect(() => onDialog((x) => { open.current = x; setD(x); }), []);
  // a question belongs to the page that asked it: leaving the page cancels it
  const { pathname } = useLocation();
  useEffect(() => () => open.current?.resolve(null), [pathname]);
  if (!d) return null;
  return (
    <Sheet open onClose={() => d.resolve(null)} title={d.title} closeLabel="Abbrechen">
      {d.text && <p className="text-sm text-muted">{d.text}</p>}
      <div className="grid gap-2 pt-1">
        {d.choices.map((c) => (
          <Button key={c.label} variant={c.variant ?? 'primary'} className="w-full py-3" onClick={() => d.resolve(c.value)}>
            {c.label}
          </Button>
        ))}
      </div>
    </Sheet>
  );
}
