// Catálogo de CLAVES de límites (los VALORES viven en BD, tabla plan_limits).
export const LIMIT_KEYS = [
  'max_events',
  'max_guests',
  'feature_tables',
  'feature_gifts',
  'feature_budget_full',
  'feature_reminders',
  'feature_checkin',
  'feature_exports',
  'feature_collaborators',
  'feature_premium_templates',
  'feature_branding',
] as const;
export type LimitKey = (typeof LIMIT_KEYS)[number];
export type FeatureKey = Extract<LimitKey, `feature_${string}`>;

/** Valor -1 = ilimitado. Para features: 1 = habilitado, 0 = bloqueado. */
export const UNLIMITED = -1;

export const LIMIT_LABELS: Record<LimitKey, string> = {
  max_events: 'Eventos activos',
  max_guests: 'Invitados (personas)',
  feature_tables: 'Mesas',
  feature_gifts: 'Lista de regalos',
  feature_budget_full: 'Presupuesto con abonos',
  feature_reminders: 'Recordatorios',
  feature_checkin: 'Check-in con QR',
  feature_exports: 'Exportes',
  feature_collaborators: 'Colaboradores',
  feature_premium_templates: 'Plantillas premium',
  feature_branding: 'Marca propia',
};

export interface Entitlements {
  plan: { id: string; code: string; name: string };
  source: 'event' | 'subscription' | 'default';
  limits: Partial<Record<LimitKey, number>>;
}

export const hasFeature = (e: Entitlements, k: FeatureKey) => (e.limits[k] ?? 0) !== 0;
export const limitOf = (e: Entitlements, k: LimitKey) => e.limits[k] ?? 0;
