import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { ErrorText, Field, PageHeader } from '../../components/ui';
import { EVENT_TYPE_LABELS, eventCreateSchema, type EventType } from '@shared/schemas';
import { localInputToIso } from '../../lib/format';

interface Tpl { id: string; name: string; eventType: string; isPremium: boolean; config: Record<string, string> }

export default function NewEvent() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const tpls = useQuery({ queryKey: ['templates'], queryFn: () => api.get<{ templates: Tpl[] }>('/api/app/templates') });
  const [form, setForm] = useState({ type: 'wedding' as EventType, title: '', date: '', venueName: '', venueAddress: '', templateId: '' });
  const [err, setErr] = useState<unknown>(null);
  const create = useMutation({
    mutationFn: (input: unknown) => api.post<{ event: { id: string } }>('/api/app/events', input),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['events'] });
      nav(`/app/e/${r.event.id}`);
    },
    onError: setErr,
  });
  return (
    <div className="max-w-2xl">
      <PageHeader title="Nuevo evento" subtitle="Puedes cambiar todo después." />
      <form
        className="card space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          const parsed = eventCreateSchema.safeParse({ ...form, date: localInputToIso(form.date), templateId: form.templateId || null, venueName: form.venueName || null, venueAddress: form.venueAddress || null });
          if (!parsed.success) return setErr(new Error(parsed.error.issues[0]?.message));
          setErr(null);
          create.mutate(parsed.data);
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Tipo de evento">
            <select className="input" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as EventType })}>
              {Object.entries(EVENT_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          <Field label="Fecha y hora">
            <input className="input" type="datetime-local" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
          </Field>
        </div>
        <Field label="Nombre del evento"><input className="input" required placeholder="Matrimonio Camila & Diego" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Lugar"><input className="input" placeholder="Viña Santa Clara" value={form.venueName} onChange={(e) => setForm({ ...form, venueName: e.target.value })} /></Field>
          <Field label="Dirección"><input className="input" placeholder="Camino a Lolol km 4, Santa Cruz" value={form.venueAddress} onChange={(e) => setForm({ ...form, venueAddress: e.target.value })} /></Field>
        </div>
        <fieldset>
          <legend className="label">Plantilla de invitación</legend>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {tpls.data?.templates.map((t) => (
              <button
                type="button"
                key={t.id}
                onClick={() => setForm({ ...form, templateId: t.id })}
                className={`rounded-xl border-2 p-3 text-left text-sm transition ${form.templateId === t.id ? 'border-brand-600' : 'border-brand-700/10 hover:border-brand-700/15'}`}
              >
                <div className="mb-2 h-12 rounded-lg" style={{ background: `linear-gradient(135deg, ${t.config.background}, ${t.config.accentColor})`, border: `2px solid ${t.config.primaryColor}` }} />
                <div className="font-medium">{t.name}</div>
                {t.isPremium && <span className="badge mt-1 bg-brand-700 text-lime">Premium · Pro</span>}
              </button>
            ))}
          </div>
        </fieldset>
        <ErrorText error={err} />
        <div className="flex justify-end">
          <button className="btn-primary" disabled={create.isPending}>{create.isPending ? 'Creando…' : 'Crear evento'}</button>
        </div>
      </form>
    </div>
  );
}
