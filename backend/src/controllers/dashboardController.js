import { Application, GmailAccount, Resume } from '../models/index.js';
import { isGeminiConfigured, isGmailConfigured, env } from '../config/env.js';

export async function getDashboardStats(req, res) {
  const [apps, gmail, defaultResume, resumeCount] = await Promise.all([
    Application.find({ userId: req.userId }).select(
      'companyName jobTitle recipientEmail matchScore resumeName emailStatus responseStatus createdAt sentAt'
    ).sort({ createdAt: -1 }),
    GmailAccount.findOne({ userId: req.userId }).select('gmailAddress connectedAt'),
    Resume.findOne({ userId: req.userId, isDefault: true }).select('originalFilename fileSize'),
    Resume.countDocuments({ userId: req.userId }),
  ]);

  let sent = 0;
  let drafts = 0;
  let pending = 0;
  let failed = 0;
  let responses = 0;

  for (const app of apps) {
    if (
      [
        'Sent',
        'Applied via Form',
        'Interview Scheduled',
        'Response Received',
        'Rejected',
        'Follow-up Required',
      ].includes(app.emailStatus)
    ) {
      sent += 1;
    }
    if (app.emailStatus === 'Draft') drafts += 1;
    if (
      app.emailStatus === 'Ready to Send' ||
      app.emailStatus === 'Sending' ||
      app.emailStatus === 'Form Pending'
    ) {
      pending += 1;
    }
    if (app.emailStatus === 'Failed') failed += 1;
    if (
      ['Response Received', 'Interview Scheduled', 'Rejected', 'Offer'].includes(
        app.responseStatus
      ) ||
      ['Response Received', 'Interview Scheduled', 'Rejected'].includes(app.emailStatus)
    ) {
      responses += 1;
    }
  }

  res.json({
    stats: {
      total: apps.length,
      sent,
      drafts,
      pending,
      failed,
      responses,
    },
    recentApplications: apps.slice(0, 6),
    gmail: gmail
      ? {
          connected: true,
          gmailAddress: gmail.gmailAddress,
          connectedAt: gmail.connectedAt,
        }
      : { connected: false },
    defaultResume: defaultResume
      ? {
          id: defaultResume._id.toString(),
          originalFilename: defaultResume.originalFilename,
          fileSize: defaultResume.fileSize,
        }
      : null,
    resumeCount,
    integrations: {
      geminiConfigured: isGeminiConfigured(),
      geminiModel: env.geminiModel,
      gmailConfigured: isGmailConfigured(),
    },
  });
}
