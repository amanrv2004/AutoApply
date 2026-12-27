import { Router } from 'express';
import * as recruiterController from '../controllers/recruiterController.js';
import { requireAuth } from '../middleware/auth.js';
import { uploadRecruiterImages } from '../middleware/upload.js';
import { aiLimiter } from '../middleware/rateLimit.js';
import { validateBody } from '../middleware/validate.js';
import { validateRecruiterEmailSchema, updateRecruiterSchema } from '../validators/schemas.js';
import { asyncHandler } from '../utils/errors.js';

const router = Router();

router.use(requireAuth);

router.post('/extract', aiLimiter, uploadRecruiterImages.array('files', 5), asyncHandler(recruiterController.extractRecruiter));
router.post('/validate', validateBody(validateRecruiterEmailSchema), asyncHandler(recruiterController.validateRecruiter));
router.get('/', asyncHandler(recruiterController.listRecruiters));
router.put('/:id', validateBody(updateRecruiterSchema), asyncHandler(recruiterController.updateRecruiter));

export default router;
