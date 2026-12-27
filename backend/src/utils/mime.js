/**
 * Sanitize header values to prevent CRLF header injection.
 */
function sanitizeHeader(value = '') {
  return String(value).replace(/[\r\n]+/g, ' ').trim();
}

function encodeHeaderUtf8(value = '') {
  const clean = sanitizeHeader(value);
  if (/^[\x20-\x7E]*$/.test(clean)) return clean;
  return `=?UTF-8?B?${Buffer.from(clean, 'utf8').toString('base64')}?=`;
}

function wrapBase64(b64) {
  return b64.match(/.{1,76}/g)?.join('\r\n') || '';
}

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function plainTextToHtml(text = '') {
  const paragraphs = String(text)
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 12px 0;line-height:1.6;">${escapeHtml(p).replace(/\n/g, '<br/>')}</p>`)
    .join('');
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#111827;">${paragraphs}</div>`;
}

/**
 * Build an RFC 2822 MIME message encoded as base64url for Gmail API users.messages.send
 */
export function buildMimeMessage({
  from,
  to,
  subject,
  bodyText,
  bodyHtml,
  attachment,
}) {
  const safeFrom = sanitizeHeader(from);
  const safeTo = sanitizeHeader(to);
  const safeSubject = encodeHeaderUtf8(subject);
  const html = bodyHtml || plainTextToHtml(bodyText);
  const text = String(bodyText || '');

  const altBoundary = `=_alt_${Date.now()}_${Math.random().toString(16).slice(2)}`;
  const mixedBoundary = `=_mix_${Date.now()}_${Math.random().toString(16).slice(2)}`;

  const headers = [];
  if (safeFrom) headers.push(`From: ${safeFrom}`);
  headers.push(`To: ${safeTo}`);
  headers.push(`Subject: ${safeSubject}`);
  headers.push('MIME-Version: 1.0');

  const alternativePart = [
    `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
    '',
    `--${altBoundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    wrapBase64(Buffer.from(text, 'utf8').toString('base64')),
    '',
    `--${altBoundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    wrapBase64(Buffer.from(html, 'utf8').toString('base64')),
    '',
    `--${altBoundary}--`,
  ].join('\r\n');

  let rawMessage;

  if (attachment && attachment.buffer) {
    const safeFilename = sanitizeHeader(attachment.filename || 'resume.pdf').replace(/"/g, '');
    const mimeType = sanitizeHeader(attachment.mimeType || 'application/pdf');
    const encodedFilename = encodeHeaderUtf8(safeFilename);
    rawMessage = [
      ...headers,
      `Content-Type: multipart/mixed; boundary="${mixedBoundary}"`,
      '',
      `--${mixedBoundary}`,
      alternativePart,
      '',
      `--${mixedBoundary}`,
      `Content-Type: ${mimeType}; name="${encodedFilename}"`,
      'Content-Transfer-Encoding: base64',
      `Content-Disposition: attachment; filename="${encodedFilename}"`,
      '',
      wrapBase64(attachment.buffer.toString('base64')),
      '',
      `--${mixedBoundary}--`,
    ].join('\r\n');
  } else {
    rawMessage = [...headers, alternativePart].join('\r\n');
  }

  return Buffer.from(rawMessage, 'utf8').toString('base64url');
}
