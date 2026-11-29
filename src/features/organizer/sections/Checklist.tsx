import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../../lib/api';
import { Badge, EmptyState, ErrorText, PageHeader, SkeletonRows } from '../../../components/ui';
import { formatDate } from '../../../lib/format';
import { useEventId, usePlan } from '../EventContext';

interface Item { id: string; title: string; dueDate: string | null; doneAt: string | null; category: string | null }

export default function Checklist() {
  const eventId = useEventId();
  const qc = useQueryClient();
  const { canWrite } = usePlan();
  const base = `/api/app/events/${eventId}/checklist`;
  const q = useQuery({ queryKey: ['checklist', eventId], queryFn: () => api.get<{ items: Item[] }>(base) });
  const [title, setTitle] = useState('');
  const [due, setDue] = useState('');
  const [hideDone, setHideDone] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const refresh = () => { qc.invalidateQueries({ queryKey: ['checklist', eventId] }); qc.invalidateQueries({ queryKey: ['summary', eventId] }); };
  const toggle = useMutation({ mutationFn: (i: Item) => api.patch(`${base}/${i.id}`, { done: !i.doneAt }), onSuccess: refresh, onError: setErr });
  const add = useMutation({ mutationFn: () => api.post(base, { title, dueDate: due ? new Date(due + 'T12:00:00').toISOString() : null }), onSuccess: () => { setTitle(''); setDue(''); refresh(); }, onError: setErr });
  const del = useMutation({ mutationFn: (id: string) => api.del(`${base}/${id}`), onSuccess: refresh });
  const reset = useMutation({ mutationFn: () => api.post(`${base}/reset-template`), onSuccess: refresh });

  const items = (q.data?.items ?? []).filter((i) => !hideDone || !i.doneAt);
  const now = new Date().toISOString();
  const done = q.data?.items.filter((i) => i.doneAt).length ?? 0;
  const total = q.data?.items.length ?? 0;
  const groups = new Map<string, Item[]>();
  for (const i of items) {
    const k = i.dueDate ? new Intl.DateTimeFormat('es-CL', { month: 'long', year: 'numeric', timeZone: 'America/Santiago' }).format(new Date(i.dueDate)) : 'Sin fecha';
    groups.set(k, [...(groups.get(k) ?? []), i]);
  }
  return (
    <div className="max-w-3xl">
      <PageHeader title="Checklist" subtitle={`${done} de ${total} tareas completadas · fechas calculadas desde el día del evento`} actions={canWrite && (
        <button className="btn-ghost btn-sm" onClick={() => confirm('Se reemplazarán todas las tareas por la plantilla del tipo de evento. ¿Continuar?') && reset.mutate()}>Restaurar plantilla</button>
      )} />
      <div className="mb-4 h-2 overflow-hidden rounded-full bg-stone-200"><div className="h-full bg-emerald-500 transition-all" style={{ width: `${total ? (done / total) * 100 : 0}%` }} /></div>
      {canWrite && (
        <form className="card mb-4 flex flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); if (title.trim()) add.mutate(); }}>
          <input className="input" placeholder="Nueva tarea…" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Nueva tarea" />
          <input className="input sm:w-44" type="date" value={due} onChange={(e) => setDue(e.target.value)} aria-label="Fecha límite" />
          <button className="btn-primary">Agregar</button>
        </form>
      )}
      <label className="mb-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} /> Ocultar completadas</label>
      <ErrorText error={err} />
      {q.isLoading ? <SkeletonRows /> : items.length === 0 ? <EmptyState icon="📝" title="Nada pendiente" /> : (
        <div className="space-y-5">
          {[...groups.entries()].map(([month, list]) => (
            <section key={month}>
              <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-stone-500">{month}</h2>
              <ul className="card divide-y divide-stone-100 p-0">
                {list.map((i) => (
                  <li key={i.id} className="flex items-center gap-3 px-4 py-2.5">
                    <input type="checkbox" className="h-5 w-5 accent-emerald-600" checked={!!i.doneAt} disabled={!canWrite} onChange={() => toggle.mutate(i)} aria-label={i.title} />
                    <div className="min-w-0 flex-1">
                      <div className={i.doneAt ? 'text-stone-400 line-through' : ''}>{i.title}</div>
                      <div className="text-xs text-stone-500">{i.category}{i.dueDate ? ` · ${formatDate(i.dueDate, { dateStyle: 'medium' })}` : ''}</div>
                    </div>
                    {!i.doneAt && i.dueDate && i.dueDate < now && <Badge tone="red">Atrasada</Badge>}
                    {canWrite && <button className="btn-ghost btn-sm" onClick={() => del.mutate(i.id)} aria-label={`Eliminar ${i.title}`}>✕</button>}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
