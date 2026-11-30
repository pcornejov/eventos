import { useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../../lib/api';
import { Badge, EmptyState, ErrorText, Field, Modal, PageHeader, SkeletonRows } from '../../../components/ui';
import { useEventId, usePlan } from '../EventContext';
import type { GroupRow, GuestRow } from '../types';
import { RSVP_LABELS, SIDE_LABELS, type RsvpStatus } from '@shared/schemas';
import { UNLIMITED } from '@shared/plans';

const RSVP_TONE: Record<RsvpStatus, 'green' | 'amber' | 'red' | 'stone'> = { yes: 'green', maybe: 'amber', no: 'red', pending: 'stone' };

export function useGuests(eventId: string) {
  return useQuery({ queryKey: ['guests', eventId], queryFn: () => api.get<{ guests: GuestRow[]; usage: { guestSeats: number } }>(`/api/app/events/${eventId}/guests`) });
}
export function useGroups(eventId: string) {
  return useQuery({ queryKey: ['groups', eventId], queryFn: () => api.get<{ groups: GroupRow[] }>(`/api/app/events/${eventId}/groups`) });
}

export default function Guests() {
  const eventId = useEventId();
  const qc = useQueryClient();
  const { limit, canWrite } = usePlan();
  const guests = useGuests(eventId);
  const groups = useGroups(eventId);
  const [tab, setTab] = useState<'guests' | 'groups'>('guests');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'' | RsvpStatus>('');
  const [side, setSide] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<Partial<GuestRow> | null>(null);
  const [editingGroup, setEditingGroup] = useState<Partial<GroupRow> | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const base = `/api/app/events/${eventId}`;
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['guests', eventId] });
    qc.invalidateQueries({ queryKey: ['groups', eventId] });
    qc.invalidateQueries({ queryKey: ['summary', eventId] });
    qc.invalidateQueries({ queryKey: ['event', eventId] });
  };

  const filtered = useMemo(() => {
    const s = search.trim().toLowerCase();
    return (guests.data?.guests ?? []).filter((g) =>
      (!s || g.fullName.toLowerCase().includes(s) || (g.groupName ?? '').toLowerCase().includes(s) || g.tags.some((t) => t.toLowerCase().includes(s))) &&
      (!status || g.rsvpStatus === status) &&
      (!side || g.side === side));
  }, [guests.data, search, status, side]);

  const bulk = useMutation({
    mutationFn: (payload: unknown) => api.post(`${base}/guests/bulk`, payload),
    onSuccess: () => { setSelected(new Set()); refresh(); },
    onError: setError,
  });

  const maxGuests = limit('max_guests');
  const seats = guests.data?.usage.guestSeats ?? 0;
  const allSelected = filtered.length > 0 && filtered.every((g) => selected.has(g.id));

  return (
    <div>
      <PageHeader
        title="Invitados"
        subtitle={<span data-testid="seat-usage">{seats} personas{maxGuests !== UNLIMITED ? ` de ${maxGuests} en tu plan` : ''} · {guests.data?.guests.filter((g) => g.rsvpStatus === 'yes').length ?? 0} confirmados</span>}
        actions={canWrite && (
          <>
            <a className="btn-secondary" href={`${base}/guests/export.csv`}>Exportar CSV</a>
            <button className="btn-secondary" onClick={() => setImportOpen(true)}>Importar CSV</button>
            <button className="btn-secondary" onClick={() => setEditingGroup({ maxSeats: 2, side: 'both' })}>Nuevo grupo</button>
            <button className="btn-primary" onClick={() => setEditing({ tags: [] })}>Agregar invitado</button>
          </>
        )}
      />
      {maxGuests !== UNLIMITED && maxGuests > 0 && (
        <div className="mb-4 h-2 overflow-hidden rounded-full bg-stone-200" aria-label="Uso del límite de invitados">
          <div className={`h-full ${seats >= maxGuests ? 'bg-red-500' : 'bg-brand-600'}`} style={{ width: `${Math.min(100, (seats / maxGuests) * 100)}%` }} />
        </div>
      )}
      <div className="mb-4 flex gap-1 border-b border-stone-200" role="tablist">
        {(['guests', 'groups'] as const).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`-mb-px border-b-2 px-4 py-2 text-sm ${tab === t ? 'border-brand-700 font-semibold text-brand-800' : 'border-transparent text-stone-500'}`}>
            {t === 'guests' ? `Personas (${guests.data?.guests.length ?? 0})` : `Grupos / familias (${groups.data?.groups.length ?? 0})`}
          </button>
        ))}
      </div>
      <ErrorText error={error} />
      {tab === 'guests' ? (
        <>
          <div className="mb-3 flex flex-col gap-2 sm:flex-row">
            <input className="input sm:max-w-xs" placeholder="Buscar por nombre, grupo o etiqueta…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Buscar" />
            <select className="input sm:w-56" value={status} onChange={(e) => setStatus(e.target.value as RsvpStatus | '')} aria-label="Filtrar por confirmación">
              <option value="">Todas las respuestas</option>
              {Object.entries(RSVP_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <select className="input sm:w-36" value={side} onChange={(e) => setSide(e.target.value)} aria-label="Filtrar por lado">
              <option value="">Ambos lados</option>
              {Object.entries(SIDE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          {selected.size > 0 && canWrite && (
            <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg bg-brand-50 px-3 py-2 text-sm">
              <strong>{selected.size} seleccionados</strong>
              <select className="input w-auto py-1" defaultValue="" onChange={(e) => { if (e.target.value) bulk.mutate({ ids: [...selected], patch: { rsvpStatus: e.target.value } }); e.target.value = ''; }} aria-label="Cambiar confirmación">
                <option value="">Cambiar confirmación…</option>
                {Object.entries(RSVP_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <select className="input w-auto py-1" defaultValue="" onChange={(e) => { if (e.target.value) bulk.mutate({ ids: [...selected], patch: { groupId: e.target.value === '__none' ? null : e.target.value } }); e.target.value = ''; }} aria-label="Mover a grupo">
                <option value="">Mover a grupo…</option>
                <option value="__none">Sin grupo</option>
                {groups.data?.groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
              <button className="btn-secondary btn-sm" onClick={() => { const t = prompt('Etiqueta a agregar'); if (t) bulk.mutate({ ids: [...selected], patch: { addTag: t } }); }}>+ Etiqueta</button>
              <button className="btn-danger btn-sm" onClick={() => confirm(`¿Eliminar ${selected.size} invitados?`) && bulk.mutate({ ids: [...selected], delete: true })}>Eliminar</button>
            </div>
          )}
          {guests.isLoading ? <SkeletonRows /> : filtered.length === 0 ? (
            <EmptyState icon="👥" title={guests.data?.guests.length ? 'Sin resultados' : 'Aún no tienes invitados'} description={guests.data?.guests.length ? 'Prueba con otros filtros.' : 'Agrégalos uno a uno o importa un CSV con columnas nombre, grupo, lado, email, telefono, nino, dieta, etiquetas.'} />
          ) : (
            <div className="card overflow-x-auto p-0">
              <table className="table-base min-w-[720px]">
                <thead>
                  <tr>
                    <th className="w-8"><input type="checkbox" aria-label="Seleccionar todos" checked={allSelected} onChange={() => setSelected(allSelected ? new Set() : new Set(filtered.map((g) => g.id)))} /></th>
                    <th>Nombre</th><th>Grupo</th><th>Lado</th><th>Confirmación</th><th>Dieta</th><th>Mesa</th><th></th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((g) => (
                    <tr key={g.id} className="hover:bg-stone-50">
                      <td><input type="checkbox" aria-label={`Seleccionar ${g.fullName}`} checked={selected.has(g.id)} onChange={() => { const n = new Set(selected); if (n.has(g.id)) n.delete(g.id); else n.add(g.id); setSelected(n); }} /></td>
                      <td>
                        <div className="font-medium">{g.fullName} {g.isChild && <Badge tone="blue">Niño/a</Badge>}</div>
                        <div className="flex flex-wrap gap-1">{g.tags.map((t) => <span key={t} className="text-xs text-stone-500">#{t}</span>)}</div>
                      </td>
                      <td className="text-stone-600">{g.groupName ?? '—'}</td>
                      <td className="text-stone-600">{g.side ? SIDE_LABELS[g.side as keyof typeof SIDE_LABELS] : '—'}</td>
                      <td><Badge tone={RSVP_TONE[g.rsvpStatus]}>{RSVP_LABELS[g.rsvpStatus]}</Badge></td>
                      <td className="text-stone-600">{g.diet ?? '—'}</td>
                      <td className="text-stone-600">{g.tableName ?? '—'}</td>
                      <td className="text-right">{canWrite && <button className="btn-ghost btn-sm" onClick={() => setEditing(g)}>Editar</button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : (
        <GroupsTable groups={groups.data?.groups ?? []} loading={groups.isLoading} onEdit={setEditingGroup} canWrite={canWrite} />
      )}
      {editing && <GuestModal guest={editing} groups={groups.data?.groups ?? []} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); refresh(); }} />}
      {editingGroup && <GroupModal group={editingGroup} onClose={() => setEditingGroup(null)} onSaved={() => { setEditingGroup(null); refresh(); }} />}
      {importOpen && <ImportModal onClose={() => setImportOpen(false)} onDone={() => { setImportOpen(false); refresh(); }} />}
    </div>
  );
}

function GroupsTable({ groups, loading, onEdit, canWrite }: { groups: GroupRow[]; loading: boolean; onEdit: (g: GroupRow) => void; canWrite: boolean }) {
  if (loading) return <SkeletonRows />;
  if (groups.length === 0) return <EmptyState icon="🏡" title="Sin grupos" description="Agrupa a las familias o parejas: cada grupo recibe un link personal para confirmar." />;
  return (
    <div className="card overflow-x-auto p-0">
      <table className="table-base min-w-[600px]">
        <thead><tr><th>Grupo</th><th>Lado</th><th>Cupos</th><th>Confirmados</th><th>Pendientes</th><th></th></tr></thead>
        <tbody>
          {groups.map((g) => (
            <tr key={g.id}>
              <td className="font-medium">{g.name}</td>
              <td>{SIDE_LABELS[g.side]}</td>
              <td>{g.members}/{g.maxSeats}</td>
              <td>{g.confirmed}</td>
              <td>{g.pending}</td>
              <td className="text-right">{canWrite && <button className="btn-ghost btn-sm" onClick={() => onEdit(g)}>Editar</button>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function GuestModal({ guest, groups, onClose, onSaved }: { guest: Partial<GuestRow>; groups: GroupRow[]; onClose: () => void; onSaved: () => void }) {
  const eventId = useEventId();
  const [f, setF] = useState({
    fullName: guest.fullName ?? '', groupId: guest.groupId ?? '', email: guest.email ?? '', phone: guest.phone ?? '', isChild: guest.isChild ?? false,
    diet: guest.diet ?? '', tags: (guest.tags ?? []).join(', '), rsvpStatus: guest.rsvpStatus ?? 'pending',
  });
  const [err, setErr] = useState<unknown>(null);
  const save = useMutation({
    mutationFn: () => {
      const payload = { ...f, groupId: f.groupId || null, email: f.email || null, phone: f.phone || null, diet: f.diet || null, tags: f.tags.split(',').map((t) => t.trim()).filter(Boolean) };
      return guest.id ? api.patch(`/api/app/events/${eventId}/guests/${guest.id}`, payload) : api.post(`/api/app/events/${eventId}/guests`, payload);
    },
    onSuccess: onSaved,
    onError: setErr,
  });
  const del = useMutation({ mutationFn: () => api.del(`/api/app/events/${eventId}/guests/${guest.id}`), onSuccess: onSaved, onError: setErr });
  return (
    <Modal open onClose={onClose} title={guest.id ? 'Editar invitado' : 'Agregar invitado'} footer={
      <>
        {guest.id && <button className="btn-danger mr-auto" onClick={() => confirm('¿Eliminar invitado?') && del.mutate()}>Eliminar</button>}
        <button className="btn-secondary" onClick={onClose}>Cancelar</button>
        <button className="btn-primary" form="guest-form" disabled={save.isPending}>Guardar</button>
      </>
    }>
      <form id="guest-form" className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Field label="Nombre completo"><input className="input" name="fullName" required value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} autoFocus /></Field>
        <Field label="Grupo / familia">
          <select className="input" value={f.groupId} onChange={(e) => setF({ ...f, groupId: e.target.value })}>
            <option value="">Sin grupo</option>
            {groups.map((g) => <option key={g.id} value={g.id}>{g.name} ({g.members}/{g.maxSeats})</option>)}
          </select>
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Email"><input className="input" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
          <Field label="Teléfono (WhatsApp)"><input className="input" type="tel" placeholder="+56 9 1234 5678" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
          <Field label="Dieta"><input className="input" placeholder="Vegetariana, sin gluten…" value={f.diet} onChange={(e) => setF({ ...f, diet: e.target.value })} /></Field>
          <Field label="Confirmación">
            <select className="input" value={f.rsvpStatus} onChange={(e) => setF({ ...f, rsvpStatus: e.target.value as RsvpStatus })}>
              {Object.entries(RSVP_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Etiquetas" hint="Separadas por coma"><input className="input" value={f.tags} onChange={(e) => setF({ ...f, tags: e.target.value })} /></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.isChild} onChange={(e) => setF({ ...f, isChild: e.target.checked })} /> Es niño/a</label>
        <ErrorText error={err} />
      </form>
    </Modal>
  );
}

function GroupModal({ group, onClose, onSaved }: { group: Partial<GroupRow>; onClose: () => void; onSaved: () => void }) {
  const eventId = useEventId();
  const [f, setF] = useState({ name: group.name ?? '', side: group.side ?? 'both', maxSeats: group.maxSeats ?? 2, notes: group.notes ?? '' });
  const [err, setErr] = useState<unknown>(null);
  const save = useMutation({
    mutationFn: () => (group.id ? api.patch(`/api/app/events/${eventId}/groups/${group.id}`, f) : api.post(`/api/app/events/${eventId}/groups`, f)),
    onSuccess: onSaved,
    onError: setErr,
  });
  const del = useMutation({ mutationFn: () => api.del(`/api/app/events/${eventId}/groups/${group.id}`), onSuccess: onSaved, onError: setErr });
  return (
    <Modal open onClose={onClose} title={group.id ? 'Editar grupo' : 'Nuevo grupo'} footer={
      <>
        {group.id && <button className="btn-danger mr-auto" onClick={() => confirm('¿Eliminar grupo? Los invitados quedan sin grupo.') && del.mutate()}>Eliminar</button>}
        <button className="btn-secondary" onClick={onClose}>Cancelar</button>
        <button className="btn-primary" form="group-form" disabled={save.isPending}>Guardar</button>
      </>
    }>
      <form id="group-form" className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Field label="Nombre"><input className="input" required placeholder="Familia González" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Lado">
            <select className="input" value={f.side} onChange={(e) => setF({ ...f, side: e.target.value as GroupRow['side'] })}>
              {Object.entries(SIDE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          <Field label="Cupos (personas)" hint="Incluye acompañantes"><input className="input" type="number" min={1} max={50} value={f.maxSeats} onChange={(e) => setF({ ...f, maxSeats: Number(e.target.value) })} /></Field>
        </div>
        <Field label="Notas"><textarea className="input" rows={2} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
        <ErrorText error={err} />
      </form>
    </Modal>
  );
}

function ImportModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const eventId = useEventId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [err, setErr] = useState<unknown>(null);
  const [result, setResult] = useState<{ imported: number; groupsCreated: number; errors: string[] } | null>(null);
  const imp = useMutation({
    mutationFn: () => api.post<{ imported: number; groupsCreated: number; errors: string[] }>(`/api/app/events/${eventId}/guests/import`, { csv: text }),
    onSuccess: setResult,
    onError: setErr,
  });
  const sample = 'nombre,grupo,lado,cupos,email,telefono,nino,dieta,etiquetas\nAna Pérez,Familia Pérez,novia,3,ana@mail.cl,+56911112222,,Vegana,Familia\nTomás Pérez,Familia Pérez,novia,3,,,si,,Familia';
  return (
    <Modal open onClose={onClose} title="Importar invitados desde CSV" wide footer={
      result ? <button className="btn-primary" onClick={onDone}>Listo</button> : (
        <>
          <button className="btn-secondary" onClick={onClose}>Cancelar</button>
          <button className="btn-primary" disabled={!text || imp.isPending} onClick={() => imp.mutate()}>{imp.isPending ? 'Importando…' : 'Importar'}</button>
        </>
      )
    }>
      {result ? (
        <div className="space-y-2 text-sm">
          <p className="text-emerald-700">Se importaron {result.imported} invitados y se crearon {result.groupsCreated} grupos.</p>
          {result.errors.length > 0 && <ul className="list-disc pl-5 text-amber-700">{result.errors.map((e) => <li key={e}>{e}</li>)}</ul>}
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-stone-600">Columnas aceptadas: <code>nombre</code> (obligatoria), grupo, lado (novia/novio/ambos), cupos, email, telefono, nino (si), dieta, etiquetas (separadas por |). Puedes exportar desde Excel o Google Sheets como CSV.</p>
          <input ref={fileRef} type="file" accept=".csv,text/csv" className="text-sm" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setText(await f.text()); }} />
          <textarea className="input font-mono text-xs" rows={8} placeholder={sample} value={text} onChange={(e) => setText(e.target.value)} aria-label="Contenido CSV" />
          <button type="button" className="btn-ghost btn-sm" onClick={() => setText(sample)}>Usar ejemplo</button>
          <ErrorText error={err} />
        </div>
      )}
    </Modal>
  );
}
