import { Hono } from 'hono';
import type { AppEnv } from '../types';

export const eventProviderRoutes = new Hono<AppEnv>();
