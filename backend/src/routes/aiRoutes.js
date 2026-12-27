import { Router } from 'express';
import * as aiController from '../controllers/aiController.js';
import { requireAuth } from '../middleware/auth.js';
import { aiLimiter } from '../middleware/rateLimit.js';
import { validateBody } from '../middleware/validate.js';
import { matchJobSchema, generateEmailSchema, quickRoleApplicationSchema } from '../validators/schemas.js';
import { asyncHandler } from '../utils/errors.js';

const router = Router();

router.use(requireAuth);
router.use(aiLimiter);

router.post('/analyze-resume', asyncHandler(aiController.analyzeResume));
router.post('/match-job', validateBody(matchJobSchema), asyncHandler(aiController.matchJob));
router.post('/generate-email', validateBody(generateEmailSchema), asyncHandler(aiController.generateEmail));
router.post('/regenerate-email', validateBody(generateEmailSchema), asyncHandler(aiController.regenerateEmail));
router.post('/quick-role-application', validateBody(quickRoleApplicationSchema), asyncHandler(aiController.quickRoleApplication));

export default router;
