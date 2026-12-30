import { createMiddleware } from 'hono/factory';
import { createDb } from '@hms/db';
import type { AppEnv } from '../types';

export const withDb = createMiddleware<AppEnv>(async (c, next) => {
  const connectionString = c.env.DATABASE_URL ?? c.env.HYPERDRIVE?.connectionString;
  if (!connectionString) {
    return c.json({ error: 'Database is not configured' }, 500);
  }
  const { db, sql } = createDb(connectionString);
  c.set('db', db);
  c.set('sql', sql);
  try {
    await next();
  } finally {
    try {
      c.executionCtx.waitUntil(sql.end());
    } catch {
      void sql.end().catch(() => undefined);
    }
  }
});