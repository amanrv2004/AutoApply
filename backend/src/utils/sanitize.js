/**
 * Recursively strip MongoDB operator keys ($..., keys with dots) from request objects.
 */
export function stripMongoOperators(input) {
  if (!input || typeof input !== 'object') return input;
  if (Array.isArray(input)) return input.map(stripMongoOperators);
  const clean = {};
  for (const [key, value] of Object.entries(input)) {
    if (key.startsWith('$') || key.includes('.')) continue;
    clean[key] = stripMongoOperators(value);
  }
  return clean;
}

export function sanitizeUntrustedText(text = '', maxLength = 25000) {
  if (!text) return '';
  return String(text)
    .replace(/\u0000/g, '')
    .trim()
    .slice(0, maxLength);
}

export function sanitizeUrl(value = '') {
  if (!value) return '';
  const trimmed = String(value).trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

export function escapeRegex(str = '') {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
