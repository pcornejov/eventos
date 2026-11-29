import { Hono } from 'hono';
import { eq } from 'drizzle-orm';
import type { AppEnv } from '../types';
import { templates } from '../db/schema';

export const templateRoutes = new Hono<AppEnv>().get('/', async (c) => {
  const rows = await c.get('db').select().from(templates).where(eq(templates.active, true)).all();
  return c.json({ templates: rows.map((t) => ({ id: t.id, name: t.name, eventType: t.eventType, isPremium: t.isPremium, config: JSON.parse(t.configJson) })) });
});
