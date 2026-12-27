import { badRequest } from '../utils/errors.js';

export function validateBody(schema) {
  return (req, _res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const details = result.error.issues.map((i) => ({
        path: i.path.join('.'),
        message: i.message,
      }));
      return next(badRequest(details[0]?.message || 'Validation failed.', 'VALIDATION_ERROR', details));
    }
    req.body = result.data;
    return next();
  };
}
