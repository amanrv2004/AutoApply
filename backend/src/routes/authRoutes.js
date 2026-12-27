import { Router } from 'express';
import * as authController from '../controllers/authController.js';
import { requireAuth } from '../middleware/auth.js';
import { authLimiter } from '../middleware/rateLimit.js';
import { validateBody } from '../middleware/validate.js';
import {
  registerSchema,
  loginSchema,
  forgotPasswordSchema,
  updateProfileSchema,
} from '../validators/schemas.js';
import { asyncHandler } from '../utils/errors.js';

const router = Router();

router.post('/register', authLimiter, validateBody(registerSchema), asyncHandler(authController.register));
router.post('/login', authLimiter, validateBody(loginSchema), asyncHandler(authController.login));
router.post('/logout', asyncHandler(authController.logout));
router.post('/forgot-password', authLimiter, validateBody(forgotPasswordSchema), asyncHandler(authController.forgotPassword));
router.get('/me', requireAuth, asyncHandler(authController.me));
router.put('/profile', requireAuth, validateBody(updateProfileSchema), asyncHandler(authController.updateProfile));
router.put('/change-password', requireAuth, asyncHandler(authController.changePassword));

export default router;
