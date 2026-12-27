import fs from 'node:fs/promises';
import path from 'node:path';

export const ALLOWED_JD_EXTENSIONS = new Set([
  '.pdf',
  '.doc',
  '.docx',
  '.txt',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
]);

export const ALLOWED_IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp']);
export const ALLOWED_RESUME_EXTENSIONS = new Set(['.pdf', '.docx']);

export const ALLOWED_JD_MIMES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

export const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);
export const ALLOWED_RESUME_MIMES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

export function validateFileBuffer(buffer, originalName, mimeType) {
  if (!buffer || buffer.length === 0) {
    return { valid: false, reason: 'File is empty.' };
  }
  const ext = path.extname(originalName || '').toLowerCase();
  const header = buffer.subarray(0, Math.min(16, buffer.length));

  if (ext === '.pdf' || mimeType === 'application/pdf') {
    const ok = header.subarray(0, 5).toString('ascii') === '%PDF-';
    return ok
      ? { valid: true, detectedType: 'pdf' }
      : { valid: false, reason: 'Invalid PDF file signature.' };
  }

  if (
    ext === '.docx' ||
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    const ok =
      header[0] === 0x50 &&
      header[1] === 0x4b &&
      (header[2] === 0x03 || header[2] === 0x05 || header[2] === 0x07);
    return ok
      ? { valid: true, detectedType: 'docx' }
      : { valid: false, reason: 'Invalid DOCX archive signature.' };
  }

  return { valid: false, reason: 'Only PDF and DOCX resumes are supported.' };
}

/**
 * Validate real file bytes against claimed file extension/MIME type
 * so renamed executables or spoofed uploads are rejected.
 */
export async function validateFileContent(filePath, originalName, mimeType) {
  const ext = path.extname(originalName || '').toLowerCase();
  const handle = await fs.open(filePath, 'r');
  try {
    const buf = Buffer.alloc(16);
    const { bytesRead } = await handle.read(buf, 0, 16, 0);
    if (bytesRead === 0) {
      return { valid: false, reason: 'File is empty.' };
    }
    const header = buf.subarray(0, bytesRead);

    if (ext === '.pdf' || mimeType === 'application/pdf') {
      const ok = header.subarray(0, 5).toString('ascii') === '%PDF-';
      return ok
        ? { valid: true, detectedType: 'pdf' }
        : { valid: false, reason: 'Invalid PDF file signature.' };
    }

    if (
      ext === '.docx' ||
      mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ) {
      const ok =
        header[0] === 0x50 &&
        header[1] === 0x4b &&
        (header[2] === 0x03 || header[2] === 0x05 || header[2] === 0x07);
      return ok
        ? { valid: true, detectedType: 'docx' }
        : { valid: false, reason: 'Invalid DOCX archive signature.' };
    }

    if (ext === '.doc' || mimeType === 'application/msword') {
      const isOle =
        header[0] === 0xd0 &&
        header[1] === 0xcf &&
        header[2] === 0x11 &&
        header[3] === 0xe0;
      const isRtf = header.subarray(0, 5).toString('ascii') === '{\\rtf';
      const isZip = header[0] === 0x50 && header[1] === 0x4b;
      return isOle || isRtf || isZip
        ? { valid: true, detectedType: 'doc' }
        : { valid: false, reason: 'Invalid DOC file signature.' };
    }

    if (ext === '.png' || mimeType === 'image/png') {
      const ok =
        header[0] === 0x89 &&
        header[1] === 0x50 &&
        header[2] === 0x4e &&
        header[3] === 0x47;
      return ok
        ? { valid: true, detectedType: 'image' }
        : { valid: false, reason: 'Invalid PNG image signature.' };
    }

    if (ext === '.jpg' || ext === '.jpeg' || mimeType === 'image/jpeg') {
      const ok = header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
      return ok
        ? { valid: true, detectedType: 'image' }
        : { valid: false, reason: 'Invalid JPEG image signature.' };
    }

    if (ext === '.webp' || mimeType === 'image/webp') {
      const riff = header.subarray(0, 4).toString('ascii') === 'RIFF';
      const webp = header.subarray(8, 12).toString('ascii') === 'WEBP';
      return riff && webp
        ? { valid: true, detectedType: 'image' }
        : { valid: false, reason: 'Invalid WEBP image signature.' };
    }

    if (ext === '.txt' || mimeType === 'text/plain') {
      // Reject obvious binary files containing null bytes
      const sample = await fs.readFile(filePath);
      const hasNull = sample.subarray(0, Math.min(sample.length, 4096)).includes(0);
      return hasNull
        ? { valid: false, reason: 'TXT file appears to contain binary data.' }
        : { valid: true, detectedType: 'txt' };
    }

    return { valid: false, reason: 'Unsupported file type.' };
  } finally {
    await handle.close();
  }
}

export function isImageMime(mimeType = '', fileName = '') {
  const ext = path.extname(fileName).toLowerCase();
  return ALLOWED_IMAGE_MIMES.has(mimeType) || ALLOWED_IMAGE_EXTENSIONS.has(ext);
}

export async function safeUnlink(filePath) {
  if (!filePath) return;
  try {
    await fs.unlink(filePath);
  } catch {
    // ignore missing file
  }
}

export function resolveSafeStoragePath(storageReference, baseDir) {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, path.basename(storageReference));
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    throw new Error('Unsafe storage path detected.');
  }
  return resolvedTarget;
}
