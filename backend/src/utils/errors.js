export class AppError extends Error {
  constructor(message, statusCode = 500, code = 'INTERNAL_ERROR', details = undefined) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = true;
    Error.captureStackTrace?.(this, AppError);
  }
}

export const badRequest = (msg, code = 'BAD_REQUEST', details) =>
  new AppError(msg, 400, code, details);

export const unauthorized = (msg = 'Authentication required', code = 'UNAUTHORIZED') =>
  new AppError(msg, 401, code);

export const forbidden = (msg = 'Access denied', code = 'FORBIDDEN') =>
  new AppError(msg, 403, code);

export const notFound = (msg = 'Resource not found', code = 'NOT_FOUND') =>
  new AppError(msg, 404, code);

export const conflict = (msg, code = 'CONFLICT', details) =>
  new AppError(msg, 409, code, details);

export const serviceUnavailable = (msg, code = 'SERVICE_UNAVAILABLE', details) =>
  new AppError(msg, 503, code, details);

export const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);
