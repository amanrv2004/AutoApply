import { Router } from 'express';
import * as templateController from '../controllers/templateController.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { templateSchema } from '../validators/schemas.js';
import { asyncHandler } from '../utils/errors.js';

const router = Router();

router.use(requireAuth);

router.get('/', asyncHandler(templateController.listTemplates));
router.post('/', validateBody(templateSchema), asyncHandler(templateController.createTemplate));
router.put('/:id', validateBody(templateSchema.partial()), asyncHandler(templateController.updateTemplate));
router.delete('/:id', asyncHandler(templateController.deleteTemplate));

export default router;
