import { Hono } from 'hono';
import type { AppEnv } from '../types';

export const memberRoutes = new Hono<AppEnv>();
