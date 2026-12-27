import { Router } from 'express';
import authRoutes from './authRoutes.js';
import resumeRoutes from './resumeRoutes.js';
import jobRoutes from './jobRoutes.js';
import recruiterRoutes from './recruiterRoutes.js';
import aiRoutes from './aiRoutes.js';
import emailRoutes from './emailRoutes.js';
import gmailRoutes from './gmailRoutes.js';
import applicationRoutes from './applicationRoutes.js';
import templateRoutes from './templateRoutes.js';
import dashboardRoutes from './dashboardRoutes.js';
import inboxRoutes from './inboxRoutes.js';
import groupRoutes from './groupRoutes.js';
import { env, isGeminiConfigured, isGmailConfigured, isEncryptionConfigured } from '../config/env.js';
import { getDbStatus } from '../config/db.js';

const router = Router();

router.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'AutoApply AI API',
    database: getDbStatus(),
    timestamp: new Date().toISOString(),
  });
});

router.get('/config/status', (_req, res) => {
  res.json({
    geminiConfigured: isGeminiConfigured(),
    geminiModel: env.geminiModel,
    gmailConfigured: isGmailConfigured(),
    encryptionConfigured: isEncryptionConfigured(),
    maxFileSizeMb: env.maxFileSizeMb,
    maxFilesPerJob: env.maxFilesPerJob,
  });
});

router.use('/auth', authRoutes);
router.use('/resume', resumeRoutes);
router.use('/jobs', jobRoutes);
router.use('/recruiter', recruiterRoutes);
router.use('/ai', aiRoutes);
router.use('/email', emailRoutes);
router.use('/gmail', gmailRoutes);
router.use('/applications', applicationRoutes);
router.use('/templates', templateRoutes);
router.use('/inbox', inboxRoutes);
router.use('/groups', groupRoutes);
router.use('/', dashboardRoutes);

export default router;
