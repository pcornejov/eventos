import { Hono } from 'hono';
import type { AppEnv } from '../types';
import type { DB } from '../db/client';

export const checklistRoutes = new Hono<AppEnv>();

export async function seedChecklist(_db: DB, _eventId: string, _type: string, _date: string) {}
