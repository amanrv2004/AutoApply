import { Router } from 'express';
import * as inboxController from '../controllers/inboxController.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../utils/errors.js';

const router = Router();

router.use(requireAuth);

router.get('/', asyncHandler(inboxController.listInboxMessages));
router.post('/sync', asyncHandler(inboxController.syncInbox));
router.put('/:id/read', asyncHandler(inboxController.markMessageRead));
router.delete('/:id', asyncHandler(inboxController.deleteInboxMessage));
router.get('/tracked-emails', asyncHandler(inboxController.getTrackedEmails));
router.post('/tracked-emails', asyncHandler(inboxController.addTrackedEmail));
router.delete('/tracked-emails/:email', asyncHandler(inboxController.removeTrackedEmail));

export default router;
