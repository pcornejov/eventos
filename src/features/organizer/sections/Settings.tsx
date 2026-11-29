import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../../lib/api';
import { ErrorText, Field, PageHeader, PageLoader } from '../../../components/ui';
import { useEventDetail, useEventId } from '../EventContext';
import { EVENT_TYPE_LABELS, type EventType } from '@shared/schemas';
import { isoToLocalInput, localInputToIso } from '../../../lib/format';

export default function Settings() {
  const eventId = useEventId();
  const qc = useQueryClient();
  const nav = useNavigate();
  const { data } = useEventDetail();
  const [f, setF] = useState({ title: '', type: 'wedding' as EventType, date: '', venueName: '', venueAddress: '', lat: '', lng: '' });
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (data) setF({ title: data.event.title, type: data.event.type, date: isoToLocalInput(data.event.date), venueName: data.event.venueName ?? '', venueAddress: data.event.venueAddress ?? '', lat: data.event.lat?.toString() ?? '', lng: data.event.lng?.toString() ?? '' });
  }, [data]);
  const refresh = () => { qc.invalidateQueries({ queryKey: ['event', eventId] }); qc.invalidateQueries({ queryKey: ['events'] }); qc.invalidateQueries({ queryKey: ['summary', eventId] }); };
  const save = useMutation({
    mutationFn: () => api.patch(`/api/app/events/${eventId}`, { ...f, date: localInputToIso(f.date), venueName: f.venueName || null, venueAddress: f.venueAddress || null, lat: f.lat ? Number(f.lat) : null, lng: f.lng ? Number(f.lng) : null }),
    onSuccess: () => { setSaved(true); setTimeout(() => setSaved(false), 2000); refresh(); },
  });
  const archive = useMutation({ mutationFn: (status: 'active' | 'archived') => api.patch(`/api/app/events/${eventId}`, { status }), onSuccess: refresh });
  const del = useMutation({ mutationFn: () => api.del(`/api/app/events/${eventId}`), onSuccess: () => { qc.invalidateQueries({ queryKey: ['events'] }); nav('/app'); } });
  if (!data) return <PageLoader />;
  const owner = data.role === 'owner';
  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader title="Ajustes del evento" />
      <form className="card space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Field label="Nombre"><input className="input" required value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Tipo"><select className="input" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as EventType })}>{Object.entries(EVENT_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          <Field label="Fecha y hora"><input className="input" type="datetime-local" required value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
          <Field label="Lugar"><input className="input" value={f.venueName} onChange={(e) => setF({ ...f, venueName: e.target.value })} /></Field>
          <Field label="Dirección"><input className="input" value={f.venueAddress} onChange={(e) => setF({ ...f, venueAddress: e.target.value })} /></Field>
          <Field label="Latitud (opcional)" hint="Para el link exacto del mapa"><input className="input" inputMode="decimal" value={f.lat} onChange={(e) => setF({ ...f, lat: e.target.value })} /></Field>
          <Field label="Longitud (opcional)"><input className="input" inputMode="decimal" value={f.lng} onChange={(e) => setF({ ...f, lng: e.target.value })} /></Field>
        </div>
        <p className="text-xs text-stone-500">Link público: /i/{data.event.slug}</p>
        <ErrorText error={save.error} />
        <div className="flex justify-end"><button className="btn-primary" disabled={save.isPending || data.role === 'viewer'}>{saved ? 'Guardado ✓' : 'Guardar'}</button></div>
      </form>
      {owner && (
        <div className="card space-y-3 border-red-200">
          <h2 className="font-semibold text-red-800">Zona de cuidado</h2>
          <ErrorText error={archive.error ?? del.error} />
          <div className="flex flex-wrap gap-2">
            {data.event.status === 'active'
              ? <button className="btn-secondary" onClick={() => archive.mutate('archived')}>Archivar evento</button>
              : <button className="btn-secondary" onClick={() => archive.mutate('active')}>Reactivar evento</button>}
            <button className="btn-danger" onClick={() => confirm('Se eliminará el evento con todos sus invitados, gastos y regalos. ¿Continuar?') && del.mutate()}>Eliminar evento</button>
          </div>
          <p className="text-xs text-stone-500">Archivar libera el cupo de eventos activos de tu plan y desactiva la invitación pública.</p>
        </div>
      )}
    </div>
  );
}
