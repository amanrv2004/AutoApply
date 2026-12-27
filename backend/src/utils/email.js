const EMAIL_REGEX = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const STRICT_EMAIL_REGEX = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

const IGNORED_DOMAINS = new Set([
  'example.com',
  'sentry.io',
  'wixpress.com',
  'googleusercontent.com',
]);

export function isValidEmail(value) {
  if (!value || typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (trimmed.length > 254 || trimmed.includes('..')) return false;
  return STRICT_EMAIL_REGEX.test(trimmed);
}

export function extractEmailsFromText(text = '') {
  if (!text) return [];
  const matches = text.match(EMAIL_REGEX) || [];
  const seen = new Set();
  const results = [];
  for (const raw of matches) {
    const email = raw.trim().replace(/[.,;:!?)]+$/, '').toLowerCase();
    if (!isValidEmail(email) || seen.has(email)) continue;
    const domain = email.split('@')[1];
    if (IGNORED_DOMAINS.has(domain)) continue;
    if (/\.(png|jpg|jpeg|webp|svg|gif)$/i.test(email)) continue;
    seen.add(email);
    results.push(email);
  }
  return results;
}

export function detectApplicationPortal(text = '') {
  if (!text) return { isPortalOnly: false, portalUrls: [] };
  const urlMatches =
    text.match(/https?:\/\/[^\s)>"']+/gi) || [];
  const portalHints = /(greenhouse\.io|lever\.co|workday|ashbyhq|myworkdayjobs|smartrecruiters|icims|taleo|bamboohr|jobvite|apply\.|careers\.|\/apply|\/careers|forms\.gle|docs\.google\.com\/forms)/i;
  const portalUrls = [...new Set(urlMatches.filter((u) => portalHints.test(u)))];
  const emails = extractEmailsFromText(text);
  const mentionsPortal = /(apply (online|via|through|at) (our )?(career|job|application)? ?portal|submit your application (online|on our website|via the link))/i.test(text);
  return {
    isPortalOnly: (portalUrls.length > 0 || mentionsPortal) && emails.length === 0,
    portalUrls,
  };
}
