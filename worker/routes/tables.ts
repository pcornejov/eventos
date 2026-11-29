import { Hono } from 'hono';
import type { AppEnv } from '../types';

export const tableRoutes = new Hono<AppEnv>();
