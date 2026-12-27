import crypto from 'node:crypto';
import { env, isEncryptionConfigured } from '../config/env.js';
import { serviceUnavailable } from './errors.js';

const ALGO = 'aes-256-gcm';
const IV_LENGTH = 12;

function getKeyBuffer() {
  if (isEncryptionConfigured()) {
    return Buffer.from(env.tokenEncryptionKey, 'hex');
  }
  if (env.nodeEnv === 'production') {
    throw serviceUnavailable(
      'TOKEN_ENCRYPTION_KEY is missing or invalid (expected 64 hex characters).',
      'ENCRYPTION_NOT_CONFIGURED'
    );
  }
  // Derive a deterministic dev-only key from JWT_SECRET or fallback so local dev works cleanly
  return crypto
    .createHash('sha256')
    .update(env.jwtSecret || 'autoapply-dev-encryption-key')
    .digest();
}

export function encryptToken(plaintext) {
  if (!plaintext) return '';
  const key = getKeyBuffer();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGO, key, iv);
  const encrypted = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptToken(payload) {
  if (!payload) return '';
  const parts = String(payload).split(':');
  if (parts.length !== 3) {
    throw new Error('Invalid encrypted token format.');
  }
  const [ivHex, authTagHex, cipherHex] = parts;
  const key = getKeyBuffer();
  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(authTagHex, 'hex');
  const ciphertext = Buffer.from(cipherHex, 'hex');
  const decipher = crypto.createDecipheriv(ALGO, key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

export function signOAuthState(payload) {
  const key = getKeyBuffer();
  const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', key).update(data).digest('base64url');
  return `${data}.${sig}`;
}

export function verifyOAuthState(state) {
  if (!state || typeof state !== 'string') return null;
  const parts = state.split('.');
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const key = getKeyBuffer();
  const expected = crypto.createHmac('sha256', key).update(data).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (parsed.exp && Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}
