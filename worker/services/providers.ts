import { and, eq, gte, lte } from 'drizzle-orm';
import type { DB } from '../db/client';
import { agreements } from '../db/schema';

/** Condición SQL de convenio vigente y visible (activo, aceptado por el proveedor y dentro de fechas). */
export function validAgreementWhere(now = new Date().toISOString()) {
  return and(eq(agreements.active, true), eq(agreements.providerAccepted, true), lte(agreements.validFrom, now), gte(agreements.validTo, now));
}

export async function validAgreementsFor(db: DB, providerId: string) {
  return db.select().from(agreements).where(and(eq(agreements.providerId, providerId), validAgreementWhere())).all();
}

export const publicAgreement = (a: typeof agreements.$inferSelect) => ({
  id: a.id, title: a.title, discountType: a.discountType, discountValue: a.discountValue, conditions: a.conditions, code: a.code, validTo: a.validTo,
});
