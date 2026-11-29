import { Hono } from 'hono';
import type { AppEnv } from '../types';

export const summaryRoutes = new Hono<AppEnv>();
