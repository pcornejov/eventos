import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { runSeed } from './seed-runner';

await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
await runSeed();
