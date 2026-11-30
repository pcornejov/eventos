import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../../lib/api';
import { ErrorText, Field, PageHeader, PageLoader } from '../../../components/ui';
import { useEventDetail, useEventId, usePlan } from '../EventContext';
import { InvitationView, type PublicInvitationData } from '../../public/InvitationView';
import type { InvitationContent } from '@shared/schemas';

interface Tpl { id: string; name: string; eventType: string; isPremium: boolean; config: Record<string, string> }

export default function Invitation() {
  const eventId = useEventId();
  const qc = useQueryClient();
  const { data } = useEventDetail();
  const { has, canWrite } = usePlan();
  const tpls = useQuery({ queryKey: ['templates'], queryFn: () => api.get<{ templates: Tpl[] }>('/api/app/templates') });
  const [inv, setInv] = useState<InvitationContent>({});
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState<unknown>(null);

  useEffect(() => {
    if (data) {
      setInv(data.event.invitation ?? {});
      setTemplateId(data.event.templateId);
      setCoverUrl(data.event.coverR2Key ? `/api/media/${data.event.coverR2Key}` : null);
    }
  }, [data]);

  const save = useMutation({
    mutationFn: async () => {
      if (templateId !== data?.event.templateId) await api.patch(`/api/app/events/${eventId}`, { templateId });
      const clean = { ...inv, musicUrl: inv.musicUrl || undefined, itinerary: (inv.itinerary ?? []).filter((i) => i.title.trim()) };
      return api.put(`/api/app/events/${eventId}/invitation`, clean);
    },
    onSuccess: () => { setSaved(true); setErr(null); qc.invalidateQueries({ queryKey: ['event', eventId] }); setTimeout(() => setSaved(false), 2500); },
    onError: setErr,
  });
  const upload = useMutation({
    mutationFn: (file: File) => { const fd = new FormData(); fd.append('file', file); return api.post<{ coverUrl: string }>(`/api/app/events/${eventId}/cover`, fd); },
    onSuccess: (r) => { setCoverUrl(r.coverUrl); qc.invalidateQueries({ queryKey: ['event', eventId] }); },
    onError: setErr,
  });

  if (!data) return <PageLoader />;
  const tpl = tpls.data?.templates.find((t) => t.id === templateId) ?? null;
  const preview: PublicInvitationData = {
    event: { ...data.event, coverUrl: coverUrl ?? (inv.coverUrl || null) },
    invitation: inv,
    template: tpl ? { name: tpl.name, config: tpl.config } : null,
    giftsEnabled: has('feature_gifts'),
    group: null,
    groupTokenInvalid: false,
    questions: [],
  };
  const set = (patch: Partial<InvitationContent>) => setInv({ ...inv, ...patch });
  const itinerary = inv.itinerary ?? [];

  return (
    <div>
      <PageHeader
        title="Invitación"
        subtitle="Edita los textos y mira el resultado en vivo."
        actions={<>
          <a className="btn-secondary" href={`/i/${data.event.slug}`} target="_blank" rel="noreferrer">Abrir ↗</a>
          {canWrite && <button className="btn-primary" onClick={() => save.mutate()} disabled={save.isPending}>{saved ? 'Guardado ✓' : save.isPending ? 'Guardando…' : 'Guardar'}</button>}
        </>}
      />
      <ErrorText error={err} />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,420px)_1fr]">
        <div className="card space-y-4">
          <fieldset>
            <legend className="label">Plantilla</legend>
            <div className="grid grid-cols-3 gap-2">
              {tpls.data?.templates.map((t) => {
                const locked = t.isPremium && !has('feature_premium_templates');
                return (
                  <button key={t.id} type="button" disabled={locked} onClick={() => setTemplateId(t.id)} title={locked ? 'Disponible en Pro' : t.name}
                    className={`rounded-lg border-2 p-2 text-left text-xs ${templateId === t.id ? 'border-brand-600' : 'border-brand-700/10'} ${locked ? 'opacity-50' : ''}`}>
                    <div className="mb-1 h-8 rounded" style={{ background: `linear-gradient(135deg, ${t.config.background}, ${t.config.accentColor})`, border: `2px solid ${t.config.primaryColor}` }} />
                    {t.name} {t.isPremium && '★'}
                  </button>
                );
              })}
            </div>
          </fieldset>
          <Field label="Título principal"><input className="input" value={inv.headline ?? ''} onChange={(e) => set({ headline: e.target.value })} placeholder={data.event.title} /></Field>
          <Field label="Anfitriones / frase superior"><input className="input" value={inv.hosts ?? ''} onChange={(e) => set({ hosts: e.target.value })} /></Field>
          <Field label="Mensaje"><textarea className="input" rows={4} value={inv.message ?? ''} onChange={(e) => set({ message: e.target.value })} /></Field>
          <Field label="Foto de portada" hint="JPG, PNG o WEBP de hasta 5 MB">
            <input type="file" accept="image/jpeg,image/png,image/webp" className="text-sm" disabled={!canWrite} onChange={(e) => { const f = e.target.files?.[0]; if (f) upload.mutate(f); }} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Color principal"><input type="color" className="h-10 w-full rounded" value={inv.primaryColor ?? tpl?.config.primaryColor ?? '#3b0d55'} onChange={(e) => set({ primaryColor: e.target.value })} /></Field>
            <Field label="Color de acento"><input type="color" className="h-10 w-full rounded" value={inv.accentColor ?? tpl?.config.accentColor ?? '#e4f72a'} onChange={(e) => set({ accentColor: e.target.value })} /></Field>
          </div>
          <Field label="Código de vestimenta"><input className="input" value={inv.dressCode ?? ''} onChange={(e) => set({ dressCode: e.target.value })} placeholder="Formal, cóctel…" /></Field>
          <Field label="Música (URL de Spotify o YouTube)"><input className="input" type="url" value={inv.musicUrl ?? ''} onChange={(e) => set({ musicUrl: e.target.value })} /></Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={inv.showMap !== false} onChange={(e) => set({ showMap: e.target.checked })} /> Mostrar link al mapa</label>
          <div>
            <span className="label">Itinerario</span>
            <div className="space-y-2">
              {itinerary.map((it, i) => (
                <div key={i} className="flex gap-2">
                  <input className="input w-24" value={it.time} placeholder="18:00" onChange={(e) => set({ itinerary: itinerary.map((x, j) => (j === i ? { ...x, time: e.target.value } : x)) })} aria-label="Hora" />
                  <input className="input" value={it.title} placeholder="Ceremonia" onChange={(e) => set({ itinerary: itinerary.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)) })} aria-label="Actividad" />
                  <button type="button" className="btn-ghost" onClick={() => set({ itinerary: itinerary.filter((_, j) => j !== i) })} aria-label="Quitar">✕</button>
                </div>
              ))}
              <button type="button" className="btn-ghost btn-sm" onClick={() => set({ itinerary: [...itinerary, { time: '', title: '' }] })}>+ Agregar momento</button>
            </div>
          </div>
          {has('feature_branding') && <Field label="Marca propia (Planner)"><input className="input" value={inv.brandName ?? ''} onChange={(e) => set({ brandName: e.target.value })} placeholder="Tu productora" /></Field>}
        </div>
        <div className="overflow-hidden rounded-2xl border border-brand-700/10 shadow-inner" aria-label="Vista previa">
          <div className="bg-brand-700 px-3 py-1.5 text-xs text-brand-200">Vista previa</div>
          <div className="max-h-[80vh] overflow-y-auto">
            <InvitationView data={preview} preview />
          </div>
        </div>
      </div>
    </div>
  );
}
