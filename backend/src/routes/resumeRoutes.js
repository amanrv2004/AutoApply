import { Router } from 'express';
import * as resumeController from '../controllers/resumeController.js';
import { requireAuth } from '../middleware/auth.js';
import { uploadResume } from '../middleware/upload.js';
import { asyncHandler } from '../utils/errors.js';

const router = Router();

router.use(requireAuth);

router.post('/upload', uploadResume.single('resume'), asyncHandler(resumeController.uploadResume));
router.get('/', asyncHandler(resumeController.listResumes));
router.get('/:id', asyncHandler(resumeController.getResume));
router.get('/:id/download', asyncHandler(resumeController.downloadResume));
router.put('/:id/default', asyncHandler(resumeController.setDefaultResume));
router.delete('/:id', asyncHandler(resumeController.deleteResume));

export default router;
