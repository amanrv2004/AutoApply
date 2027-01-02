import { Job, Resume, Application } from '../models/index.js';
import { badRequest, notFound } from '../utils/errors.js';
import { isValidEmail } from '../utils/email.js';
import { isGeminiConfigured } from '../config/env.js';
import { runMatchingPipeline, runEmailGenerationPipeline } from '../services/aiPipelineService.js';

/**
 * Optional Bulk Application module:
 * Queues multiple applications for INDIVIDUAL user review and approval.
 * NEVER auto-sends emails.
 */
export async function queueBulkApplications(req, res) {
  const { items = [], resumeId } = req.body || {};
  if (!Array.isArray(items) || items.length === 0) {
    throw badRequest('Provide at least one job entry to queue.');
  }
  if (items.length > 10) {
    throw badRequest('For quality and safety, queue up to 10 applications at a time.');
  }

  const resume = resumeId
    ? await Resume.findOne({ _id: resumeId, userId: req.userId })
    : await Resume.findOne({ userId: req.userId, isDefault: true });
  if (!resume) throw notFound('Please upload a resume first.');

  const results = [];
  for (const item of items) {
    const companyName = String(item.companyName || 'Unavailable').trim();
    const jobTitle = String(item.jobTitle || 'Unavailable').trim();
    const recipientEmail = String(item.recipientEmail || '').trim().toLowerCase();
    const jobDescription = String(item.jobDescription || '').trim();

    if (recipientEmail && !isValidEmail(recipientEmail)) {
      results.push({ companyName, jobTitle, status: 'skipped', reason: 'Invalid email address.' });
      continue;
    }

    const dup = await Application.findOne({
      userId: req.userId,
      companyKey: companyName.toLowerCase(),
      jobTitleKey: jobTitle.toLowerCase(),
      emailStatus: { $in: ['Sent', 'Interview Scheduled', 'Response Received'] },
    });
    if (dup) {
      results.push({ companyName, jobTitle, status: 'duplicate', reason: 'Already applied.' });
      continue;
    }

    const job = await Job.create({
      userId: req.userId,
      companyName,
      jobTitle,
      jobDescription,
      hrEmail: recipientEmail,
      hrName: String(item.recruiterName || '').trim(),
    });

    const app = await Application.create({
      userId: req.userId,
      jobId: job._id,
      resumeId: resume._id,
      resumeName: resume.originalFilename,
      companyName,
      jobTitle,
      recipientEmail,
      recruiterName: String(item.recruiterName || '').trim(),
      emailStatus: 'Draft',
    });

    if (isGeminiConfigured() && jobDescription.length > 20) {
      try {
        const analysis = await runMatchingPipeline({
          job,
          resume,
          extraSkills: Array.isArray(req.user?.skills) ? req.user.skills : [],
        });
        app.matchScore = analysis.matchScore;
        app.scoreBreakdown = analysis.scoreBreakdown;
        app.matchedSkills = analysis.matchingSkills;
        app.partialSkills = analysis.partialSkills;
        app.missingSkills = analysis.missingSkills;
        app.candidateStrengths = analysis.candidateStrengths;
        const email = await runEmailGenerationPipeline({
          job,
          recruiterName: app.recruiterName,
          recipientEmail,
          candidateProfile: req.user.toSafeObject(),
          resumeProfile: resume.extractedProfile || {},
          matchAnalysis: {
            matchedSkills: analysis.matchingSkills,
            relevantExperience: analysis.relevantExperience,
            candidateStrengths: analysis.candidateStrengths,
          },
        });
        app.generatedSubject = email.subject;
        app.generatedBody = email.body;
        app.finalSubject = email.subject;
        app.finalBody = email.body;
        app.emailStatus = 'Ready to Send';
        await app.save();
      } catch {
        // Keep draft for manual completion if AI fails on one item
      }
    }

    results.push({
      applicationId: app._id.toString(),
      companyName,
      jobTitle,
      emailStatus: app.emailStatus,
      matchScore: app.matchScore,
      status: 'queued_for_approval',
    });
  }

  res.status(201).json({
    results,
    message:
      'Applications queued as drafts/ready-to-send for your individual review. No emails were sent automatically.',
  });
}
