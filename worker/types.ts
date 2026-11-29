import type { SessionUser } from '../shared/schemas';
import type { DB } from './db/client';

export type AppEnv = {
  Bindings: Env;
  Variables: {
    db: DB;
    user: SessionUser | null;
    sessionId: string | null;
  };
};
