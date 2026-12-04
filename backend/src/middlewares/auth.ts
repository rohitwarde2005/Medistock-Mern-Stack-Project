import type { NextFunction, Request, Response } from 'express';
import { SESSION_COOKIE_NAME } from '../constants/index.js';
import { getRepo } from '../repositories/index.js';
import { recordAudit } from '../services/auditService.js';
import type { StoredUser, UserRole } from '../types/domain.js';
import { AppError } from '../utils/appError.js';
import { verifyAccessToken } from '../utils/jwt.js';

export interface AuthedRequest extends Request {
  authUser?: StoredUser;
  authJti?: string;
  requestId?: string;
}

function parseCookies(header: string | undefined): Record<string, string> {
  if (!header) return {};
  const result: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const key = part.slice(0, idx).trim();
      try {
        result[key] = decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        result[key] = part.slice(idx + 1).trim();
      }
    }
  }
  return result;
}

export function extractAuthToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[SESSION_COOKIE_NAME] || null;
}

export async function resolveOptionalAuth(
  req: AuthedRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const token = extractAuthToken(req);
    if (!token) {
      next();
      return;
    }
    const payload = verifyAccessToken(token);
    if (!payload) {
      next();
      return;
    }
    const repo = getRepo();
    const session = await repo.findActiveSession(payload.jti);
    if (!session || session.userId !== payload.sub) {
      next();
      return;
    }
    const user = await repo.findUserById(payload.sub);
    if (!user || user.status !== 'active') {
      next();
      return;
    }
    if (user.tenantId) {
      const org = await repo.findOrganizationById(user.tenantId);
      if (!org || org.status !== 'approved') {
        next();
        return;
      }
    }
    req.authUser = user;
    req.authJti = session.jti;
    next();
  } catch (err) {
    next(err);
  }
}

export function requireAuth(roles?: readonly UserRole[]) {
  return async (req: AuthedRequest, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const token = extractAuthToken(req);
      if (!token) {
        next(AppError.unauthorized('Authentication required. Please sign in.'));
        return;
      }

      const payload = verifyAccessToken(token);
      if (!payload) {
        next(AppError.unauthorized('Session expired. Please sign in again.'));
        return;
      }

      const repo = getRepo();
      const session = await repo.findActiveSession(payload.jti);
      if (!session || session.userId !== payload.sub) {
        next(AppError.unauthorized('Session expired or revoked. Please sign in again.'));
        return;
      }

      const user = await repo.findUserById(payload.sub);
      if (!user || user.status !== 'active') {
        next(AppError.forbidden('Account is disabled or pending deletion.'));
        return;
      }

      if (user.tenantId) {
        const org = await repo.findOrganizationById(user.tenantId);
        if (!org || org.status !== 'approved') {
          const msg =
            org?.status === 'pending'
              ? 'Organization application is pending admin verification.'
              : 'Organization is suspended or inactive.';
          next(AppError.forbidden(msg));
          return;
        }
      }

      if (roles && !roles.includes(user.role)) {
        await recordAudit(
          { id: user.id, name: user.name, role: user.role, tenantId: user.tenantId },
          'route',
          req.originalUrl,
          'role_check',
          'denied',
          `Role ${user.role} not permitted`
        );
        next(AppError.forbidden('Insufficient role permissions for this operation.'));
        return;
      }

      req.authUser = user;
      req.authJti = session.jti;
      next();
    } catch (err) {
      next(err);
    }
  };
}
