import { Router } from 'express';
import * as groupController from '../controllers/groupController.js';
import { requireAuth } from '../middleware/auth.js';
import { aiLimiter } from '../middleware/rateLimit.js';
import { asyncHandler } from '../utils/errors.js';

const router = Router();

router.use(requireAuth);

router.get('/', asyncHandler(groupController.listGroups));
router.post('/', asyncHandler(groupController.createGroup));
router.post('/join', asyncHandler(groupController.joinGroupByCode));
router.get('/:groupId', asyncHandler(groupController.getGroupDetail));
router.delete('/:groupId', asyncHandler(groupController.deleteGroup));

router.post('/:groupId/members', asyncHandler(groupController.addMember));
router.delete('/:groupId/members/:memberEmail', asyncHandler(groupController.removeMember));

router.post('/:groupId/jobs', asyncHandler(groupController.shareJobToGroup));
router.delete('/:groupId/jobs/:sharedJobId', asyncHandler(groupController.deleteSharedJob));
router.post('/:groupId/jobs/:sharedJobId/apply', aiLimiter, asyncHandler(groupController.applyToSharedJob));

router.get('/:groupId/messages', asyncHandler(groupController.listGroupMessages));
router.post('/:groupId/messages', asyncHandler(groupController.sendGroupMessage));
router.delete('/:groupId/messages/:messageId', asyncHandler(groupController.deleteGroupMessage));

export default router;
