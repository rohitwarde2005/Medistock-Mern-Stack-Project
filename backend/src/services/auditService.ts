import crypto from 'node:crypto';
import { getRepo } from '../repositories/index.js';
import type { AuditEvent } from '../types/domain.js';

export async function recordAudit(
  actor: { id: string; name: string; role: string; tenantId?: string },
  resourceType: string,
  resourceId: string,
  action: string,
  outcome: 'success' | 'denied',
  reason?: string
): Promise<AuditEvent> {
  const evt: AuditEvent = {
    id: `AUD-${Date.now().toString().slice(-5)}-${crypto.randomBytes(2).toString('hex')}`,
    timestamp: new Date().toISOString(),
    actorId: actor.id,
    actorName: actor.name,
    actorRole: actor.role,
    tenantId: actor.tenantId,
    resourceType,
    resourceId,
    action,
    outcome,
    reason,
    correlationId: `corr-${crypto.randomBytes(4).toString('hex')}`,
  };
  return getRepo().createAuditLog(evt);
}
