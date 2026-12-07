import { useEffect, useState } from 'react';
import { Button, Sheet } from './ui';
import { onDialog, type DialogRequest } from '../lib/dialog';

export function DialogHost() {
  const [d, setD] = useState<DialogRequest | null>(null);
  useEffect(() => onDialog(setD), []);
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
