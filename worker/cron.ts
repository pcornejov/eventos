import { getDb } from './db/client';
import { purgeExpiredSessions } from './services/auth';

export async function handleScheduled(_controller: ScheduledController, env: Env) {
  const db = getDb(env.DB);
  await purgeExpiredSessions(db);
}
