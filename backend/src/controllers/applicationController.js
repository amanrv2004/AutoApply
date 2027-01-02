import { Application, Resume, Job, Recruiter, User } from '../models/index.js';
import { isGeminiConfigured } from '../config/env.js';
import { badRequest, notFound } from '../utils/errors.js';
import { escapeRegex, sanitizeUrl } from '../utils/sanitize.js';
import { detectApplicationPortal } from '../utils/email.js';
import { validateImageBuffer } from '../utils/fileValidation.js';
import { summarizeShortJdWithGemini } from '../services/geminiService.js';
import { extractTextWithOCR } from '../services/ocrService.js';
import { logAudit } from '../services/auditService.js';

function dedupeSkillList(list = []) {
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const clean = String(item || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

function buildShortJdResponse(summary, fallbackText = '') {
  const portalInfo = detectApplicationPortal(
    [fallbackText, summary?.shortSummary, summary?.portalUrl].filter(Boolean).join('\n')
  );
  const detectedPortalUrl =
    (summary?.portalUrl && sanitizeUrl(summary.portalUrl)) || portalInfo.portalUrls[0] || '';

  const parts = [];
  if (summary?.shortSummary) parts.push(summary.shortSummary.trim());
  if (summary?.keySkills?.length) parts.push(`Skills: ${summary.keySkills.join(', ')}`);
  const meta = [];
  if (summary?.location && summary.location !== 'Unavailable') {
    meta.push(`Location: ${summary.location}`);
  }
  if (summary?.experience && summary.experience !== 'Unavailable') {
    meta.push(`Exp: ${summary.experience}`);
  }
  if (summary?.salary && summary.salary !== 'Unavailable') {
    meta.push(`Salary/Stipend: ${summary.salary}`);
  }
  if (summary?.deadline && summary.deadline !== 'Unavailable') {
    meta.push(`Deadline: ${summary.deadline}`);
  }
  if (meta.length) parts.push(meta.join(' | '));

  return {
    ...(summary || {}),
    portalUrl: detectedPortalUrl,
    shortJdText: parts.join('\n'),
  };
}

export async function summarizeFormJd(req, res) {
  const jdText = String(req.body?.jdText || '').trim();
  if (jdText.length < 20) {
    throw badRequest('Paste at least a short job description (20+ characters).');
  }

  const summary = await summarizeShortJdWithGemini(jdText);
  res.json({
    summary: buildShortJdResponse(summary, jdText),
  });
}

export async function summarizeFormImage(req, res) {
  const files = req.files || [];
  const jdText = String(req.body?.jdText || '').trim();

  if (files.length === 0 && jdText.length < 20) {
    throw badRequest('Upload/paste a job post screenshot or at least 20 characters of text.');
  }

  const imageFiles = [];
  for (const file of files) {
    const check = validateImageBuffer(file.buffer, file.originalname, file.mimetype);
    if (!check.valid) {
      throw badRequest(`${file.originalname}: ${check.reason}`, 'INVALID_FILE_CONTENT');
    }
    imageFiles.push({
      buffer: file.buffer,
      mimeType: check.detectedMimeType || file.mimetype,
      originalFilename: file.originalname,
    });
  }

  let summary = null;
  let ocrText = '';
  let imageAnalysisMethod = imageFiles.length > 0 ? 'none' : 'text';

  if (isGeminiConfigured()) {
    try {
      summary = await summarizeShortJdWithGemini(jdText, imageFiles);
      if (imageFiles.length > 0) imageAnalysisMethod = 'gemini-vision';
    } catch (err) {
      console.warn(
        '[Form Image Analysis] Gemini Vision failed; falling back to OCR:',
        err?.message || err
      );
    }
  }

  // Fallback to OCR if Gemini Vision failed or is not configured
  if (!summary && imageFiles.length > 0) {
    const ocrChunks = [];
    for (const img of imageFiles) {
      const ocr = await extractTextWithOCR(img.buffer);
      if (ocr.text) ocrChunks.push(ocr.text);
    }
    ocrText = ocrChunks.join('\n\n').trim();
    const combinedText = [jdText, ocrText].filter(Boolean).join('\n\n');

    if (combinedText && isGeminiConfigured()) {
      try {
        summary = await summarizeShortJdWithGemini(combinedText, []);
        imageAnalysisMethod = 'ocr+gemini';
      } catch (err) {
        console.warn('[Form Image Analysis] OCR + Gemini retry failed:', err?.message || err);
      }
    }

    if (!summary) {
      imageAnalysisMethod = ocrText ? 'ocr' : 'none';
      const portalInfo = detectApplicationPortal(combinedText);
      summary = {
        companyName: '',
        jobTitle: '',
        shortSummary: combinedText.slice(0, 1200),
        keySkills: [],
        location: 'Unavailable',
        experience: 'Unavailable',
        salary: 'Unavailable',
        deadline: 'Unavailable',
        portalUrl: portalInfo.portalUrls[0] || '',
      };
    }
  }

  if (!summary) {
    throw badRequest(
      'Could not extract job details from the provided image or text. Please try a clearer screenshot or paste the text.'
    );
  }

  const combinedForUrl = [jdText, ocrText, summary.shortSummary, summary.portalUrl]
    .filter(Boolean)
    .join('\n');

  res.json({
    summary: buildShortJdResponse(summary, combinedForUrl),
    imageAnalysisMethod,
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

export async function updateApplicationSkills(req, res) {
  const { action = 'add', skills = [], saveToResume = false } = req.body || {};

  const application = await Application.findOne({
    _id: req.params.id,
    userId: req.userId,
  });
  if (!application) throw notFound('Application not found.');

  const job = application.jobId
    ? await Job.findOne({ _id: application.jobId, userId: req.userId }).select('requiredSkills requiredSoftSkills')
    : null;

  let matched = dedupeSkillList(application.matchedSkills || []);
  let partial = dedupeSkillList(application.partialSkills || []);
  let missing = dedupeSkillList(application.missingSkills || []);
  let added = dedupeSkillList(application.addedSkills || []);

  let changedSkills = [];

  if (action === 'add_all_missing') {
    changedSkills = [...missing];
    if (changedSkills.length > 0) {
      matched = dedupeSkillList([...matched, ...changedSkills]);
      added = dedupeSkillList([...added, ...changedSkills]);
      missing = [];
    }
  } else if (action === 'add') {
    const requested = dedupeSkillList(skills);
    if (requested.length === 0) {
      throw badRequest('Provide at least one skill to add.', 'SKILLS_REQUIRED');
    }
    const reqLower = new Set(requested.map((s) => s.toLowerCase()));
    changedSkills = requested;
    matched = dedupeSkillList([...matched, ...requested]);
    added = dedupeSkillList([...added, ...requested]);
    missing = missing.filter((s) => !reqLower.has(s.toLowerCase()));
    partial = partial.filter((s) => !reqLower.has(s.toLowerCase()));
  } else if (action === 'remove') {
    const requested = dedupeSkillList(skills);
    if (requested.length === 0) {
      throw badRequest('Provide at least one skill to remove.', 'SKILLS_REQUIRED');
    }
    const reqLower = new Set(requested.map((s) => s.toLowerCase()));
    const jobRequiredLower = new Set(
      [...(job?.requiredSkills || []), ...(job?.requiredSoftSkills || [])].map((s) =>
        String(s || '').trim().toLowerCase()
      )
    );
    changedSkills = requested;
    matched = matched.filter((s) => !reqLower.has(s.toLowerCase()));
    added = added.filter((s) => !reqLower.has(s.toLowerCase()));
    for (const s of requested) {
      if (jobRequiredLower.size === 0 || jobRequiredLower.has(s.toLowerCase())) {
        missing = dedupeSkillList([...missing, s]);
      }
    }
  }

  application.matchedSkills = matched;
  application.partialSkills = partial;
  application.missingSkills = missing;
  application.addedSkills = added;

  // Transparently recalculate skill score component (0-50) keeping total exact
  const totalTracked = matched.length + partial.length + missing.length;
  if (totalTracked > 0 && application.matchScore !== null) {
    const weighted = (matched.length + partial.length * 0.5) / totalTracked;
    const newSkillScore = Math.max(0, Math.min(50, Math.round(weighted * 50)));
    const expScore = Math.max(0, Math.min(30, Math.round(application.scoreBreakdown?.experience?.score ?? 0)));
    const eduScore = Math.max(0, Math.min(20, Math.round(application.scoreBreakdown?.education?.score ?? 0)));

    application.scoreBreakdown = {
      skills: {
        score: newSkillScore,
        max: 50,
        reason:
          added.length > 0
            ? `Updated with ${added.length} user-added skill${added.length === 1 ? '' : 's'} (${matched.length}/${totalTracked} matched).`
            : application.scoreBreakdown?.skills?.reason || `${matched.length}/${totalTracked} skills matched.`,
      },
      experience: {
        score: expScore,
        max: 30,
        reason: application.scoreBreakdown?.experience?.reason || '',
      },
      education: {
        score: eduScore,
        max: 20,
        reason: application.scoreBreakdown?.education?.reason || '',
      },
    };
    application.matchScore = newSkillScore + expScore + eduScore;
  }

  await application.save();

  let updatedResume = null;
  let updatedUserSkills = null;
  if (
    saveToResume &&
    (action === 'add' || action === 'add_all_missing') &&
    changedSkills.length > 0
  ) {
    if (application.resumeId) {
      const resume = await Resume.findOne({ _id: application.resumeId, userId: req.userId });
      if (resume) {
        const existingTech = Array.isArray(resume.extractedProfile?.technicalSkills)
          ? resume.extractedProfile.technicalSkills
          : [];
        resume.extractedProfile = {
          ...(resume.extractedProfile || {}),
          technicalSkills: dedupeSkillList([...existingTech, ...changedSkills]),
        };
        resume.markModified('extractedProfile');
        await resume.save();
        updatedResume = {
          id: resume._id.toString(),
          extractedProfile: resume.extractedProfile,
          isParsedByAI: resume.isParsedByAI,
        };
      }
    }

    const userDoc = await User.findById(req.userId).select('skills');
    if (userDoc) {
      const merged = dedupeSkillList([...(userDoc.skills || []), ...changedSkills]);
      userDoc.skills = merged;
      await userDoc.save();
      updatedUserSkills = merged;
    }
  }

  await logAudit({
    userId: req.userId,
    action: 'application.skills_update',
    resourceType: 'Application',
    resourceId: application._id,
    status: 'success',
    req,
    metadata: { action, count: changedSkills.length, saveToResume: Boolean(saveToResume) },
  });

  res.json({
    application,
    updatedResume,
    updatedUserSkills,
    savedToResume: Boolean(updatedResume || updatedUserSkills),
  });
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
