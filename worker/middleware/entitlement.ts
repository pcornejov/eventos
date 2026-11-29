import { createMiddleware } from 'hono/factory';
import type { AppEnv } from '../types';
import { assertFeature, getEntitlements } from '../services/plans';
import type { Entitlements, FeatureKey } from '../../shared/plans';
import { badRequest } from '../lib/http';

declare module 'hono' {
  interface ContextVariableMap {
    ent: Entitlements;
  }
}

/**
 * Resuelve los entitlements del evento `:eventId` y, si se indica, exige la
 * feature. Los límites numéricos (p. ej. max_guests) los valida la ruta con
 * assertWithinLimit/assertGuestCapacity porque dependen del payload.
 */
export const requireEntitlement = (feature?: FeatureKey) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const eventId = c.req.param('eventId');
    if (!eventId) throw badRequest('Falta eventId');
    const ent = await getEntitlements(c.get('db'), eventId);
    if (feature) assertFeature(ent, feature);
    c.set('ent', ent);
    await next();
  });
