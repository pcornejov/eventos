import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../../lib/api';
import { Badge, EmptyState, ErrorText, PageHeader, SkeletonRows } from '../../../components/ui';
import { useEventDetail, useEventId, usePlan } from '../EventContext';
import { formatDateTime } from '../../../lib/format';

interface LinkRow { groupId: string; name: string; url: string; phone: string | null; pending: number; members: number; remindedAt: string | null; whatsapp: string }

export default function Send() {
  const eventId = useEventId();
  const qc = useQueryClient();
  const { data: ev } = useEventDetail();
  const { has } = usePlan();
  const [mode, setMode] = useState<'all' | 'pending'>('all');
  const [copied, setCopied] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ['links', eventId, mode],
    queryFn: () => api.get<{ links: LinkRow[] }>(`/api/app/events/${eventId}/links${mode === 'pending' ? '?pending=1' : ''}`),
    enabled: mode === 'all' || has('feature_reminders'),
  });
  const mark = useMutation({
    mutationFn: (groupIds: string[]) => api.post(`/api/app/events/${eventId}/links/reminded`, { groupIds }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['links', eventId] }),
  });
  const copy = async (text: string, id: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(id); setTimeout(() => setCopied(null), 1500); } catch {}
  };
  const publicUrl = ev ? `${location.origin}/i/${ev.event.slug}` : '';
  return (
    <div>
      <PageHeader title="Envío" subtitle="Cada grupo tiene su link personal para confirmar sin crear cuenta." />
      <div className="card mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0"><div className="text-sm font-medium">Link general (sin confirmación personalizada)</div><div className="truncate text-sm text-stone-500">{publicUrl}</div></div>
        <button className="btn-secondary" onClick={() => copy(publicUrl, 'general')}>{copied === 'general' ? 'Copiado ✓' : 'Copiar link'}</button>
      </div>
      <div className="mb-4 flex gap-2">
        <button className={mode === 'all' ? 'btn-primary' : 'btn-secondary'} onClick={() => setMode('all')}>Todos los grupos</button>
        <button className={mode === 'pending' ? 'btn-primary' : 'btn-secondary'} onClick={() => setMode('pending')}>Recordatorio a pendientes {has('feature_reminders') ? '' : '🔒'}</button>
      </div>
      {mode === 'pending' && !has('feature_reminders') ? (
        <EmptyState icon="🔒" title="Recordatorios en un clic es parte de Pro" description="Genera la lista de links solo para quienes no han respondido y márcalos como recordados." />
      ) : q.isLoading ? <SkeletonRows /> : (
        <>
          <ErrorText error={q.error} />
          {q.data?.links.length === 0 ? (
            <EmptyState icon="📲" title={mode === 'pending' ? '¡Nadie pendiente!' : 'Aún no tienes grupos'} description={mode === 'pending' ? 'Todos los grupos respondieron.' : 'Crea grupos en Invitados para generar links personalizados.'} />
          ) : (
            <>
              {mode === 'pending' && q.data && (
                <div className="mb-3 flex justify-end"><button className="btn-secondary btn-sm" onClick={() => mark.mutate(q.data!.links.map((l) => l.groupId))}>Marcar todos como recordados</button></div>
              )}
              <ul className="space-y-2">
                {q.data?.links.map((l) => (
                  <li key={l.groupId} className="card flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <div className="font-medium">{l.name} {l.pending > 0 && <Badge tone="amber">{l.pending} pendientes</Badge>}</div>
                      <div className="truncate text-xs text-stone-500">{l.url}</div>
                      {l.remindedAt && <div className="text-xs text-stone-400">Recordado {formatDateTime(l.remindedAt)}</div>}
                    </div>
                    <div className="flex shrink-0 gap-2">
                      <button className="btn-secondary btn-sm" onClick={() => copy(l.url, l.groupId)}>{copied === l.groupId ? 'Copiado ✓' : 'Copiar'}</button>
                      <a className="btn btn-sm bg-emerald-600 text-white hover:bg-emerald-700" href={l.whatsapp} target="_blank" rel="noreferrer" onClick={() => mode === 'pending' && mark.mutate([l.groupId])}>
                        Enviar por WhatsApp{l.phone ? '' : ' (elegir contacto)'}
                      </a>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </div>
  );
}
