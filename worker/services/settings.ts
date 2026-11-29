import { eq } from 'drizzle-orm';
import type { DB } from '../db/client';
import { settings } from '../db/schema';

export const SETTING_DEFAULTS = {
  gift_fee_bps: '350',
  gift_min_contribution_clp: '5000',
  legal_terms: '',
  legal_privacy: '',
  support_whatsapp: '',
} as const;
export type SettingKey = keyof typeof SETTING_DEFAULTS;

export async function getSettings(db: DB): Promise<Record<SettingKey, string>> {
  const rows = await db.select().from(settings).all();
  const out = { ...SETTING_DEFAULTS } as Record<SettingKey, string>;
  for (const r of rows) if (r.key in out) out[r.key as SettingKey] = r.value;
  return out;
}

export async function getSettingInt(db: DB, key: SettingKey): Promise<number> {
  const r = await db.select().from(settings).where(eq(settings.key, key)).get();
  const n = Number.parseInt(r?.value ?? SETTING_DEFAULTS[key], 10);
  return Number.isFinite(n) ? n : 0;
}
