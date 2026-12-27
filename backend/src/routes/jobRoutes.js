import { Router } from 'express';
import * as jobController from '../controllers/jobController.js';
import { requireAuth } from '../middleware/auth.js';
import { uploadJobFiles } from '../middleware/upload.js';
import { aiLimiter } from '../middleware/rateLimit.js';
import { validateBody } from '../middleware/validate.js';
import { updateJobSchema } from '../validators/schemas.js';
import { asyncHandler } from '../utils/errors.js';

const router = Router();

router.use(requireAuth);

router.post('/upload', uploadJobFiles.array('files', 10), asyncHandler(jobController.uploadJob));
router.post('/analyze', aiLimiter, asyncHandler(jobController.analyzeJob));
router.get('/', asyncHandler(jobController.listJobs));
router.get('/:id', asyncHandler(jobController.getJob));
router.put('/:id', validateBody(updateJobSchema), asyncHandler(jobController.updateJob));
router.delete('/:id', asyncHandler(jobController.deleteJob));

export default router;
