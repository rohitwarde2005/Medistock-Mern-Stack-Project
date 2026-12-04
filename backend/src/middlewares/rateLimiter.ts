import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

export const apiRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: env.nodeEnv === 'test' ? 1000 : 300,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    const msg = 'Too many requests. Please slow down and retry.';
    res.status(429).json({
      success: false,
      message: msg,
      error: msg,
      code: 'RATE_LIMITED',
      errors: [],
    });
  },
});
