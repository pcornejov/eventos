import { useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { DndContext, KeyboardSensor, PointerSensor, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { api } from '../../../lib/api';
import { Badge, EmptyState, ErrorText, Field, Modal, PageHeader, PageLoader } from '../../../components/ui';
import { useEventDetail, useEventId, usePlan } from '../EventContext';
import { FeatureGate } from '../FeatureGate';
import { GuestAssignRow, type PlanGuest, type PlanTable } from '../tables/GuestAssignRow';
import { TableNode } from '../tables/TableNode';

interface Rule { id: string; guestAId: string; guestBId: string; rule: 'together' | 'apart' }
interface Data { tables: PlanTable[]; guests: PlanGuest[]; rules: Rule[]; warnings: { ruleId: string; rule: string; message: string; guestIds: [string, string] }[] }

const CANVAS_W = 1100;
const CANVAS_H = 720;

export default function Tables() {
  return (
    <FeatureGate feature="feature_tables" description="Arma el plano de mesas arrastrando a tus invitados confirmados, con reglas de quién va junto y exportes en PDF/PNG.">
      <TablesInner />
    </FeatureGate>
  );
}

function Unassigned({ children }: { children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: 'unassigned' });
  return <ul ref={setNodeRef} className={`min-h-24 space-y-1.5 rounded-lg p-1 ${isOver ? 'bg-brand-50' : ''}`} aria-label="Invitados sin mesa">{children}</ul>;
}

function TablesInner() {
  const eventId = useEventId();
  const { data: ev } = useEventDetail();
  const qc = useQueryClient();
  const { canWrite } = usePlan();
  const base = `/api/app/events/${eventId}/tables`;
  const key = ['tables', eventId];
  const q = useQuery({ queryKey: key, queryFn: () => api.get<Data>(base) });
  const [selected, setSelected] = useState<string | null>(null);
  const [newTable, setNewTable] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const [err, setErr] = useState<unknown>(null);
  const planRef = useRef<HTMLDivElement>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor));
  const refresh = () => qc.invalidateQueries({ queryKey: key });

  const assign = useMutation({
    mutationFn: ({ guestId, tableId }: { guestId: string; tableId: string | null }) => api.put(`${base}/assign`, { guestId, tableId }),
    onMutate: async ({ guestId, tableId }) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<Data>(key);
      if (prev) qc.setQueryData<Data>(key, { ...prev, guests: prev.guests.map((g) => (g.id === guestId ? { ...g, tableId } : g)) });
      return { prev };
    },
    onError: (e, _v, ctx) => { if (ctx?.prev) qc.setQueryData(key, ctx.prev); setErr(e); },
    onSuccess: () => setErr(null),
    onSettled: refresh,
  });
  const patchTable = useMutation({
    mutationFn: ({ id, ...patch }: Partial<PlanTable> & { id: string }) => api.patch(`${base}/${id}`, patch),
    onMutate: async ({ id, ...patch }) => {
      const prev = qc.getQueryData<Data>(key);
      if (prev) qc.setQueryData<Data>(key, { ...prev, tables: prev.tables.map((t) => (t.id === id ? { ...t, ...patch } : t)) });
      return { prev };
    },
    onError: (e, _v, ctx) => { if (ctx?.prev) qc.setQueryData(key, ctx.prev); setErr(e); },
    onSettled: refresh,
  });
  const delTable = useMutation({ mutationFn: (id: string) => api.del(`${base}/${id}`), onSuccess: () => { setSelected(null); refresh(); } });

  const occupancy = useMemo(() => {
    const o: Record<string, number> = {};
    for (const g of q.data?.guests ?? []) if (g.tableId) o[g.tableId] = (o[g.tableId] ?? 0) + 1;
    return o;
  }, [q.data]);
  const warnIds = useMemo(() => new Set((q.data?.warnings ?? []).flatMap((w) => w.guestIds)), [q.data]);

  if (q.isLoading) return <PageLoader />;
  if (!q.data) return <ErrorText error={q.error} />;
  const { tables, guests, warnings } = q.data;
  const unassigned = guests.filter((g) => !g.tableId && g.fullName.toLowerCase().includes(filter.toLowerCase()));
  const sel = tables.find((t) => t.id === selected) ?? null;
  const totalCap = tables.reduce((s, t) => s + t.capacity, 0);

  const onDragEnd = (e: DragEndEvent) => {
    const d = e.active.data.current as { type: 'table'; tableId: string } | { type: 'guest'; guestId: string } | undefined;
    if (!d || !canWrite) return;
    if (d.type === 'table') {
      const t = tables.find((x) => x.id === d.tableId);
      if (!t || (Math.abs(e.delta.x) < 1 && Math.abs(e.delta.y) < 1)) return;
      patchTable.mutate({ id: t.id, x: Math.round(Math.min(CANVAS_W - 80, Math.max(0, t.x + e.delta.x))), y: Math.round(Math.min(CANVAS_H - 80, Math.max(0, t.y + e.delta.y))) });
    } else {
      const overId = e.over?.id ? String(e.over.id) : null;
      if (!overId) return;
      const tableId = overId.startsWith('drop:') ? overId.slice(5) : overId === 'unassigned' ? null : undefined;
      if (tableId === undefined) return;
      const g = guests.find((x) => x.id === d.guestId);
      if (g && g.tableId !== tableId) assign.mutate({ guestId: d.guestId, tableId });
    }
  };

  const exportImage = async (kind: 'png' | 'pdf') => {
    if (!planRef.current) return;
    const { toPng } = await import('html-to-image');
    const dataUrl = await toPng(planRef.current, { pixelRatio: 2, backgroundColor: '#ffffff' });
    const name = `plano-mesas-${ev?.event.slug ?? 'evento'}`;
    if (kind === 'png') {
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `${name}.png`;
      a.click();
    } else {
      const { jsPDF } = await import('jspdf');
      const pdf = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
      const pw = pdf.internal.pageSize.getWidth();
      const ph = pdf.internal.pageSize.getHeight();
      pdf.setFontSize(14);
      pdf.text(`${ev?.event.title ?? ''} — Plano de mesas`, 30, 30);
      const ratio = Math.min((pw - 60) / CANVAS_W, (ph - 70) / CANVAS_H);
      pdf.addImage(dataUrl, 'PNG', 30, 45, CANVAS_W * ratio, CANVAS_H * ratio);
      pdf.addPage();
      pdf.setFontSize(14);
      pdf.text('Lista por mesa', 30, 30);
      let y = 55;
      pdf.setFontSize(10);
      for (const t of tables) {
        const names = guests.filter((g) => g.tableId === t.id).map((g) => g.fullName);
        const lines = pdf.splitTextToSize(`${t.name} (${names.length}/${t.capacity}): ${names.join(', ') || '—'}`, pw - 60) as string[];
        if (y + lines.length * 13 > ph - 30) { pdf.addPage(); y = 40; }
        pdf.text(lines, 30, y);
        y += lines.length * 13 + 6;
      }
      pdf.save(`${name}.pdf`);
    }
  };

  return (
    <div>
      <PageHeader
        title="Mesas"
        subtitle={`${guests.filter((g) => g.tableId).length} de ${guests.length} confirmados con mesa · capacidad total ${totalCap}`}
        actions={<>
          <button className="btn-secondary" onClick={() => setListOpen(true)}>Lista por mesa</button>
          <button className="btn-secondary" onClick={() => exportImage('png')}>PNG</button>
          <button className="btn-secondary" onClick={() => exportImage('pdf')}>PDF</button>
          {canWrite && <button className="btn-secondary" onClick={() => setRulesOpen(true)}>Reglas ({q.data.rules.length})</button>}
          {canWrite && <button className="btn-primary" onClick={() => setNewTable(true)}>Nueva mesa</button>}
        </>}
      />
      <ErrorText error={err} />
      {warnings.length > 0 && (
        <div className="mb-4 rounded-3xl bg-pink p-5 text-sm text-brand-700" role="status">
          <strong>Advertencias:</strong>
          <ul className="list-disc pl-5">{warnings.map((w) => <li key={w.ruleId}>{w.message}</li>)}</ul>
        </div>
      )}
      <DndContext sensors={sensors} onDragEnd={onDragEnd}>
        <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
          <aside className="card max-h-[75vh] overflow-y-auto p-3">
            <h2 className="mb-2 font-display text-lg font-extrabold text-brand-700">Sin mesa ({guests.filter((g) => !g.tableId).length})</h2>
            <input className="input mb-2 py-1.5" placeholder="Buscar…" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Buscar invitado" />
            <Unassigned>
              {unassigned.map((g) => <GuestAssignRow key={g.id} guest={g} tables={tables} occupancy={occupancy} onAssign={(guestId, tableId) => assign.mutate({ guestId, tableId })} warn={warnIds.has(g.id)} />)}
              {unassigned.length === 0 && <li className="py-4 text-center text-xs text-muted">Todos los confirmados tienen mesa</li>}
            </Unassigned>
            {sel && (
              <div className="mt-4 border-t border-brand-700/10 pt-3">
                <div className="mb-2 flex items-center justify-between">
                  <h2 className="font-display text-lg font-extrabold text-brand-700">{sel.name}</h2>
                  <Badge tone={(occupancy[sel.id] ?? 0) >= sel.capacity ? 'red' : 'green'}>{occupancy[sel.id] ?? 0}/{sel.capacity}</Badge>
                </div>
                {canWrite && (
                  <div className="mb-2 flex flex-wrap gap-1">
                    <button className="btn-secondary btn-sm" onClick={() => patchTable.mutate({ id: sel.id, rotation: (sel.rotation - 15) % 360 })} aria-label="Rotar a la izquierda">⟲ 15°</button>
                    <button className="btn-secondary btn-sm" onClick={() => patchTable.mutate({ id: sel.id, rotation: (sel.rotation + 15) % 360 })} aria-label="Rotar a la derecha">⟳ 15°</button>
                    <button className="btn-secondary btn-sm" onClick={() => { const n = prompt('Nombre de la mesa', sel.name); if (n) patchTable.mutate({ id: sel.id, name: n }); }}>Renombrar</button>
                    <button className="btn-secondary btn-sm" onClick={() => { const n = Number(prompt('Capacidad', String(sel.capacity))); if (n > 0) patchTable.mutate({ id: sel.id, capacity: n }); }}>Capacidad</button>
                    <button className="btn-danger btn-sm" onClick={() => confirm(`¿Eliminar ${sel.name}?`) && delTable.mutate(sel.id)}>Eliminar</button>
                  </div>
                )}
                <ul className="space-y-1.5">
                  {guests.filter((g) => g.tableId === sel.id).map((g) => <GuestAssignRow key={g.id} guest={g} tables={tables} occupancy={occupancy} onAssign={(guestId, tableId) => assign.mutate({ guestId, tableId })} warn={warnIds.has(g.id)} />)}
                </ul>
              </div>
            )}
          </aside>
          <div className="card overflow-auto p-0">
            {tables.length === 0 ? <div className="p-6"><EmptyState icon="table" title="Aún no hay mesas" description="Crea mesas redondas o rectangulares y arrástralas en el plano." /></div> : (
              <div ref={planRef} className="relative bg-[radial-gradient(circle,#e7e5e4_1px,transparent_1px)] [background-size:20px_20px]" style={{ width: CANVAS_W, height: CANVAS_H }} aria-label="Plano de mesas">
                {tables.map((t) => <TableNode key={t.id} table={t} seated={guests.filter((g) => g.tableId === t.id)} selected={selected === t.id} onSelect={() => setSelected(t.id)} warnIds={warnIds} />)}
              </div>
            )}
          </div>
        </div>
      </DndContext>
      {newTable && <NewTableModal onClose={() => setNewTable(false)} onSaved={() => { setNewTable(false); refresh(); }} count={tables.length} />}
      {rulesOpen && <RulesModal data={q.data} onClose={() => setRulesOpen(false)} onChange={refresh} />}
      <Modal open={listOpen} onClose={() => setListOpen(false)} title="Lista por mesa" wide footer={<button className="btn-primary" onClick={() => window.print()}>Imprimir</button>}>
        <div className="grid gap-3 sm:grid-cols-2">
          {tables.map((t) => (
            <div key={t.id} className="rounded-lg border border-brand-700/10 p-3">
              <div className="font-semibold">{t.name} <span className="text-sm font-normal text-muted">({occupancy[t.id] ?? 0}/{t.capacity})</span></div>
              <ol className="mt-1 list-decimal pl-5 text-sm">{guests.filter((g) => g.tableId === t.id).map((g) => <li key={g.id}>{g.fullName}{g.diet ? ` · ${g.diet}` : ''}</li>)}</ol>
            </div>
          ))}
        </div>
      </Modal>
    </div>
  );
}

function NewTableModal({ onClose, onSaved, count }: { onClose: () => void; onSaved: () => void; count: number }) {
  const eventId = useEventId();
  const [f, setF] = useState({ name: `Mesa ${count + 1}`, shape: 'round' as 'round' | 'rect', capacity: 10 });
  const [err, setErr] = useState<unknown>(null);
  const save = useMutation({
    mutationFn: () => api.post(`/api/app/events/${eventId}/tables`, { ...f, x: 40 + (count % 5) * 200, y: 40 + Math.floor(count / 5) * 180 }),
    onSuccess: onSaved,
    onError: setErr,
  });
  return (
    <Modal open onClose={onClose} title="Nueva mesa" footer={<><button className="btn-secondary" onClick={onClose}>Cancelar</button><button className="btn-primary" form="table-form">Crear</button></>}>
      <form id="table-form" className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Field label="Nombre"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Forma"><select className="input" value={f.shape} onChange={(e) => setF({ ...f, shape: e.target.value as 'round' | 'rect' })}><option value="round">Redonda</option><option value="rect">Rectangular</option></select></Field>
          <Field label="Capacidad"><input className="input" type="number" min={1} max={40} value={f.capacity} onChange={(e) => setF({ ...f, capacity: Number(e.target.value) })} /></Field>
        </div>
        <ErrorText error={err} />
      </form>
    </Modal>
  );
}

function RulesModal({ data, onClose, onChange }: { data: Data; onClose: () => void; onChange: () => void }) {
  const eventId = useEventId();
  const [f, setF] = useState({ guestAId: '', guestBId: '', rule: 'together' as 'together' | 'apart' });
  const [err, setErr] = useState<unknown>(null);
  const add = useMutation({ mutationFn: () => api.post(`/api/app/events/${eventId}/tables/rules`, f), onSuccess: () => { setF({ ...f, guestAId: '', guestBId: '' }); onChange(); }, onError: setErr });
  const del = useMutation({ mutationFn: (id: string) => api.del(`/api/app/events/${eventId}/tables/rules/${id}`), onSuccess: onChange });
  const name = (id: string) => data.guests.find((g) => g.id === id)?.fullName ?? '—';
  return (
    <Modal open onClose={onClose} title="Reglas de mesas" footer={<button className="btn-secondary" onClick={onClose}>Cerrar</button>}>
      <p className="mb-3 text-sm text-muted">Las reglas generan advertencias, no bloquean la asignación.</p>
      <ul className="mb-4 divide-y divide-brand-700/5 text-sm">
        {data.rules.map((r) => (
          <li key={r.id} className="flex items-center justify-between py-2">
            <span>{name(r.guestAId)} {r.rule === 'together' ? 'junto a' : 'separado de'} {name(r.guestBId)}</span>
            <button className="btn-ghost btn-sm" onClick={() => del.mutate(r.id)}>Eliminar</button>
          </li>
        ))}
        {data.rules.length === 0 && <li className="py-2 text-muted">Sin reglas.</li>}
      </ul>
      <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
        <select className="input" value={f.guestAId} onChange={(e) => setF({ ...f, guestAId: e.target.value })} required aria-label="Invitado A">
          <option value="">Invitado…</option>{data.guests.map((g) => <option key={g.id} value={g.id}>{g.fullName}</option>)}
        </select>
        <select className="input" value={f.rule} onChange={(e) => setF({ ...f, rule: e.target.value as 'together' | 'apart' })} aria-label="Regla">
          <option value="together">debe ir junto a</option><option value="apart">debe ir separado de</option>
        </select>
        <select className="input" value={f.guestBId} onChange={(e) => setF({ ...f, guestBId: e.target.value })} required aria-label="Invitado B">
          <option value="">Invitado…</option>{data.guests.map((g) => <option key={g.id} value={g.id}>{g.fullName}</option>)}
        </select>
        <ErrorText error={err} />
        <button className="btn-primary w-full">Agregar regla</button>
      </form>
    </Modal>
  );
}
