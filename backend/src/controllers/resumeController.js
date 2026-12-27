import { Resume } from '../models/index.js';
import { badRequest, notFound } from '../utils/errors.js';
import { validateFileBuffer } from '../utils/fileValidation.js';
import { extractTextFromBuffer } from '../services/fileParserService.js';
import { runResumeParsingPipeline } from '../services/aiPipelineService.js';
import { logAudit } from '../services/auditService.js';

function serializeResume(doc) {
  return {
    id: doc._id.toString(),
    originalFilename: doc.originalFilename,
    mimeType: doc.mimeType,
    fileSize: doc.fileSize,
    storage: 'mongodb',
    extractedText: doc.extractedText ? doc.extractedText.slice(0, 6000) : '',
    extractedProfile: doc.extractedProfile || {},
    isParsedByAI: doc.isParsedByAI,
    isDefault: doc.isDefault,
    createdAt: doc.createdAt,
  };
}

export async function uploadResume(req, res) {
  const file = req.file;
  if (!file || !file.buffer) {
    throw badRequest('Please upload a PDF or DOCX resume file.', 'FILE_REQUIRED');
  }

  const check = validateFileBuffer(file.buffer, file.originalname, file.mimetype);
  if (!check.valid) {
    throw badRequest(check.reason || 'Invalid resume file content.', 'INVALID_FILE_CONTENT');
  }

  const parsed = await extractTextFromBuffer(file.buffer, file.originalname, file.mimetype);
  const existingCount = await Resume.countDocuments({ userId: req.userId });

  const resume = await Resume.create({
    userId: req.userId,
    originalFilename: file.originalname,
    mimeType: file.mimetype,
    fileSize: file.size,
    storageReference: 'mongodb',
    fileData: file.buffer,
    extractedText: parsed.text || '',
    isDefault: existingCount === 0 || req.body?.setDefault === 'true',
  });

  if (resume.isDefault && existingCount > 0) {
    await Resume.updateMany(
      { userId: req.userId, _id: { $ne: resume._id } },
      { $set: { isDefault: false } }
    );
  }

  let aiWarning = null;
  let aiStatus = 'pending';
  if (req.body?.parseWithAI === 'true') {
    try {
      const result = await runResumeParsingPipeline(resume);
      aiStatus = result.aiStatus;
      aiWarning = result.aiWarning;
    } catch (err) {
      aiStatus = 'error';
      aiWarning = err?.message || 'AI parsing skipped.';
    }
  }

  await logAudit({
    userId: req.userId,
    action: 'resume.upload',
    resourceType: 'Resume',
    resourceId: resume._id,
    status: 'success',
    req,
    metadata: { filename: file.originalname, fileSize: file.size, storage: 'mongodb' },
  });

  res.status(201).json({
    resume: serializeResume(resume),
    aiStatus,
    aiWarning,
  });
}

export async function listResumes(req, res) {
  const resumes = await Resume.find({ userId: req.userId }).sort({
    isDefault: -1,
    createdAt: -1,
  });
  res.json({ resumes: resumes.map(serializeResume) });
}

export async function getResume(req, res) {
  const resume = await Resume.findOne({ _id: req.params.id, userId: req.userId });
  if (!resume) throw notFound('Resume not found.');
  res.json({ resume: serializeResume(resume) });
}

export async function downloadResume(req, res) {
  const resume = await Resume.findOne({ _id: req.params.id, userId: req.userId }).select('+fileData');
  if (!resume) throw notFound('Resume not found.');
  if (!resume.fileData || resume.fileData.length === 0) {
    throw notFound('Resume file data is missing in database. Please re-upload your resume.');
  }
  res.setHeader('Content-Type', resume.mimeType);
  res.setHeader(
    'Content-Disposition',
    `inline; filename="${resume.originalFilename.replace(/"/g, '')}"`
  );
  res.setHeader('Content-Length', resume.fileData.length);
  res.send(resume.fileData);
}

export async function setDefaultResume(req, res) {
  const resume = await Resume.findOne({ _id: req.params.id, userId: req.userId });
  if (!resume) throw notFound('Resume not found.');

  await Resume.updateMany({ userId: req.userId }, { $set: { isDefault: false } });
  resume.isDefault = true;
  await resume.save();

  res.json({ resume: serializeResume(resume) });
}

export async function deleteResume(req, res) {
  const resume = await Resume.findOne({ _id: req.params.id, userId: req.userId });
  if (!resume) throw notFound('Resume not found.');

  await Resume.deleteOne({ _id: resume._id });

  if (resume.isDefault) {
    const next = await Resume.findOne({ userId: req.userId }).sort({ createdAt: -1 });
    if (next) {
      next.isDefault = true;
      await next.save();
    }
  }

  await logAudit({
    userId: req.userId,
    action: 'resume.delete',
    resourceType: 'Resume',
    resourceId: resume._id,
    status: 'success',
    req,
  });

  res.json({ success: true, message: 'Resume deleted from database.' });
}
