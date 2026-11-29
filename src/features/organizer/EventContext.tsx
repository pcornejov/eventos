import { createContext, useContext } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import type { EventDetail } from './types';
import { hasFeature, limitOf, type FeatureKey } from '@shared/plans';

export const EventCtx = createContext<{ eventId: string } | null>(null);

export function useEventId() {
  const c = useContext(EventCtx);
  if (!c) throw new Error('Fuera de EventCtx');
  return c.eventId;
}

export function useEventDetail() {
  const eventId = useEventId();
  return useQuery({ queryKey: ['event', eventId], queryFn: () => api.get<EventDetail>(`/api/app/events/${eventId}`) });
}

/** Helpers de plan para la UI (los límites reales se validan en el servidor). */
export function usePlan() {
  const { data } = useEventDetail();
  const ent = data?.entitlements;
  return {
    ent,
    code: ent?.plan.code ?? 'free',
    has: (k: FeatureKey) => (ent ? hasFeature(ent, k) : false),
    limit: (k: Parameters<typeof limitOf>[1]) => (ent ? limitOf(ent, k) : 0),
    canWrite: data ? data.role !== 'viewer' : false,
  };
}
