import multer from 'multer';
import mongoose from 'mongoose';
import { AppError } from '../utils/errors.js';

export function notFoundHandler(req, res) {
  res.status(404).json({
    error: {
      code: 'ROUTE_NOT_FOUND',
      message: `API route not found: ${req.method} ${req.originalUrl}`,
    },
  });
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, _req, res, _next) {
  if (err instanceof multer.MulterError) {
    const message =
      err.code === 'LIMIT_FILE_SIZE'
        ? 'Uploaded file exceeds the maximum allowed size.'
        : err.code === 'LIMIT_FILE_COUNT'
        ? 'Too many files uploaded at once.'
        : err.message;
    return res.status(400).json({ error: { code: err.code, message } });
  }

  if (err instanceof mongoose.Error.CastError) {
    return res.status(400).json({
      error: { code: 'INVALID_ID', message: 'Invalid resource identifier.' },
    });
  }

  if (err && err.code === 11000) {
    return res.status(409).json({
      error: {
        code: 'DUPLICATE_RESOURCE',
        message: 'A record with this unique value already exists.',
      },
    });
  }

  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details !== undefined ? { details: err.details } : {}),
      },
    });
  }

  console.error('[Error]', err?.stack || err);
  return res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message:
        process.env.NODE_ENV === 'production'
          ? 'An unexpected server error occurred.'
          : err?.message || 'Internal server error',
    },
  });
}
