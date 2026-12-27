import { Application, Resume, GmailAccount } from '../models/index.js';
import { badRequest, conflict, notFound } from '../utils/errors.js';
import { isValidEmail } from '../utils/email.js';
import { sendApplicationViaGmail } from '../services/gmailService.js';
import { logAudit } from '../services/auditService.js';

export async function getEmailPreview(req, res) {
  const applicationId = req.params.id || req.body?.applicationId;
  if (!applicationId) throw badRequest('applicationId is required.');

  const [application, gmail] = await Promise.all([
    Application.findOne({ _id: applicationId, userId: req.userId }),
    GmailAccount.findOne({ userId: req.userId }).select('gmailAddress displayName'),
  ]);
  if (!application) throw notFound('Application not found.');

  let resume = null;
  if (application.resumeId) {
    resume = await Resume.findOne({ _id: application.resumeId, userId: req.userId }).select(
      'originalFilename mimeType fileSize isDefault'
    );
  }

  res.json({
    preview: {
      applicationId: application._id.toString(),
      from: gmail?.gmailAddress || null,
      gmailConnected: Boolean(gmail),
      to: application.recipientEmail,
      recruiterName: application.recruiterName,
      companyName: application.companyName,
      jobTitle: application.jobTitle,
      subject: application.finalSubject || application.generatedSubject || '',
      body: application.finalBody || application.generatedBody || '',
      attachResume: application.attachResume,
      resume: resume
        ? {
            id: resume._id.toString(),
            originalFilename: resume.originalFilename,
            mimeType: resume.mimeType,
            fileSize: resume.fileSize,
          }
        : null,
      emailStatus: application.emailStatus,
      lastError: application.lastError,
      sentAt: application.sentAt,
      gmailMessageId: application.gmailMessageId,
    },
  });
}

export async function saveDraft(req, res) {
  const {
    applicationId,
    jobId,
    recruiterId,
    resumeId,
    attachResume,
    companyName,
    jobTitle,
    recipientEmail,
    recruiterName,
    finalSubject,
    finalBody,
    notes,
  } = req.body;

  let resumeName = '';
  if (resumeId) {
    const resume = await Resume.findOne({ _id: resumeId, userId: req.userId }).select(
      'originalFilename'
    );
    if (!resume) throw notFound('Selected resume not found.');
    resumeName = resume.originalFilename;
  }

  let application;
  if (applicationId) {
    application = await Application.findOne({ _id: applicationId, userId: req.userId });
    if (!application) throw notFound('Application not found.');
    if (resumeId !== undefined) {
      application.resumeId = resumeId || null;
      if (resumeName) application.resumeName = resumeName;
    }
    if (attachResume !== undefined) application.attachResume = attachResume;
    if (companyName !== undefined) application.companyName = companyName;
    if (jobTitle !== undefined) application.jobTitle = jobTitle;
    if (recipientEmail !== undefined) application.recipientEmail = recipientEmail.toLowerCase();
    if (recruiterName !== undefined) application.recruiterName = recruiterName;
    if (finalSubject !== undefined) application.finalSubject = finalSubject;
    if (finalBody !== undefined) application.finalBody = finalBody;
    if (notes !== undefined) application.notes = notes;
    if (application.emailStatus !== 'Sent') {
      application.emailStatus = 'Draft';
    }
    await application.save();
  } else {
    application = await Application.create({
      userId: req.userId,
      jobId: jobId || null,
      recruiterId: recruiterId || null,
      resumeId: resumeId || null,
      resumeName,
      attachResume: attachResume !== undefined ? attachResume : true,
      companyName: companyName || 'Unavailable',
      jobTitle: jobTitle || 'Unavailable',
      recipientEmail: (recipientEmail || '').toLowerCase(),
      recruiterName: recruiterName || '',
      finalSubject: finalSubject || '',
      finalBody: finalBody || '',
      notes: notes || '',
      emailStatus: 'Draft',
    });
  }

  res.json({ application });
}

export async function sendEmail(req, res) {
  const { applicationId, recipientEmail, subject, body, resumeId, attachResume } = req.body;

  if (!isValidEmail(recipientEmail)) {
    throw badRequest('Invalid recipient email address.', 'INVALID_RECIPIENT');
  }

  // Atomic lock prevents duplicate email submissions from double-clicks or race conditions
  const application = await Application.findOneAndUpdate(
    {
      _id: applicationId,
      userId: req.userId,
      emailStatus: { $nin: ['Sending', 'Sent'] },
    },
    {
      $set: {
        emailStatus: 'Sending',
        recipientEmail: recipientEmail.trim().toLowerCase(),
        finalSubject: subject.trim(),
        finalBody: body,
        attachResume,
        lastError: '',
      },
      $inc: { sendAttempts: 1 },
    },
    { new: true }
  );

  if (!application) {
    const existing = await Application.findOne({ _id: applicationId, userId: req.userId });
    if (!existing) throw notFound('Application not found.');
    if (existing.emailStatus === 'Sent') {
      throw conflict('This application email has already been sent.', 'ALREADY_SENT');
    }
    throw conflict(
      'This email is currently being sent. Please wait a moment.',
      'SEND_IN_PROGRESS'
    );
  }

  let resumeDoc = null;
  if (attachResume) {
    const effectiveResumeId = resumeId || application.resumeId;
    if (!effectiveResumeId) {
      application.emailStatus = 'Failed';
      application.lastError = 'No resume selected for attachment.';
      await application.save();
      throw badRequest(
        'Select a resume to attach, or uncheck resume attachment before sending.',
        'RESUME_REQUIRED'
      );
    }
    resumeDoc = await Resume.findOne({ _id: effectiveResumeId, userId: req.userId }).select('+fileData');
    if (!resumeDoc) {
      application.emailStatus = 'Failed';
      application.lastError = 'Selected resume could not be found.';
      await application.save();
      throw notFound('Selected resume not found.');
    }
    application.resumeId = resumeDoc._id;
    application.resumeName = resumeDoc.originalFilename;
  }

  try {
    const delivery = await sendApplicationViaGmail({
      userId: req.userId,
      to: recipientEmail.trim().toLowerCase(),
      subject: subject.trim(),
      bodyText: body,
      resumeDoc,
      attachResume,
    });

    application.emailStatus = 'Sent';
    application.gmailMessageId = delivery.messageId;
    application.gmailThreadId = delivery.threadId;
    application.sentAt = new Date();
    application.lastError = '';
    await application.save();

    await logAudit({
      userId: req.userId,
      action: 'email.send',
      resourceType: 'Application',
      resourceId: application._id,
      status: 'success',
      req,
      metadata: {
        to: application.recipientEmail,
        gmailMessageId: delivery.messageId,
        attachedResume: attachResume ? resumeDoc?.originalFilename : null,
      },
    });

    res.json({
      success: true,
      application,
      delivery,
    });
  } catch (err) {
    application.emailStatus = 'Failed';
    application.lastError = err?.message || 'Failed to send email via Gmail API.';
    await application.save();

    await logAudit({
      userId: req.userId,
      action: 'email.send',
      resourceType: 'Application',
      resourceId: application._id,
      status: 'failure',
      req,
      metadata: { error: application.lastError, to: application.recipientEmail },
    });

    throw err;
  }
}
