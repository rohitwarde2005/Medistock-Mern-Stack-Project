export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'INTERNAL_ERROR';

export interface FieldErrorItem {
  field: string;
  message: string;
}

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: ErrorCode;
  public readonly errors: FieldErrorItem[];

  constructor(
    statusCode: number,
    code: ErrorCode,
    message: string,
    errors: FieldErrorItem[] = []
  ) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.errors = errors;
    Object.setPrototypeOf(this, AppError.prototype);
  }

  static badRequest(message: string, errors: FieldErrorItem[] = []): AppError {
    return new AppError(400, 'VALIDATION_ERROR', message, errors);
  }

  static unauthorized(message = 'Authentication required. Please sign in.'): AppError {
    return new AppError(401, 'UNAUTHORIZED', message);
  }

  static forbidden(message = 'Insufficient role permissions for this operation.'): AppError {
    return new AppError(403, 'FORBIDDEN', message);
  }

  static notFound(message = 'Requested resource was not found.'): AppError {
    return new AppError(404, 'NOT_FOUND', message);
  }

  static conflict(message: string): AppError {
    return new AppError(409, 'CONFLICT', message);
  }

  static rateLimited(message = 'Too many requests. Please wait and retry.'): AppError {
    return new AppError(429, 'RATE_LIMITED', message);
  }
}
