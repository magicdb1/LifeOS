import { useState } from 'react';
import { db, type Project, type ProjectStatus, type ProjectType } from '../db/schema';
import { Button, ColorPicker, Input, Label, Segmented, Sheet, Textarea, COLORS } from './ui';

export function ProjectForm({ open, onClose, project, defaultType = 'projekt' }: { open: boolean; onClose: () => void; project?: Project; defaultType?: ProjectType }) {
  const [name, setName] = useState(project?.name ?? '');
  const [type, setType] = useState<ProjectType>(project?.type ?? defaultType);
  const [status, setStatus] = useState<ProjectStatus>(project?.status ?? 'aktiv');
  const [color, setColor] = useState(project?.color ?? COLORS[1]);
  const [description, setDescription] = useState(project?.description ?? '');

  async function save() {
    if (!name.trim()) return;
    const data = { name: name.trim(), type, status, color, description: description.trim() || undefined };
    if (project) await db.projects.update(project.id, data);
    else await db.projects.add({ ...data, createdAt: new Date().toISOString() } as Project);
    onClose();
  }

  return (
    <Sheet open={open} onClose={onClose} title={project ? 'Bearbeiten' : type === 'idee' ? 'Neue Idee' : 'Neues Projekt'}>
      <Segmented value={type} onChange={setType} options={[{ value: 'projekt', label: '📁 Projekt' }, { value: 'idee', label: '💡 Idee' }]} />
      <Label text="Name">
        <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={type === 'idee' ? 'z.B. App für ...' : 'z.B. Portfolio-Website'} />
      </Label>
      <Label text="Beschreibung">
        <Textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Worum geht's?" />
      </Label>
      <Label text="Status">
        <Segmented value={status} onChange={setStatus} options={[{ value: 'aktiv', label: 'Aktiv' }, { value: 'pausiert', label: 'Pausiert' }, { value: 'fertig', label: 'Fertig' }]} />
      </Label>
      <Label text="Farbe">
        <ColorPicker value={color} onChange={setColor} />
      </Label>
      <Button className="w-full" onClick={save} disabled={!name.trim()}>
        Speichern
      </Button>
    </Sheet>
  );
}
