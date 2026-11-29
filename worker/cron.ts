import { getDb } from './db/client';
import { purgeExpiredSessions } from './services/auth';
import { generateReminderQueue } from './services/reminders';

/** Cron diario: limpia sesiones vencidas y genera la cola de recordatorios. */
export async function handleScheduled(_controller: ScheduledController | null, env: Env) {
  const db = getDb(env.DB);
  await purgeExpiredSessions(db);
  const r = await generateReminderQueue(db);
  console.log(`[cron] recordatorios encolados: ${r.queued}`);
  return r;
}
