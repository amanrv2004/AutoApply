import { env, isGmailConfigured } from '../config/env.js';
import { GmailAccount } from '../models/index.js';
import {
  buildGmailAuthUrl,
  handleGmailOAuthCallback,
  disconnectGmailAccount,
  hasGmailReadScope,
  GMAIL_SCOPES,
} from '../services/gmailService.js';
import { logAudit } from '../services/auditService.js';

export async function connectGmail(req, res) {
  const authUrl = buildGmailAuthUrl(req.userId);
  await logAudit({
    userId: req.userId,
    action: 'gmail.connect_initiated',
    resourceType: 'GmailAccount',
    status: 'info',
    req,
  });
  res.json({ authUrl });
}

export async function gmailCallback(req, res) {
  const { code, state, error } = req.query;
  const redirectBase = `${env.frontendUrl.replace(/\/$/, '')}/gmail`;

  if (error) {
    return res.redirect(`${redirectBase}?error=${encodeURIComponent(String(error))}`);
  }
  if (!code || !state) {
    return res.redirect(`${redirectBase}?error=missing_oauth_parameters`);
  }

  try {
    const { account, userId } = await handleGmailOAuthCallback({
      code: String(code),
      state: String(state),
    });

    await logAudit({
      userId,
      action: 'gmail.connected',
      resourceType: 'GmailAccount',
      resourceId: account._id,
      status: 'success',
      req,
      metadata: { gmailAddress: account.gmailAddress },
    });

    return res.redirect(`${redirectBase}?connected=true`);
  } catch (err) {
    console.error('[Gmail OAuth Callback Error]', err?.message || err);
    return res.redirect(
      `${redirectBase}?error=${encodeURIComponent(err?.message || 'oauth_failed')}`
    );
  }
}

export async function gmailStatus(req, res) {
  const configured = isGmailConfigured();
  const account = await GmailAccount.findOne({ userId: req.userId }).select(
    'gmailAddress displayName connectedAt tokenExpiry scopes'
  );

  res.json({
    configured,
    requiredEnvVars: configured
      ? []
      : ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REDIRECT_URI'],
    redirectUri: env.googleRedirectUri,
    requestedScopes: GMAIL_SCOPES,
    connected: Boolean(account),
    hasReadScope: hasGmailReadScope(account),
    account: account
      ? {
          gmailAddress: account.gmailAddress,
          displayName: account.displayName,
          connectedAt: account.connectedAt,
          tokenExpiry: account.tokenExpiry,
          scopes: account.scopes,
        }
      : null,
  });
}

export async function disconnectGmail(req, res) {
  const removed = await disconnectGmailAccount(req.userId);
  await logAudit({
    userId: req.userId,
    action: 'gmail.disconnect',
    resourceType: 'GmailAccount',
    status: 'success',
    req,
    metadata: { removed },
  });
  res.json({
    success: true,
    message: removed
      ? 'Gmail account disconnected and stored tokens removed.'
      : 'No Gmail account was connected.',
  });
}
