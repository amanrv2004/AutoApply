import path from 'node:path';
import { Recruiter } from '../models/index.js';
import { env } from '../config/env.js';
import { badRequest, notFound } from '../utils/errors.js';
import {
  validateFileContent,
  safeUnlink,
  resolveSafeStoragePath,
} from '../utils/fileValidation.js';
import { isValidEmail } from '../utils/email.js';
import { runRecruiterExtractionPipeline } from '../services/aiPipelineService.js';
import { logAudit } from '../services/auditService.js';

function serializeRecruiter(doc) {
  return {
    id: doc._id.toString(),
    recruiterName: doc.recruiterName,
    recruiterEmail: doc.recruiterEmail,
    companyName: doc.companyName,
    designation: doc.designation,
    detectedEmails: doc.detectedEmails || [],
    sourceOriginalFilename: doc.sourceOriginalFilename,
    extractionMethod: doc.extractionMethod,
    verificationStatus: doc.verificationStatus,
    notes: doc.notes,
    createdAt: doc.createdAt,
  };
}

export async function extractRecruiter(req, res) {
  const files = req.files || [];
  if (files.length === 0) {
    throw badRequest('Upload at least one screenshot containing recruiter contact information.');
  }

  const metaList = [];
  for (const file of files) {
    const check = await validateFileContent(file.path, file.originalname, file.mimetype);
    if (!check.valid) {
      await Promise.all(files.map((f) => safeUnlink(f.path)));
      throw badRequest(`${file.originalname}: ${check.reason}`, 'INVALID_FILE_CONTENT');
    }
    metaList.push({
      filePath: resolveSafeStoragePath(path.basename(file.filename), env.uploadDir),
      mimeType: check.detectedMimeType || file.mimetype,
      originalFilename: file.originalname,
      storageReference: path.basename(file.filename),
    });
  }

  const result = await runRecruiterExtractionPipeline(metaList);
  const primaryEmail = result.detectedEmails[0]?.email || '';
  const status = result.isPortalOnly
    ? 'portal_only'
    : result.isUnclear || !primaryEmail
    ? 'needs_review'
    : isValidEmail(primaryEmail)
    ? result.detectedEmails.length > 1
      ? 'needs_review'
      : 'valid'
    : 'invalid';

  const recruiter = await Recruiter.create({
    userId: req.userId,
    recruiterName: result.recruiterName || '',
    recruiterEmail: primaryEmail,
    companyName: result.companyName || '',
    designation: result.designation || '',
    detectedEmails: result.detectedEmails,
    sourceImage: metaList[0].storageReference,
    sourceOriginalFilename: metaList[0].originalFilename,
    sourceMimeType: metaList[0].mimeType,
    extractionMethod: result.extractionMethod,
    verificationStatus: status,
    notes: result.clarificationMessage || '',
  });

  await logAudit({
    userId: req.userId,
    action: 'recruiter.extract',
    resourceType: 'Recruiter',
    resourceId: recruiter._id,
    status: 'success',
    req,
    metadata: { detectedCount: result.detectedEmails.length, method: result.extractionMethod },
  });

  res.status(201).json({
    recruiter: serializeRecruiter(recruiter),
    isUnclear: result.isUnclear,
    clarificationMessage: result.clarificationMessage,
    isPortalOnly: result.isPortalOnly,
    portalUrls: result.portalUrls,
    aiStatus: result.aiStatus,
  });
}

export async function validateRecruiter(req, res) {
  const { email, recruiterName = '', companyName = '', designation = '' } = req.body;
  const trimmed = String(email).trim().toLowerCase();
  const valid = isValidEmail(trimmed);

  if (!valid) {
    return res.status(400).json({
      valid: false,
      email: trimmed,
      message: 'This does not appear to be a valid email address. Please correct it before proceeding.',
    });
  }

  const recruiter = await Recruiter.create({
    userId: req.userId,
    recruiterName,
    recruiterEmail: trimmed,
    companyName,
    designation,
    detectedEmails: [{ email: trimmed, name: recruiterName, designation, confidence: 'high' }],
    extractionMethod: 'manual',
    verificationStatus: 'valid',
  });

  res.json({
    valid: true,
    email: trimmed,
    recruiter: serializeRecruiter(recruiter),
  });
}

export async function listRecruiters(req, res) {
  const recruiters = await Recruiter.find({ userId: req.userId })
    .sort({ createdAt: -1 })
    .limit(50);
  res.json({ recruiters: recruiters.map(serializeRecruiter) });
}

export async function updateRecruiter(req, res) {
  const updates = { ...req.body };
  if (updates.recruiterEmail !== undefined) {
    const email = String(updates.recruiterEmail).trim().toLowerCase();
    updates.recruiterEmail = email;
    if (email) {
      updates.verificationStatus = isValidEmail(email) ? 'valid' : 'invalid';
    }
  }
  const recruiter = await Recruiter.findOneAndUpdate(
    { _id: req.params.id, userId: req.userId },
    { $set: updates },
    { new: true }
  );
  if (!recruiter) throw notFound('Recruiter record not found.');
  res.json({ recruiter: serializeRecruiter(recruiter) });
}
