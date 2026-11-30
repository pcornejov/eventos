import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { Badge, PageHeader, SkeletonRows, ErrorText } from '../../components/ui';
import { daysUntil, formatDate } from '../../lib/format';
import { EVENT_TYPE_LABELS, type EventType } from '@shared/schemas';
import { Icon } from '../../components/brand/Icon';

const CARD_LOOKS = [
  { cls: 'bg-brand-700 text-white', sub: 'text-brand-100', badge: 'bg-lime text-brand-700' },
  { cls: 'bg-lime text-brand-700', sub: 'text-brand-700/70', badge: 'bg-brand-700 text-lime' },
  { cls: 'bg-pink text-brand-700', sub: 'text-brand-700/70', badge: 'bg-brand-700 text-lime' },
  { cls: 'bg-white text-brand-700', sub: 'text-muted', badge: 'bg-lime text-brand-700' },
];

interface Row { id: string; title: string; type: EventType; date: string; status: string; planCode: string; guestCount: number; confirmed: number; isOwner: boolean; venueName: string | null }

export default function EventsList() {
  const q = useQuery({ queryKey: ['events'], queryFn: () => api.get<{ events: Row[]; subscription: { planCode: string } | null }>('/api/app/events') });
  return (
    <div>
      <PageHeader
        title="Mis eventos"
        subtitle={q.data?.subscription ? `Suscripción ${q.data.subscription.planCode} activa` : q.data ? `${q.data.events.length} ${q.data.events.length === 1 ? 'evento' : 'eventos'}` : undefined}
        actions={<Link to="/app/nuevo" className="btn-primary">Crear evento</Link>}
      />
      {q.isLoading && <SkeletonRows rows={3} />}
      <ErrorText error={q.error} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {q.data?.events.map((e, i) => {
          const d = daysUntil(e.date);
          const look = CARD_LOOKS[i % CARD_LOOKS.length];
          return (
            <Link key={e.id} to={`/app/e/${e.id}`} className={`group flex min-h-64 flex-col justify-between rounded-[28px] p-6 transition hover:-translate-y-1 hover:shadow-xl ${look.cls}`}>
              <div className="flex items-center justify-between gap-2">
                <span className={`text-xs font-bold tracking-widest ${look.sub}`}>{EVENT_TYPE_LABELS[e.type].toUpperCase()}</span>
                <div className="flex gap-1">
                  {e.status === 'archived' && <Badge>Archivado</Badge>}
                  {!e.isOwner && <Badge tone="blue">Colaborador</Badge>}
                  <span className={`badge ${look.badge}`}>{e.planCode.toUpperCase()}</span>
                </div>
              </div>
              <div>
                <h2 className="font-display-tight text-4xl">{e.title}</h2>
                <p className={`mt-2 text-sm ${look.sub}`}>{formatDate(e.date)}{e.venueName ? ` · ${e.venueName}` : ''}</p>
              </div>
              <div className="flex items-end justify-between text-sm font-semibold">
                <span>{e.confirmed}/{e.guestCount} confirmados</span>
                <span className="font-display text-2xl font-extrabold">{d > 0 ? `${d} días` : d === 0 ? '¡Hoy!' : 'Realizado'}</span>
              </div>
            </Link>
          );
        })}
        <Link to="/app/nuevo" className="flex min-h-64 flex-col items-center justify-center gap-3 rounded-[28px] border-2 border-dashed border-brand-700/20 text-brand-700 transition hover:border-brand-700/50 hover:bg-white">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-lime"><Icon name="plus" size={26} /></span>
          <span className="font-display text-xl font-extrabold">Nuevo evento</span>
        </Link>
      </div>
    </div>
  );
}
