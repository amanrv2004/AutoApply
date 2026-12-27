import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { env } from '../config/env.js';
import { badRequest } from '../utils/errors.js';
import {
  ALLOWED_JD_EXTENSIONS,
  ALLOWED_JD_MIMES,
  ALLOWED_IMAGE_EXTENSIONS,
  ALLOWED_IMAGE_MIMES,
  ALLOWED_RESUME_EXTENSIONS,
  ALLOWED_RESUME_MIMES,
} from '../utils/fileValidation.js';

fs.mkdirSync(env.uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdirSync(env.uploadDir, { recursive: true });
    cb(null, env.uploadDir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase().replace(/[^.a-z0-9]/g, '');
    const id = crypto.randomBytes(16).toString('hex');
    cb(null, `${Date.now()}-${id}${ext}`);
  },
});

function createFileFilter(allowedExts, allowedMimes, label) {
  return (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const mimeOk = allowedMimes.has(file.mimetype);
    const extOk = allowedExts.has(ext);
    if (!mimeOk && !extOk) {
      return cb(
        badRequest(
          `Unsupported ${label} file type (${file.originalname}).`,
          'UNSUPPORTED_FILE_TYPE'
        )
      );
    }
    return cb(null, true);
  };
}

const maxBytes = Math.min(env.maxFileSizeMb, 10) * 1024 * 1024;

// Resumes are stored strictly in MongoDB (no local disk writes!)
export const uploadResume = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxBytes, files: 1 },
  fileFilter: createFileFilter(
    ALLOWED_RESUME_EXTENSIONS,
    ALLOWED_RESUME_MIMES,
    'resume (PDF or DOCX only)'
  ),
});

export const uploadJobFiles = multer({
  storage,
  limits: { fileSize: maxBytes, files: env.maxFilesPerJob },
  fileFilter: createFileFilter(
    ALLOWED_JD_EXTENSIONS,
    ALLOWED_JD_MIMES,
    'job description'
  ),
});

export const uploadRecruiterImages = multer({
  storage,
  limits: { fileSize: maxBytes, files: 5 },
  fileFilter: createFileFilter(
    ALLOWED_IMAGE_EXTENSIONS,
    ALLOWED_IMAGE_MIMES,
    'recruiter screenshot (PNG, JPG, WEBP only)'
  ),
});
