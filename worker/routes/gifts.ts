import { Hono } from 'hono';
import type { AppEnv } from '../types';

export const giftAdminRoutes = new Hono<AppEnv>();
