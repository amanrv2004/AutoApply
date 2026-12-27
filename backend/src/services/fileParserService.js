import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import mammoth from 'mammoth';

const require = createRequire(import.meta.url);
// Import internal library path directly to bypass pdf-parse's index.js test-file side effect
const pdfParse = require('pdf-parse/lib/pdf-parse.js');

export async function extractTextFromBuffer(buffer, originalName = '', mimeType = '') {
  const ext = path.extname(originalName).toLowerCase();

  if (ext === '.pdf' || mimeType === 'application/pdf') {
    const data = await pdfParse(buffer);
    return {
      text: String(data.text || '').trim(),
      method: 'pdf-parse',
      pages: data.numpages || 1,
    };
  }

  if (
    ext === '.docx' ||
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    const result = await mammoth.extractRawText({ buffer });
    return {
      text: String(result.value || '').trim(),
      method: 'mammoth',
    };
  }

  return { text: '', method: 'none' };
}

export async function extractTextFromDocument(filePath, originalName = '', mimeType = '') {
  const ext = path.extname(originalName).toLowerCase();

  if (ext === '.pdf' || mimeType === 'application/pdf') {
    const buffer = await fs.readFile(filePath);
    const data = await pdfParse(buffer);
    return {
      text: String(data.text || '').trim(),
      method: 'pdf-parse',
      pages: data.numpages || 1,
    };
  }

  if (
    ext === '.docx' ||
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    const result = await mammoth.extractRawText({ path: filePath });
    return {
      text: String(result.value || '').trim(),
      method: 'mammoth',
    };
  }

  if (ext === '.doc' || mimeType === 'application/msword') {
    try {
      const result = await mammoth.extractRawText({ path: filePath });
      if (result.value && result.value.trim().length > 20) {
        return { text: result.value.trim(), method: 'mammoth' };
      }
    } catch {
      // Fall back to safe printable text scan for legacy binary .doc files
    }
    const buf = await fs.readFile(filePath);
    const ascii = buf
      .toString('latin1')
      .replace(/[^\x20-\x7E\r\n\t]/g, ' ')
      .replace(/\s{3,}/g, ' ')
      .trim();
    return { text: ascii.slice(0, 20000), method: 'text' };
  }

  if (ext === '.txt' || mimeType === 'text/plain') {
    const content = await fs.readFile(filePath, 'utf8');
    return { text: content.trim(), method: 'text' };
  }

  return { text: '', method: 'none' };
}
