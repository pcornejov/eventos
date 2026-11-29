import type { DB } from '../db/client';
import { auditLog } from '../db/schema';
import { uid } from '../lib/ids';

export async function audit(db: DB, actorId: string | null, action: string, entity: string, entityId: string | null, payload: unknown = {}) {
  await db.insert(auditLog).values({ id: uid(), actorId, action, entity, entityId, payloadJson: JSON.stringify(payload ?? {}) });
}
