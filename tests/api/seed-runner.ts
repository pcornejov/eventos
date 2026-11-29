import { env } from 'cloudflare:workers';
import { buildSeed } from '../../seed/data';

export const TEST_PASSWORD = 'demo-pass-123';

export async function runSeed() {
  const stmts = await buildSeed({ passwords: { admin: TEST_PASSWORD, free: TEST_PASSWORD, pro: TEST_PASSWORD, provider: TEST_PASSWORD } });
  for (let i = 0; i < stmts.length; i += 80) {
    await env.DB.batch(stmts.slice(i, i + 80).map((s) => env.DB.prepare(s)));
  }
  return stmts.length;
}
