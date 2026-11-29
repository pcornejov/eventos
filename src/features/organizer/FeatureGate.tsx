import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { LIMIT_LABELS, type FeatureKey } from '@shared/plans';
import { usePlan, useEventId } from './EventContext';

export function FeatureGate({ feature, children, description }: { feature: FeatureKey; children: ReactNode; description?: string }) {
  const { has, ent } = usePlan();
  const eventId = useEventId();
  if (!ent) return null;
  if (has(feature)) return <>{children}</>;
  return <LockedCard title={LIMIT_LABELS[feature]} description={description} eventId={eventId} />;
}

export function LockedCard({ title, description, eventId }: { title: string; description?: string; eventId: string }) {
  return (
    <div className="mx-auto max-w-lg rounded-2xl border border-brand-200 bg-gradient-to-br from-brand-50 to-white p-8 text-center">
      <div className="text-3xl" aria-hidden>🔒</div>
      <h2 className="mt-2 font-display text-xl">{title} es parte de Pro</h2>
      <p className="mt-2 text-sm text-stone-600">{description ?? 'Mejora tu evento a Pro para desbloquear esta herramienta y muchas más.'}</p>
      <Link to={`/app/e/${eventId}/plan`} className="btn-primary mt-5">Ver planes</Link>
    </div>
  );
}
