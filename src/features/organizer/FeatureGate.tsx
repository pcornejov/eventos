import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { LIMIT_LABELS, type FeatureKey } from '@shared/plans';
import { usePlan, useEventId } from './EventContext';
import { Icon } from '../../components/brand/Icon';

export function FeatureGate({ feature, children, description }: { feature: FeatureKey; children: ReactNode; description?: string }) {
  const { has, ent } = usePlan();
  const eventId = useEventId();
  if (!ent) return null;
  if (has(feature)) return <>{children}</>;
  return <LockedCard title={LIMIT_LABELS[feature]} description={description} eventId={eventId} />;
}

export function LockedCard({ title, description, eventId }: { title: string; description?: string; eventId: string }) {
  return (
    <div className="relative mx-auto max-w-xl overflow-hidden rounded-[32px] bg-brand-700 p-10 text-center text-white" style={{ backgroundImage: 'radial-gradient(circle at 95% 10%, #ff6b9a 0 10%, transparent 10.5%), radial-gradient(circle at 4% 96%, #f1b8ec 0 12%, transparent 12.5%)' }}>
      <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-lime text-brand-700" aria-hidden><Icon name="lock" size={28} /></div>
      <h2 className="font-display-tight mt-5 text-4xl text-lime">{title} es parte de Pro</h2>
      <p className="mx-auto mt-3 max-w-md text-brand-100">{description ?? 'Mejora tu evento a Pro para desbloquear esta herramienta y muchas más.'}</p>
      <Link to={`/app/e/${eventId}/plan`} className="btn-lime mt-7 px-7 py-3.5 text-base">Ver planes</Link>
    </div>
  );
}
