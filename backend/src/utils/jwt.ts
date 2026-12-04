import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import type { UserRole } from '../types/domain.js';

export interface AccessTokenPayload {
  sub: string;
  jti: string;
  role: UserRole;
  tenantId?: string;
}

export function signAccessToken(payload: AccessTokenPayload): string {
  return jwt.sign(payload, env.jwtSecret, {
    algorithm: 'HS256',
    expiresIn: env.jwtExpiresInSeconds,
  });
}

export function verifyAccessToken(token: string): AccessTokenPayload | null {
  try {
    const decoded = jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] });
    if (typeof decoded === 'string' || !decoded.sub || !decoded.jti || !decoded.role) {
      return null;
    }
    return {
      sub: String(decoded.sub),
      jti: String(decoded.jti),
      role: decoded.role as UserRole,
      tenantId: decoded.tenantId ? String(decoded.tenantId) : undefined,
    };
  } catch {
    return null;
  }
}
