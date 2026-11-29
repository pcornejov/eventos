import { Hono } from 'hono';
import type { AppEnv } from '../types';

export const budgetRoutes = new Hono<AppEnv>();
