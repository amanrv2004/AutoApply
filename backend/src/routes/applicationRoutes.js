import { Router } from 'express';
import * as applicationController from '../controllers/applicationController.js';
import { requireAuth } from '../middleware/auth.js';
import { uploadFormImages } from '../middleware/upload.js';
import { aiLimiter } from '../middleware/rateLimit.js';
import { validateBody } from '../middleware/validate.js';
import {
  updateApplicationSchema,
  updateApplicationStatusSchema,
  updateApplicationSkillsSchema,
} from '../validators/schemas.js';
import { asyncHandler } from '../utils/errors.js';

const router = Router();

router.use(requireAuth);

router.get('/', asyncHandler(applicationController.listApplications));
router.post('/form/summarize', aiLimiter, asyncHandler(applicationController.summarizeFormJd));
router.post(
  '/form/summarize-image',
  aiLimiter,
  uploadFormImages.array('files', 5),
  asyncHandler(applicationController.summarizeFormImage)
);
router.post('/form', asyncHandler(applicationController.logFormApplication));
router.get('/:id', asyncHandler(applicationController.getApplication));
router.put('/:id', validateBody(updateApplicationSchema), asyncHandler(applicationController.updateApplication));
router.put('/:id/status', validateBody(updateApplicationStatusSchema), asyncHandler(applicationController.updateApplicationStatus));
router.post('/:id/skills', validateBody(updateApplicationSkillsSchema), asyncHandler(applicationController.updateApplicationSkills));
router.delete('/:id', asyncHandler(applicationController.deleteApplication));

export default router;
