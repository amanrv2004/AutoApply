import { google } from 'googleapis';
import { env, isGmailConfigured } from '../config/env.js';
import { GmailAccount, Application, HrMessage, User } from '../models/index.js';
import { encryptToken, decryptToken, signOAuthState, verifyOAuthState } from '../utils/crypto.js';
import { buildMimeMessage } from '../utils/mime.js';
import { badRequest, serviceUnavailable } from '../utils/errors.js';

// Minimum necessary scopes for sending emails, viewing connected email, and syncing HR replies
export const GMAIL_READ_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';
export const GMAIL_SCOPES = [
  'https://www.googleapis.com/auth/gmail.send',
  GMAIL_READ_SCOPE,
  'https://www.googleapis.com/auth/userinfo.email',
  'openid',
];

export function hasGmailReadScope(account) {
  if (!account || !Array.isArray(account.scopes)) return false;
  return account.scopes.some(
    (s) => s === GMAIL_READ_SCOPE || s === 'https://mail.google.com/'
  );
}

const MAX_ATTACHMENT_BYTES = 18 * 1024 * 1024; // Gmail 25MB total message limit minus MIME/base64 overhead

export function ensureGmailConfigured() {
  if (!isGmailConfigured()) {
    throw serviceUnavailable(
      'Gmail OAuth 2.0 is not configured yet. Add GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_REDIRECT_URI to your backend .env file.',
      'GMAIL_NOT_CONFIGURED',
      {
        requiredEnvVars: [
          'GOOGLE_CLIENT_ID',
          'GOOGLE_CLIENT_SECRET',
          'GOOGLE_REDIRECT_URI',
        ],
        redirectUri: env.googleRedirectUri,
        setupSteps: [
          'Open Google Cloud Console and create/select a project.',
          'Enable the Gmail API under APIs & Services → Library.',
          'Configure the OAuth consent screen (External, add your Gmail as a test user).',
          `Create an OAuth 2.0 Client ID (Web application) with Authorized redirect URI: ${env.googleRedirectUri}`,
          'Copy Client ID and Client Secret into backend/.env and restart the server.',
        ],
      }
    );
  }
}

export function createOAuthClient() {
  ensureGmailConfigured();
  return new google.auth.OAuth2(
    env.googleClientId,
    env.googleClientSecret,
    env.googleRedirectUri
  );
}

export function buildGmailAuthUrl(userId) {
  const oauth2Client = createOAuthClient();
  const state = signOAuthState({
    userId: String(userId),
    exp: Date.now() + 10 * 60 * 1000,
  });

  return oauth2Client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: GMAIL_SCOPES,
    state,
    include_granted_scopes: true,
  });
}

export async function handleGmailOAuthCallback({ code, state }) {
  const verified = verifyOAuthState(state);
  if (!verified || !verified.userId) {
    throw badRequest('Invalid or expired OAuth state parameter.', 'INVALID_OAUTH_STATE');
  }

  const oauth2Client = createOAuthClient();
  const { tokens } = await oauth2Client.getToken(code);
  if (!tokens?.access_token) {
    throw badRequest('Google did not return an access token.', 'OAUTH_TOKEN_MISSING');
  }

  oauth2Client.setCredentials(tokens);

  const oauth2 = google.oauth2({ version: 'v2', auth: oauth2Client });
  const { data: userInfo } = await oauth2.userinfo.get();
  const gmailAddress = String(userInfo?.email || '').trim().toLowerCase();
  if (!gmailAddress) {
    throw badRequest('Could not determine the connected Gmail address.', 'GMAIL_EMAIL_MISSING');
  }

  const existing = await GmailAccount.findOne({ userId: verified.userId });
  const refreshToSave = tokens.refresh_token
    ? encryptToken(tokens.refresh_token)
    : existing?.encryptedRefreshToken || '';

  const account = await GmailAccount.findOneAndUpdate(
    { userId: verified.userId },
    {
      userId: verified.userId,
      gmailAddress,
      displayName: userInfo?.name || '',
      encryptedAccessToken: encryptToken(tokens.access_token),
      encryptedRefreshToken: refreshToSave,
      tokenExpiry: tokens.expiry_date ? new Date(tokens.expiry_date) : null,
      scopes: tokens.scope ? String(tokens.scope).split(' ') : GMAIL_SCOPES,
      connectedAt: new Date(),
    },
    { upsert: true, new: true }
  );

  return { account, userId: verified.userId };
}

async function getAuthenticatedGmailClient(account) {
  const oauth2Client = createOAuthClient();
  const accessToken = decryptToken(account.encryptedAccessToken);
  const refreshToken = account.encryptedRefreshToken
    ? decryptToken(account.encryptedRefreshToken)
    : undefined;

  oauth2Client.setCredentials({
    access_token: accessToken,
    refresh_token: refreshToken,
    expiry_date: account.tokenExpiry ? account.tokenExpiry.getTime() : undefined,
  });

  oauth2Client.on('tokens', async (newTokens) => {
    try {
      const update = {};
      if (newTokens.access_token) {
        update.encryptedAccessToken = encryptToken(newTokens.access_token);
      }
      if (newTokens.refresh_token) {
        update.encryptedRefreshToken = encryptToken(newTokens.refresh_token);
      }
      if (newTokens.expiry_date) {
        update.tokenExpiry = new Date(newTokens.expiry_date);
      }
      if (Object.keys(update).length > 0) {
        await GmailAccount.updateOne({ _id: account._id }, { $set: update });
      }
    } catch (err) {
      console.warn('[Gmail] Failed to persist refreshed token:', err?.message);
    }
  });

  // Explicitly refresh if expired or within 60s of expiry
  const isExpired =
    account.tokenExpiry && account.tokenExpiry.getTime() - Date.now() < 60_000;
  if (isExpired && refreshToken) {
    const refreshed = await oauth2Client.refreshAccessToken();
    const creds = refreshed.credentials;
    if (creds.access_token) {
      account.encryptedAccessToken = encryptToken(creds.access_token);
      account.tokenExpiry = creds.expiry_date ? new Date(creds.expiry_date) : null;
      await account.save();
    }
  }

  return google.gmail({ version: 'v1', auth: oauth2Client });
}

export async function sendApplicationViaGmail({
  userId,
  to,
  subject,
  bodyText,
  resumeDoc,
  attachResume = true,
}) {
  ensureGmailConfigured();

  const account = await GmailAccount.findOne({ userId });
  if (!account) {
    throw badRequest(
      'No Gmail account is connected. Please connect your Gmail account in Gmail Integration settings first.',
      'GMAIL_NOT_CONNECTED'
    );
  }

  let attachment = null;
  if (attachResume && resumeDoc) {
    const buffer = resumeDoc.fileData;
    if (!buffer || buffer.length === 0) {
      throw badRequest(
        `Original resume file (${resumeDoc.originalFilename}) is missing in the database. Please re-upload it.`,
        'ATTACHMENT_MISSING'
      );
    }
    if (buffer.length > MAX_ATTACHMENT_BYTES) {
      throw badRequest(
        'Resume attachment exceeds Gmail size limit (18 MB max file size).',
        'ATTACHMENT_TOO_LARGE'
      );
    }
    attachment = {
      filename: resumeDoc.originalFilename,
      mimeType: resumeDoc.mimeType || 'application/pdf',
      buffer,
    };
  }

  const gmail = await getAuthenticatedGmailClient(account);
  const raw = buildMimeMessage({
    from: account.gmailAddress,
    to,
    subject,
    bodyText,
    attachment,
  });

  try {
    const response = await gmail.users.messages.send({
      userId: 'me',
      requestBody: { raw },
    });

    const data = response?.data || {};
    if (!data.id) {
      throw new Error('Gmail API did not return a message ID confirming delivery.');
    }

    return {
      messageId: data.id,
      threadId: data.threadId || null,
      from: account.gmailAddress,
    };
  } catch (err) {
    const apiErr = err?.response?.data?.error;
    const msg =
      apiErr?.message || err?.message || 'Unknown Gmail API delivery error.';
    const status = err?.response?.status;
    if (status === 401 || /invalid_grant|token/i.test(msg)) {
      throw badRequest(
        `Gmail authorization expired or was revoked (${msg}). Please reconnect Gmail in Gmail Integration settings.`,
        'GMAIL_AUTH_FAILED'
      );
    }
    if (status === 429 || /rateLimit|quota/i.test(msg)) {
      throw badRequest(
        `Gmail sending limit reached (${msg}). Please wait and retry.`,
        'GMAIL_QUOTA_EXCEEDED'
      );
    }
    throw badRequest(`Gmail API failed to send email: ${msg}`, 'GMAIL_SEND_FAILED');
  }
}

function decodeBase64Url(data = '') {
  if (!data) return '';
  return Buffer.from(data.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
}

function stripHtmlTags(html = '') {
  return String(html)
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#39;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function extractBodyFromPayload(payload) {
  if (!payload) return '';
  if (payload.mimeType === 'text/plain' && payload.body?.data) {
    return decodeBase64Url(payload.body.data).trim();
  }
  if (Array.isArray(payload.parts)) {
    // Prefer text/plain recursively
    for (const part of payload.parts) {
      if (part.mimeType === 'text/plain' && part.body?.data) {
        return decodeBase64Url(part.body.data).trim();
      }
    }
    for (const part of payload.parts) {
      const nested = extractBodyFromPayload(part);
      if (nested) return nested;
    }
    // Fallback to text/html stripped
    for (const part of payload.parts) {
      if (part.mimeType === 'text/html' && part.body?.data) {
        return stripHtmlTags(decodeBase64Url(part.body.data));
      }
    }
  }
  if (payload.mimeType === 'text/html' && payload.body?.data) {
    return stripHtmlTags(decodeBase64Url(payload.body.data));
  }
  if (payload.body?.data) {
    return decodeBase64Url(payload.body.data).trim();
  }
  return '';
}

function parseAddressHeader(raw = '') {
  const str = String(raw || '').trim();
  const match = str.match(/^(?:"?([^"]*?)"?\s*)?<([^>]+)>$/);
  if (match) {
    return {
      name: (match[1] || '').trim(),
      email: (match[2] || '').trim().toLowerCase(),
    };
  }
  const emailOnly = str.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
  return {
    name: '',
    email: emailOnly ? emailOnly[0].toLowerCase() : str.toLowerCase(),
  };
}

function getHeader(headers = [], name = '') {
  const target = name.toLowerCase();
  const found = headers.find((h) => String(h.name || '').toLowerCase() === target);
  return found ? String(found.value || '') : '';
}

/**
 * Sync inbound emails strictly from:
 *  - User's explicitly added tracked HR email addresses
 *  - Recipient email addresses of user's sent applications
 *  - Matching Gmail thread IDs of sent applications
 * Never downloads unrelated personal mail.
 */
export async function syncHrRepliesFromGmail(userId, options = {}) {
  const { onlyEmail = '' } = options || {};
  ensureGmailConfigured();

  const account = await GmailAccount.findOne({ userId });
  if (!account) {
    throw badRequest(
      'No Gmail account is connected. Connect your Gmail account first.',
      'GMAIL_NOT_CONNECTED'
    );
  }
  if (!hasGmailReadScope(account)) {
    throw badRequest(
      'Your current Gmail connection only has send permission. Click "Reconnect Gmail" to grant read-only access for HR replies.',
      'GMAIL_READ_SCOPE_MISSING'
    );
  }

  const [user, apps] = await Promise.all([
    User.findById(userId).select('trackedEmails'),
    Application.find({ userId }).select(
      '_id recipientEmail gmailThreadId emailStatus responseStatus'
    ),
  ]);

  const trackedSet = new Set(
    (user?.trackedEmails || []).map((t) => String(t.email || '').trim().toLowerCase()).filter(Boolean)
  );
  const appEmailMap = new Map();
  const threadMap = new Map();

  for (const app of apps) {
    const email = String(app.recipientEmail || '').trim().toLowerCase();
    if (email) {
      if (!appEmailMap.has(email)) appEmailMap.set(email, []);
      appEmailMap.get(email).push(app);
    }
    if (app.gmailThreadId) {
      threadMap.set(app.gmailThreadId, app);
    }
  }

  const normalizedOnly = String(onlyEmail || '').trim().toLowerCase();
  const allWatchedEmails = normalizedOnly
    ? [normalizedOnly]
    : [...new Set([...trackedSet, ...appEmailMap.keys()])].filter(
        (e) => e && (e !== account.gmailAddress || trackedSet.has(e))
      );

  if (allWatchedEmails.length === 0 && threadMap.size === 0) {
    return {
      syncedCount: 0,
      newMessages: 0,
      watchedEmailsCount: 0,
      updatedApplications: 0,
    };
  }

  const gmail = await getAuthenticatedGmailClient(account);
  const messageIds = new Set();

  try {
    // Query Gmail with in:anywhere so emails in Inbox, Updates, Promotions, All Mail, or Spam are included
    for (let i = 0; i < allWatchedEmails.length; i += 20) {
      const chunk = allWatchedEmails.slice(i, i + 20);
      const q = `in:anywhere (${chunk.map((e) => `from:${e}`).join(' OR ')})`;
      const listRes = await gmail.users.messages.list({
        userId: 'me',
        q,
        maxResults: normalizedOnly ? 50 : 100,
        includeSpamTrash: true,
      });
      for (const m of listRes?.data?.messages || []) {
        if (m.id) messageIds.add(m.id);
      }
    }

    // Also pull messages from tracked application threads (in case HR replies from a different alias)
    if (!normalizedOnly) {
      const threadIds = [...threadMap.keys()].slice(0, 30);
      for (const threadId of threadIds) {
        try {
          const tRes = await gmail.users.threads.get({
            userId: 'me',
            id: threadId,
            format: 'minimal',
          });
          for (const m of tRes?.data?.messages || []) {
            if (m.id) messageIds.add(m.id);
          }
        } catch {
          // Ignore deleted/missing threads cleanly
        }
      }
    }
  } catch (err) {
    const apiErr = err?.response?.data?.error;
    const msg = apiErr?.message || err?.message || 'Gmail sync failed.';
    const status = err?.response?.status;
    if (status === 403 || /insufficient/i.test(msg)) {
      throw badRequest(
        'Gmail read permission is missing. Reconnect Gmail to allow reading HR replies.',
        'GMAIL_READ_SCOPE_MISSING'
      );
    }
    throw badRequest(`Gmail API sync failed: ${msg}`, 'GMAIL_SYNC_FAILED');
  }

  let newMessages = 0;
  let updatedApplications = 0;
  const idsToFetch = [...messageIds].slice(0, 150);

  for (const msgId of idsToFetch) {
    const existing = await HrMessage.findOne({ userId, gmailMessageId: msgId }).select('_id');
    if (existing) continue;

    let msgRes;
    try {
      msgRes = await gmail.users.messages.get({
        userId: 'me',
        id: msgId,
        format: 'full',
      });
    } catch {
      continue;
    }

    const msgData = msgRes?.data;
    if (!msgData) continue;

    const headers = msgData.payload?.headers || [];
    const fromParsed = parseAddressHeader(getHeader(headers, 'From'));
    const toParsed = parseAddressHeader(getHeader(headers, 'To'));

    // Skip our own outgoing sent messages unless the user explicitly tracked their own email
    if (fromParsed.email === account.gmailAddress && !trackedSet.has(fromParsed.email)) continue;

    const subject = getHeader(headers, 'Subject') || '(No subject)';
    const dateRaw = getHeader(headers, 'Date');
    const receivedAt = msgData.internalDate
      ? new Date(Number(msgData.internalDate))
      : dateRaw
      ? new Date(dateRaw)
      : new Date();
    const bodyText = (extractBodyFromPayload(msgData.payload) || msgData.snippet || '').slice(
      0,
      20000
    );

    const threadMatch = msgData.threadId ? threadMap.get(msgData.threadId) : null;
    const senderApps = appEmailMap.get(fromParsed.email) || [];
    const linkedApp = threadMatch || senderApps[0] || null;
    const matchedBy = trackedSet.has(fromParsed.email)
      ? 'tracked'
      : threadMatch
      ? 'thread'
      : 'application';

    try {
      await HrMessage.create({
        userId,
        gmailMessageId: msgId,
        gmailThreadId: msgData.threadId || '',
        applicationId: linkedApp?._id || null,
        fromEmail: fromParsed.email,
        fromName: fromParsed.name,
        toEmail: toParsed.email,
        subject,
        snippet: msgData.snippet || bodyText.slice(0, 180),
        bodyText,
        receivedAt: Number.isNaN(receivedAt.getTime()) ? new Date() : receivedAt,
        isRead: false,
        matchedBy,
        syncedAt: new Date(),
      });
      newMessages += 1;
    } catch (dupErr) {
      if (dupErr?.code !== 11000) throw dupErr;
      continue;
    }

    if (
      linkedApp &&
      ['Sent', 'Follow-up Required'].includes(linkedApp.emailStatus)
    ) {
      await Application.updateOne(
        { _id: linkedApp._id },
        {
          $set: {
            emailStatus: 'Response Received',
            responseStatus: 'Response Received',
          },
        }
      );
      updatedApplications += 1;
    }
  }

  return {
    syncedCount: idsToFetch.length,
    newMessages,
    watchedEmailsCount: allWatchedEmails.length,
    updatedApplications,
  };
}

export async function disconnectGmailAccount(userId) {
  const account = await GmailAccount.findOne({ userId });
  if (!account) return false;

  // Attempt best-effort token revocation with Google
  try {
    if (isGmailConfigured()) {
      const oauth2Client = createOAuthClient();
      const token = account.encryptedRefreshToken
        ? decryptToken(account.encryptedRefreshToken)
        : decryptToken(account.encryptedAccessToken);
      if (token) {
        await oauth2Client.revokeToken(token).catch(() => {});
      }
    }
  } catch {
    // Always remove local record even if remote revoke fails
  }

  await GmailAccount.deleteOne({ userId });
  return true;
}
