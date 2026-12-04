import type { Request, Response } from 'express';
import { env } from '../config/env.js';
import { SESSION_COOKIE_NAME } from '../constants/index.js';
import { extractAuthToken, type AuthedRequest } from '../middlewares/auth.js';
import { authService } from '../services/authService.js';
import { verifyAccessToken } from '../utils/jwt.js';

function setSessionCookie(res: Response, token: string): void {
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.nodeEnv === 'production',
    maxAge: env.jwtExpiresInSeconds * 1000,
    path: '/',
  });
}

function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.nodeEnv === 'production',
    path: '/',
  });
}

export const authController = {
  async login(req: Request, res: Response): Promise<void> {
    const { email, password } = req.body;
    const result = await authService.login(email, password, req.ip || 'local');
    setSessionCookie(res, result.token);
    res.json(result);
  },

  async logout(req: AuthedRequest, res: Response): Promise<void> {
    let jti = req.authJti;
    if (!jti) {
      const token = extractAuthToken(req);
      if (token) {
        jti = verifyAccessToken(token)?.jti;
      }
    }
    await authService.logout(jti);
    clearSessionCookie(res);
    res.json({ ok: true });
  },

  async me(req: AuthedRequest, res: Response): Promise<void> {
    const user = await authService.getMe(req.authUser);
    res.json({ user });
  },

  async register(req: Request, res: Response): Promise<void> {
    const result = await authService.registerPatient(req.body);
    setSessionCookie(res, result.token);
    res.status(201).json(result);
  },

  async partnerApply(req: Request, res: Response): Promise<void> {
    const result = await authService.applyPartner(req.body);
    res.status(201).json(result);
  },

  async recoveryRequest(req: Request, res: Response): Promise<void> {
    const result = await authService.requestRecovery(req.body.email);
    res.json(result);
  },

  async recoveryReset(req: Request, res: Response): Promise<void> {
    const result = await authService.resetPassword(req.body.token, req.body.newPassword);
    res.json(result);
  },
};
