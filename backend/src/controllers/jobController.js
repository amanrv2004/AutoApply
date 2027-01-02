import fs from 'node:fs/promises';
import path from 'node:path';
import { Job, Recruiter } from '../models/index.js';
import { env } from '../config/env.js';
import { badRequest, notFound } from '../utils/errors.js';
import { isValidEmail } from '../utils/email.js';
import {
  validateFileContent,
  isImageMime,
  safeUnlink,
  resolveSafeStoragePath,
} from '../utils/fileValidation.js';
import { runJobExtractionPipeline } from '../services/aiPipelineService.js';
import { logAudit } from '../services/auditService.js';

function serializeJob(job) {
  return {
    id: job._id.toString(),
    companyName: job.companyName,
    jobTitle: job.jobTitle,
    jobDescription: job.jobDescription,
    requiredSkills: job.requiredSkills || [],
    requiredSoftSkills: job.requiredSoftSkills || [],
    educationalQualifications: job.educationalQualifications,
    experienceRequirements: job.experienceRequirements,
    jobResponsibilities: job.jobResponsibilities || [],
    employmentType: job.employmentType,
    jobLocation: job.jobLocation,
    salary: job.salary,
    applicationInstructions: job.applicationInstructions,
    hrName: job.hrName,
    hrEmail: job.hrEmail,
    applicationDeadline: job.applicationDeadline,
    isPortalOnly: job.isPortalOnly,
    portalUrls: job.portalUrls || [],
    analyzedByAI: job.analyzedByAI,
    sourceFiles: (job.sourceFiles || []).map((f) => ({
      id: f._id?.toString(),
      originalFilename: f.originalFilename,
      mimeType: f.mimeType,
      fileSize: f.fileSize,
      fileKind: f.fileKind,
      extractionMethod: f.extractionMethod,
    })),
    createdAt: job.createdAt,
  };
}

export async function uploadJob(req, res) {
  const files = req.files || [];
  const rawTextInput = String(req.body?.rawText || '').trim();

  if (files.length === 0 && !rawTextInput) {
    throw badRequest(
      'Upload at least one job description file/screenshot or paste job description text.',
      'JD_INPUT_REQUIRED'
    );
  }

  const sourceFiles = [];
  for (const file of files) {
    const check = await validateFileContent(file.path, file.originalname, file.mimetype);
    if (!check.valid) {
      // Clean up all files in this batch on validation failure
      await Promise.all(files.map((f) => safeUnlink(f.path)));
      throw badRequest(
        `${file.originalname}: ${check.reason}`,
        'INVALID_FILE_CONTENT'
      );
    }
    const isImage =
      check.detectedType === 'image' || isImageMime(file.mimetype, file.originalname);
    // Persist file bytes in MongoDB (up to 8 MB) so /jobs/analyze works reliably
    // across serverless invocations (e.g. Vercel) where /tmp is ephemeral.
    let fileData = null;
    if (file.size <= 8 * 1024 * 1024) {
      try {
        fileData = await fs.readFile(file.path);
      } catch {
        fileData = null;
      }
    }
    sourceFiles.push({
      originalFilename: file.originalname,
      mimeType: check.detectedMimeType || file.mimetype,
      fileSize: file.size,
      storageReference: path.basename(file.filename),
      fileData,
      fileKind: isImage ? 'image' : 'document',
      extractionMethod: 'pending',
    });
  }

  const job = await Job.create({
    userId: req.userId,
    jobDescription: rawTextInput,
    rawCombinedText: rawTextInput,
    sourceFiles,
  });

  await logAudit({
    userId: req.userId,
    action: 'job.upload',
    resourceType: 'Job',
    resourceId: job._id,
    status: 'success',
    req,
    metadata: { fileCount: sourceFiles.length },
  });

  res.status(201).json({ job: serializeJob(job) });
}

export async function analyzeJob(req, res) {
  const { jobId } = req.body || {};
  if (!jobId) throw badRequest('jobId is required.', 'JOB_ID_REQUIRED');

  const job = await Job.findOne({ _id: jobId, userId: req.userId }).select(
    '+sourceFiles.fileData'
  );
  if (!job) throw notFound('Job not found.');

  const result = await runJobExtractionPipeline(job);

  // Create a Recruiter record automatically when HR email(s) are discovered inside the JD
  let jdRecruiter = null;
  if (result.detectedEmails?.length > 0) {
    const primaryEmail = result.job.hrEmail && isValidEmail(result.job.hrEmail)
      ? result.job.hrEmail.trim().toLowerCase()
      : result.detectedEmails[0];
    jdRecruiter = await Recruiter.create({
      userId: req.userId,
      recruiterName: result.job.hrName || '',
      recruiterEmail: primaryEmail,
      companyName:
        result.job.companyName && result.job.companyName !== 'Unavailable'
          ? result.job.companyName
          : '',
      detectedEmails: result.detectedEmails.map((email) => ({
        email,
        name: email === primaryEmail ? result.job.hrName || '' : '',
        designation: '',
        confidence: email === primaryEmail ? 'high' : 'medium',
      })),
      extractionMethod: 'jd-extracted',
      verificationStatus: result.detectedEmails.length > 1 ? 'needs_review' : 'valid',
    });
  }

  await logAudit({
    userId: req.userId,
    action: 'job.analyze',
    resourceType: 'Job',
    resourceId: job._id,
    status: result.aiStatus === 'completed' ? 'success' : 'info',
    req,
    metadata: {
      aiStatus: result.aiStatus,
      detectedEmailCount: result.detectedEmails?.length || 0,
    },
  });

  res.json({
    job: serializeJob(result.job),
    detectedEmails: result.detectedEmails,
    jdRecruiter: jdRecruiter
      ? {
          id: jdRecruiter._id.toString(),
          recruiterEmail: jdRecruiter.recruiterEmail,
          recruiterName: jdRecruiter.recruiterName,
          detectedEmails: jdRecruiter.detectedEmails,
        }
      : null,
    aiStatus: result.aiStatus,
    aiWarning: result.aiWarning,
    imageAnalysisMethod: result.imageAnalysisMethod,
  });
}

export async function listJobs(req, res) {
  const jobs = await Job.find({ userId: req.userId }).sort({ createdAt: -1 }).limit(50);
  res.json({ jobs: jobs.map(serializeJob) });
}

export async function getJob(req, res) {
  const job = await Job.findOne({ _id: req.params.id, userId: req.userId });
  if (!job) throw notFound('Job not found.');
  res.json({ job: serializeJob(job) });
}

export async function updateJob(req, res) {
  const job = await Job.findOneAndUpdate(
    { _id: req.params.id, userId: req.userId },
    { $set: req.body },
    { new: true }
  );
  if (!job) throw notFound('Job not found.');
  res.json({ job: serializeJob(job) });
}

export async function deleteJob(req, res) {
  const job = await Job.findOne({ _id: req.params.id, userId: req.userId });
  if (!job) throw notFound('Job not found.');
  for (const sf of job.sourceFiles || []) {
    await safeUnlink(resolveSafeStoragePath(sf.storageReference, env.uploadDir));
  }
  await Job.deleteOne({ _id: job._id });
  res.json({ success: true });
}
