import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { AppError } from '../utils/appError.js';
import type { ContextualRequest } from './requestContext.js';

export function notFoundHandler(_req: Request, _res: Response, next: NextFunction): void {
  next(AppError.notFound('API endpoint not found.'));
}

export function errorHandler(
  err: unknown,
  req: ContextualRequest,
  res: Response,
  _next: NextFunction
): void {
  const requestId = req.requestId || 'req-unknown';

  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      message: err.message,
      error: err.message,
      code: err.code,
      errors: err.errors,
      requestId,
    });
    return;
  }

  if (err instanceof ZodError) {
    const fieldErrors = err.issues.map((issue) => ({
      field: issue.path.join('.') || 'body',
      message: issue.message,
    }));
    const firstMsg = fieldErrors[0]?.message || 'Validation failed.';
    res.status(400).json({
      success: false,
      message: firstMsg,
      error: firstMsg,
      code: 'VALIDATION_ERROR',
      errors: fieldErrors,
      requestId,
    });
    return;
  }

  // Mongoose duplicate key error
  if (
    err &&
    typeof err === 'object' &&
    'code' in err &&
    (err as { code?: number }).code === 11000
  ) {
    const msg = 'Duplicate resource conflict.';
    res.status(409).json({
      success: false,
      message: msg,
      error: msg,
      code: 'CONFLICT',
      errors: [],
      requestId,
    });
    return;
  }

  const rawMessage = err instanceof Error ? err.message : 'Unexpected server error';
  logger.error('unhandled_error', {
    requestId,
    path: req.originalUrl,
    method: req.method,
    errorMessage: rawMessage,
    stack: env.nodeEnv !== 'production' && err instanceof Error ? err.stack : undefined,
  });

  const publicMessage =
    env.nodeEnv === 'production' ? 'Internal server error.' : rawMessage || 'Internal server error.';

  res.status(500).json({
    success: false,
    message: publicMessage,
    error: publicMessage,
    code: 'INTERNAL_ERROR',
    errors: [],
    requestId,
  });
}
