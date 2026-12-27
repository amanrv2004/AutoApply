import { Router } from 'express';
import * as gmailController from '../controllers/gmailController.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../utils/errors.js';

const router = Router();

// OAuth redirect callback does not carry bearer header; protected by signed state parameter
router.get('/callback', asyncHandler(gmailController.gmailCallback));

router.get('/connect', requireAuth, asyncHandler(gmailController.connectGmail));
router.get('/status', requireAuth, asyncHandler(gmailController.gmailStatus));
router.delete('/disconnect', requireAuth, asyncHandler(gmailController.disconnectGmail));

export default router;
