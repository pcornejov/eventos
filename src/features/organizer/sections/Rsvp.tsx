import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../../../lib/api';
import { ErrorText, Field, PageHeader, PageLoader } from '../../../components/ui';
import { useEventId, usePlan } from '../EventContext';
import { useSummary } from './Summary';

interface Q { id: string; label: string; type: 'text' | 'select' | 'bool'; options: string[] }

export default function Rsvp() {
  const eventId = useEventId();
  const qc = useQueryClient();
  const { has, canWrite } = usePlan();
  const s = useSummary(eventId);
  // "Tiempo real" liviano: se refresca cada 15 s mientras la vista está abierta.
  useQuery({ queryKey: ['summary-poll', eventId], queryFn: async () => { await qc.invalidateQueries({ queryKey: ['summary', eventId] }); return 1; }, refetchInterval: 15_000 });
  const qs = useQuery({ queryKey: ['questions', eventId], queryFn: () => api.get<{ questions: Q[] }>(`/api/app/events/${eventId}/questions`) });
  const [nq, setNq] = useState({ label: '', type: 'text' as Q['type'], options: '' });
  const [err, setErr] = useState<unknown>(null);
  const add = useMutation({
    mutationFn: () => api.post(`/api/app/events/${eventId}/questions`, { label: nq.label, type: nq.type, options: nq.options.split(',').map((o) => o.trim()).filter(Boolean) }),
    onSuccess: () => { setNq({ label: '', type: 'text', options: '' }); qc.invalidateQueries({ queryKey: ['questions', eventId] }); },
    onError: setErr,
  });
  const del = useMutation({ mutationFn: (id: string) => api.del(`/api/app/events/${eventId}/questions/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ['questions', eventId] }) });

  if (s.isLoading || !s.data) return <PageLoader />;
  const r = s.data.rsvp;
  const responded = r.yes + r.no + r.maybe;
  const steps = [
    { label: 'Invitados', value: r.total, color: 'bg-stone-400' },
    { label: 'Respondieron', value: responded, color: 'bg-sky-500' },
    { label: 'Confirmados', value: r.yes, color: 'bg-emerald-500' },
    { label: 'Hicieron check-in', value: r.checkedIn, color: 'bg-brand-600' },
  ];
  let acc = 0;
  const cumulative = s.data.rsvpByDay.map((d) => ({ date: d.date.slice(5), total: (acc += d.count) }));
  return (
    <div className="space-y-6">
      <PageHeader title="Confirmaciones" subtitle="Se actualiza automáticamente." actions={
        has('feature_exports')
          ? <a className="btn-secondary" href={`/api/app/events/${eventId}/rsvp/export.csv`}>Exportar respuestas (CSV)</a>
          : <span className="text-sm text-stone-500">Exportar respuestas: Pro 🔒</span>
      } />
      <div className="card">
        <h2 className="mb-4 font-semibold">Funnel</h2>
        <div className="space-y-3">
          {steps.map((st) => (
            <div key={st.label}>
              <div className="mb-1 flex justify-between text-sm"><span>{st.label}</span><span className="font-semibold">{st.value}{r.total ? ` · ${Math.round((st.value / r.total) * 100)}%` : ''}</span></div>
              <div className="h-3 overflow-hidden rounded-full bg-stone-100"><div className={`h-full ${st.color}`} style={{ width: `${r.total ? (st.value / r.total) * 100 : 0}%` }} /></div>
            </div>
          ))}
        </div>
      </div>
      {cumulative.length > 1 && (
        <div className="card">
          <h2 className="mb-2 font-semibold">Respuestas acumuladas</h2>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={cumulative}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="date" tick={{ fontSize: 11 }} /><YAxis allowDecimals={false} tick={{ fontSize: 11 }} /><Tooltip /><Area dataKey="total" name="Respuestas" stroke="#be123c" fill="#fecdd3" /></AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
      <div className="card">
        <h2 className="mb-3 font-semibold">Preguntas personalizadas</h2>
        <ul className="mb-4 divide-y divide-stone-100">
          {qs.data?.questions.length === 0 && <li className="py-2 text-sm text-stone-500">Sin preguntas. Agrega, por ejemplo, alergias o necesidad de transporte.</li>}
          {qs.data?.questions.map((q) => (
            <li key={q.id} className="flex items-center justify-between py-2 text-sm">
              <span>{q.label} <span className="text-stone-400">({q.type === 'bool' ? 'Sí/No' : q.type === 'select' ? `opciones: ${q.options.join(', ')}` : 'texto'})</span></span>
              {canWrite && <button className="btn-ghost btn-sm" onClick={() => del.mutate(q.id)}>Eliminar</button>}
            </li>
          ))}
        </ul>
        {canWrite && (
          <form className="grid gap-3 sm:grid-cols-[1fr_140px_1fr_auto] sm:items-end" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
            <Field label="Pregunta"><input className="input" required value={nq.label} onChange={(e) => setNq({ ...nq, label: e.target.value })} /></Field>
            <Field label="Tipo">
              <select className="input" value={nq.type} onChange={(e) => setNq({ ...nq, type: e.target.value as Q['type'] })}><option value="text">Texto</option><option value="bool">Sí / No</option><option value="select">Opciones</option></select>
            </Field>
            <Field label="Opciones (coma)"><input className="input" disabled={nq.type !== 'select'} value={nq.options} onChange={(e) => setNq({ ...nq, options: e.target.value })} /></Field>
            <button className="btn-primary">Agregar</button>
          </form>
        )}
        <ErrorText error={err} />
      </div>
    </div>
  );
}
