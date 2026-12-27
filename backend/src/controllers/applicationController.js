import { Application, Resume, Job, Recruiter } from '../models/index.js';
import { badRequest, notFound } from '../utils/errors.js';
import { escapeRegex, sanitizeUrl } from '../utils/sanitize.js';
import { detectApplicationPortal } from '../utils/email.js';
import { summarizeShortJdWithGemini } from '../services/geminiService.js';
import { logAudit } from '../services/auditService.js';

export async function summarizeFormJd(req, res) {
  const jdText = String(req.body?.jdText || '').trim();
  if (jdText.length < 20) {
    throw badRequest('Paste at least a short job description (20+ characters).');
  }

  const portalInfo = detectApplicationPortal(jdText);
  const summary = await summarizeShortJdWithGemini(jdText);

  const detectedPortalUrl =
    (summary.portalUrl && sanitizeUrl(summary.portalUrl)) || portalInfo.portalUrls[0] || '';

  const parts = [];
  if (summary.shortSummary) parts.push(summary.shortSummary.trim());
  if (summary.keySkills?.length) parts.push(`Skills: ${summary.keySkills.join(', ')}`);
  const meta = [];
  if (summary.location && summary.location !== 'Unavailable') meta.push(`Location: ${summary.location}`);
  if (summary.experience && summary.experience !== 'Unavailable') meta.push(`Exp: ${summary.experience}`);
  if (summary.salary && summary.salary !== 'Unavailable') meta.push(`Salary/Stipend: ${summary.salary}`);
  if (summary.deadline && summary.deadline !== 'Unavailable') meta.push(`Deadline: ${summary.deadline}`);
  if (meta.length) parts.push(meta.join(' | '));

  res.json({
    summary: {
      ...summary,
      portalUrl: detectedPortalUrl,
      shortJdText: parts.join('\n'),
    },
  });
}

export async function logFormApplication(req, res) {
  const {
    portalUrl = '',
    jobTitle = '',
    companyName = '',
    shortJd = '',
    notes = '',
    markApplied = false,
    resumeId = null,
    jobId = null,
  } = req.body || {};

  const cleanUrl = sanitizeUrl(portalUrl);
  if (!cleanUrl) {
    throw badRequest(
      'Please enter a valid Google Form or portal URL (e.g. https://forms.gle/... or https://docs.google.com/forms/...).',
      'INVALID_PORTAL_URL'
    );
  }
  const cleanTitle = String(jobTitle || '').trim();
  if (cleanTitle.length < 2) {
    throw badRequest('Please enter the job role / title.');
  }

  let resumeName = '';
  let resolvedResumeId = resumeId || null;
  if (resolvedResumeId) {
    const r = await Resume.findOne({ _id: resolvedResumeId, userId: req.userId }).select('originalFilename');
    if (r) resumeName = r.originalFilename;
    else resolvedResumeId = null;
  } else {
    const def = await Resume.findOne({ userId: req.userId, isDefault: true }).select('_id originalFilename');
    if (def) {
      resolvedResumeId = def._id;
      resumeName = def.originalFilename;
    }
  }

  const isApplied = Boolean(markApplied);
  const application = await Application.create({
    userId: req.userId,
    jobId: jobId || null,
    resumeId: resolvedResumeId,
    resumeName,
    attachResume: false,
    companyName: String(companyName || '').trim() || 'Unavailable',
    jobTitle: cleanTitle,
    recipientEmail: '',
    applicationChannel: 'form',
    portalUrl: cleanUrl,
    shortJd: String(shortJd || '').trim().slice(0, 4000),
    emailStatus: isApplied ? 'Applied via Form' : 'Form Pending',
    sentAt: isApplied ? new Date() : null,
    notes: String(notes || '').trim(),
  });

  await logAudit({
    userId: req.userId,
    action: 'application.form_log',
    resourceType: 'Application',
    resourceId: application._id,
    status: 'success',
    req,
    metadata: { portalUrl: cleanUrl, emailStatus: application.emailStatus },
  });

  res.status(201).json({
    application,
    message: isApplied
      ? 'Google Form application recorded as Applied!'
      : 'Saved as Form Pending — submit the form and click "I submitted this form" to confirm.',
  });
}

export async function listApplications(req, res) {
  const {
    search = '',
    status = '',
    minScore,
    maxScore,
    fromDate,
    toDate,
    page = '1',
    limit = '50',
  } = req.query;

  const filter = { userId: req.userId };

  if (search && String(search).trim()) {
    const rx = new RegExp(escapeRegex(String(search).trim()), 'i');
    filter.$or = [{ companyName: rx }, { jobTitle: rx }, { recipientEmail: rx }];
  }

  if (status && status !== 'All') {
    filter.emailStatus = String(status);
  }

  if (minScore !== undefined && minScore !== '') {
    filter.matchScore = { ...(filter.matchScore || {}), $gte: Number(minScore) };
  }
  if (maxScore !== undefined && maxScore !== '') {
    filter.matchScore = { ...(filter.matchScore || {}), $lte: Number(maxScore) };
  }

  if (fromDate || toDate) {
    filter.createdAt = {};
    if (fromDate) filter.createdAt.$gte = new Date(String(fromDate));
    if (toDate) filter.createdAt.$lte = new Date(`${String(toDate)}T23:59:59.999Z`);
  }

  const pageNum = Math.max(1, Number(page) || 1);
  const limitNum = Math.min(100, Math.max(1, Number(limit) || 50));

  const [items, total] = await Promise.all([
    Application.find(filter)
      .sort({ createdAt: -1 })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum),
    Application.countDocuments(filter),
  ]);

  res.json({
    applications: items,
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      pages: Math.ceil(total / limitNum),
    },
  });
}

export async function getApplication(req, res) {
  const application = await Application.findOne({
    _id: req.params.id,
    userId: req.userId,
  });
  if (!application) throw notFound('Application not found.');

  const [job, resume, recruiter] = await Promise.all([
    application.jobId ? Job.findOne({ _id: application.jobId, userId: req.userId }) : null,
    application.resumeId
      ? Resume.findOne({ _id: application.resumeId, userId: req.userId }).select(
          'originalFilename mimeType fileSize isDefault'
        )
      : null,
    application.recruiterId
      ? Recruiter.findOne({ _id: application.recruiterId, userId: req.userId })
      : null,
  ]);

  res.json({ application, job, resume, recruiter });
}

export async function updateApplication(req, res) {
  const updates = { ...req.body };
  if (updates.resumeId) {
    const resume = await Resume.findOne({ _id: updates.resumeId, userId: req.userId }).select(
      'originalFilename'
    );
    if (!resume) throw notFound('Selected resume not found.');
    updates.resumeName = resume.originalFilename;
  }

  const application = await Application.findOneAndUpdate(
    { _id: req.params.id, userId: req.userId },
    { $set: updates },
    { new: true }
  );
  if (!application) throw notFound('Application not found.');

  res.json({ application });
}

export async function updateApplicationStatus(req, res) {
  const updates = {};
  if (req.body.emailStatus) updates.emailStatus = req.body.emailStatus;
  if (req.body.responseStatus) updates.responseStatus = req.body.responseStatus;
  if (req.body.notes !== undefined) updates.notes = req.body.notes;

  // Keep responseStatus and emailStatus synchronized nicely when user clicks quick actions
  if (req.body.emailStatus === 'Applied via Form') {
    updates.sentAt = new Date();
  }
  if (req.body.emailStatus === 'Interview Scheduled' && !req.body.responseStatus) {
    updates.responseStatus = 'Interview Scheduled';
  }
  if (req.body.emailStatus === 'Rejected' && !req.body.responseStatus) {
    updates.responseStatus = 'Rejected';
  }
  if (req.body.emailStatus === 'Response Received' && !req.body.responseStatus) {
    updates.responseStatus = 'Response Received';
  }

  const application = await Application.findOneAndUpdate(
    { _id: req.params.id, userId: req.userId },
    { $set: updates },
    { new: true }
  );
  if (!application) throw notFound('Application not found.');

  await logAudit({
    userId: req.userId,
    action: 'application.status_update',
    resourceType: 'Application',
    resourceId: application._id,
    status: 'success',
    req,
    metadata: updates,
  });

  res.json({ application });
}

export async function deleteApplication(req, res) {
  const application = await Application.findOneAndDelete({
    _id: req.params.id,
    userId: req.userId,
  });
  if (!application) throw notFound('Application not found.');

  await logAudit({
    userId: req.userId,
    action: 'application.delete',
    resourceType: 'Application',
    resourceId: application._id,
    status: 'success',
    req,
  });

  res.json({ success: true, message: 'Application deleted.' });
}
