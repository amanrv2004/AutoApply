import dotenv from 'dotenv';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendRoot = path.resolve(__dirname, '../..');
// Load backend/.env directly (cleanly separated from frontend/.env)
dotenv.config({ path: path.resolve(backendRoot, '.env') });

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 5001),
  frontendUrl: (process.env.FRONTEND_URL || 'http://localhost:5173').trim().replace(/\/+$/, ''),
  backendUrl: (process.env.BACKEND_URL || 'http://localhost:5001').trim().replace(/\/+$/, ''),
  mongodbUri: (process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/autoapply_ai').trim(),
  jwtSecret: (process.env.JWT_SECRET || '').trim(),
  jwtExpiresIn: (process.env.JWT_EXPIRES_IN || '7d').trim(),
  tokenEncryptionKey: (process.env.TOKEN_ENCRYPTION_KEY || '').trim(),
  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
  geminiModel: (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim(),
  googleClientId: (process.env.GOOGLE_CLIENT_ID || '').trim(),
  googleClientSecret: (process.env.GOOGLE_CLIENT_SECRET || '').trim(),
  googleRedirectUri: (
    process.env.GOOGLE_REDIRECT_URI ||
    (process.env.VERCEL && process.env.BACKEND_URL
      ? `${process.env.BACKEND_URL.trim().replace(/\/+$/, '')}/api/gmail/callback`
      : 'http://localhost:5001/api/gmail/callback')
  ).trim(),
  uploadDir: process.env.VERCEL
    ? path.join(os.tmpdir(), 'autoapply-uploads')
    : path.resolve(backendRoot, process.env.UPLOAD_DIR || './uploads'),
  maxFileSizeMb: Number(process.env.MAX_FILE_SIZE_MB || 10),
  maxFilesPerJob: Number(process.env.MAX_FILES_PER_JOB || 10),
};

export function isGeminiConfigured() {
  return Boolean(env.geminiApiKey && env.geminiApiKey.trim().length > 10);
}

export function isGmailConfigured() {
  return Boolean(
    env.googleClientId &&
      env.googleClientSecret &&
      env.googleRedirectUri &&
      !env.googleClientId.startsWith('replace_with')
  );
}

export function isEncryptionConfigured() {
  return /^[a-fA-F0-9]{64}$/.test(env.tokenEncryptionKey);
}

export function getJwtSecret() {
  if (env.jwtSecret && env.jwtSecret.length >= 16) return env.jwtSecret;
  if (env.nodeEnv === 'production') {
    throw new Error('JWT_SECRET must be set (>= 16 chars) in production.');
  }
  return 'dev-only-insecure-jwt-secret-change-me-in-env';
}
