import type { Context } from 'hono';
import { auditLogs } from '@hms/db';
import type { AppEnv } from '../types';

export type AuditInput = {
  hotelId?: string | null;
  userId?: string | null;
  action: string;
  entityType?: string | null;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  meta?: unknown;
};

export async function writeAudit(c: Context<AppEnv>, input: AuditInput): Promise<void> {
  const db = c.get('db');
  await db.insert(auditLogs).values({
    hotelId: input.hotelId ?? null,
    userId: input.userId ?? null,
    action: input.action,
    entityType: input.entityType ?? null,
    entityId: input.entityId ?? null,
    before: input.before ?? null,
    after: input.after ?? null,
    meta: input.meta ?? null,
    ip: c.req.header('cf-connecting-ip') ?? null,
    userAgent: c.req.header('user-agent') ?? null
  });
}