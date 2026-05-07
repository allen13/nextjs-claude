import "server-only";

import { type dbAdmin, schema } from "@/lib/db/admin";

/**
 * Append a structured row to `audit_log`. Always called inside the same
 * webhook transaction as the state change, so partial writes are
 * impossible — either the order + items + audit row all land or none do.
 *
 * `userId` is nullable: system-driven events (e.g., `stripe.event.dropped`)
 * may have no user context. Mark them with `userId: null` so RLS readers
 * don't see them at all.
 */
export type AuditEntry = {
  userId: string | null;
  action: string;
  resourceType?: string;
  resourceId?: string;
  beforeState?: unknown;
  afterState?: unknown;
  metadata?: Record<string, unknown>;
};

type AuditTx = {
  insert: typeof dbAdmin.insert;
};

export async function recordAudit(
  tx: AuditTx,
  entry: AuditEntry,
): Promise<void> {
  await tx.insert(schema.auditLog).values({
    userId: entry.userId,
    action: entry.action,
    resourceType: entry.resourceType,
    resourceId: entry.resourceId,
    beforeState: entry.beforeState as never,
    afterState: entry.afterState as never,
    metadata: entry.metadata as never,
  });
}
