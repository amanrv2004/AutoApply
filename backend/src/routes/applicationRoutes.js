import { Router } from 'express';
import * as applicationController from '../controllers/applicationController.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { updateApplicationSchema, updateApplicationStatusSchema } from '../validators/schemas.js';
import { asyncHandler } from '../utils/errors.js';

const router = Router();

router.use(requireAuth);

router.get('/', asyncHandler(applicationController.listApplications));
router.post('/form/summarize', asyncHandler(applicationController.summarizeFormJd));
router.post('/form', asyncHandler(applicationController.logFormApplication));
router.get('/:id', asyncHandler(applicationController.getApplication));
router.put('/:id', validateBody(updateApplicationSchema), asyncHandler(applicationController.updateApplication));
router.put('/:id/status', validateBody(updateApplicationStatusSchema), asyncHandler(applicationController.updateApplicationStatus));
router.delete('/:id', asyncHandler(applicationController.deleteApplication));

export default router;
