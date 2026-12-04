import { recordAudit } from '../services/auditService.js';
import { AppError } from '../utils/appError.js';
import type { AuthedRequest } from './auth.js';

export async function enforceTenantBoundary(
  req: AuthedRequest,
  requestedTenantId?: string
): Promise<string> {
  const user = req.authUser;
  if (!user || !user.tenantId) {
    throw AppError.forbidden('No active organization tenant bound to session.');
  }

  if (requestedTenantId && requestedTenantId !== user.tenantId) {
    await recordAudit(
      { id: user.id, name: user.name, role: user.role, tenantId: user.tenantId },
      'tenant_boundary',
      requestedTenantId,
      'cross_tenant_access',
      'denied',
      `Attempted access to tenant ${requestedTenantId} from ${user.tenantId}`
    );
    throw AppError.forbidden('Cross-tenant access denied.');
  }

  return user.tenantId;
}
