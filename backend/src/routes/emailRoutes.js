import { Router } from 'express';
import * as emailController from '../controllers/emailController.js';
import { requireAuth } from '../middleware/auth.js';
import { emailSendLimiter } from '../middleware/rateLimit.js';
import { validateBody } from '../middleware/validate.js';
import { saveDraftSchema, sendEmailSchema } from '../validators/schemas.js';
import { asyncHandler } from '../utils/errors.js';

const router = Router();

router.use(requireAuth);

router.post('/preview', asyncHandler(emailController.getEmailPreview));
router.post('/send', emailSendLimiter, validateBody(sendEmailSchema), asyncHandler(emailController.sendEmail));
router.post('/save-draft', validateBody(saveDraftSchema), asyncHandler(emailController.saveDraft));
router.get('/:id', asyncHandler(emailController.getEmailPreview));

export default router;
