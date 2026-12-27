import { Router } from 'express';
import { getDashboardStats } from '../controllers/dashboardController.js';
import { queueBulkApplications } from '../controllers/bulkController.js';
import { requireAuth } from '../middleware/auth.js';
import { aiLimiter } from '../middleware/rateLimit.js';
import { asyncHandler } from '../utils/errors.js';

const router = Router();

router.get('/dashboard/stats', requireAuth, asyncHandler(getDashboardStats));
router.post('/bulk/queue', requireAuth, aiLimiter, asyncHandler(queueBulkApplications));

export default router;
