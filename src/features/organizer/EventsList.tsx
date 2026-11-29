import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { Badge, EmptyState, PageHeader, SkeletonRows, ErrorText } from '../../components/ui';
import { daysUntil, formatDate } from '../../lib/format';
import { EVENT_TYPE_LABELS, type EventType } from '@shared/schemas';

interface Row { id: string; title: string; type: EventType; date: string; status: string; planCode: string; guestCount: number; confirmed: number; isOwner: boolean; venueName: string | null }

export default function EventsList() {
  const q = useQuery({ queryKey: ['events'], queryFn: () => api.get<{ events: Row[]; subscription: { planCode: string } | null }>('/api/app/events') });
  return (
    <div>
      <PageHeader
        title="Mis eventos"
        subtitle={q.data?.subscription ? `Plan ${q.data.subscription.planCode} activo` : 'Plan Free: 1 evento activo y hasta 20 invitados por evento'}
        actions={<Link to="/app/nuevo" className="btn-primary">Crear evento</Link>}
      />
      {q.isLoading && <SkeletonRows rows={3} />}
      <ErrorText error={q.error} />
      {q.data && q.data.events.length === 0 && (
        <EmptyState icon="💍" title="Aún no tienes eventos" description="Crea tu primer evento y empieza a invitar en minutos." action={<Link to="/app/nuevo" className="btn-primary">Crear mi evento</Link>} />
      )}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {q.data?.events.map((e) => {
          const d = daysUntil(e.date);
          return (
            <Link key={e.id} to={`/app/e/${e.id}`} className="card block transition hover:-translate-y-0.5 hover:shadow-md">
              <div className="flex items-center justify-between">
                <Badge tone="brand">{EVENT_TYPE_LABELS[e.type]}</Badge>
                <div className="flex gap-1">
                  {e.status === 'archived' && <Badge>Archivado</Badge>}
                  {!e.isOwner && <Badge tone="blue">Colaborador</Badge>}
                  <Badge tone={e.planCode === 'free' ? 'stone' : 'green'}>{e.planCode.toUpperCase()}</Badge>
                </div>
              </div>
              <h2 className="mt-3 font-display text-xl">{e.title}</h2>
              <p className="text-sm text-stone-500">{formatDate(e.date)}{e.venueName ? ` · ${e.venueName}` : ''}</p>
              <div className="mt-4 flex justify-between text-sm">
                <span>{e.confirmed}/{e.guestCount} confirmados</span>
                <span className="font-medium text-brand-700">{d > 0 ? `Faltan ${d} días` : d === 0 ? '¡Es hoy!' : 'Realizado'}</span>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
