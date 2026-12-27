import { HrMessage, User, GmailAccount, Application } from '../models/index.js';
import { badRequest, notFound } from '../utils/errors.js';
import { isValidEmail } from '../utils/email.js';
import { escapeRegex } from '../utils/sanitize.js';
import { syncHrRepliesFromGmail, hasGmailReadScope } from '../services/gmailService.js';
import { logAudit } from '../services/auditService.js';

export async function listInboxMessages(req, res) {
  const { email = '', search = '', applicationId = '', unreadOnly = '' } = req.query;

  const filter = { userId: req.userId };
  if (email && String(email).trim()) {
    filter.fromEmail = String(email).trim().toLowerCase();
  }
  if (applicationId && String(applicationId).trim()) {
    filter.applicationId = String(applicationId).trim();
  }
  if (unreadOnly === 'true') {
    filter.isRead = false;
  }
  if (search && String(search).trim()) {
    const rx = new RegExp(escapeRegex(String(search).trim()), 'i');
    filter.$or = [{ fromEmail: rx }, { fromName: rx }, { subject: rx }, { bodyText: rx }];
  }

  const [messages, unreadCount, gmail, user, sentApps] = await Promise.all([
    HrMessage.find(filter)
      .populate('applicationId', 'companyName jobTitle emailStatus matchScore')
      .sort({ receivedAt: -1 })
      .limit(100),
    HrMessage.countDocuments({ userId: req.userId, isRead: false }),
    GmailAccount.findOne({ userId: req.userId }).select('gmailAddress scopes connectedAt'),
    User.findById(req.userId).select('trackedEmails'),
    Application.find({ userId: req.userId, recipientEmail: { $ne: '' } }).select('recipientEmail companyName'),
  ]);

  const autoTrackedEmails = [];
  const seen = new Set();
  for (const app of sentApps) {
    const addr = String(app.recipientEmail || '').trim().toLowerCase();
    if (!addr || seen.has(addr)) continue;
    seen.add(addr);
    autoTrackedEmails.push({ email: addr, companyName: app.companyName });
  }

  const latestSynced = messages[0]?.syncedAt || null;

  res.json({
    messages,
    unreadCount,
    gmailConnected: Boolean(gmail),
    gmailAddress: gmail?.gmailAddress || null,
    hasReadScope: hasGmailReadScope(gmail),
    trackedEmails: user?.trackedEmails || [],
    autoTrackedEmails,
    lastSyncedAt: latestSynced,
  });
}

export async function syncInbox(req, res) {
  const result = await syncHrRepliesFromGmail(req.userId);
  await logAudit({
    userId: req.userId,
    action: 'inbox.sync',
    resourceType: 'HrMessage',
    status: 'success',
    req,
    metadata: result,
  });
  res.json({
    success: true,
    ...result,
    message:
      result.newMessages > 0
        ? `Found ${result.newMessages} new HR email(s)${
            result.updatedApplications > 0
              ? ` and updated ${result.updatedApplications} application(s) to Response Received.`
              : '.'
          }`
        : 'Inbox is up to date — no new HR replies found.',
  });
}

export async function markMessageRead(req, res) {
  const isRead = req.body?.isRead !== undefined ? Boolean(req.body.isRead) : true;
  const msg = await HrMessage.findOneAndUpdate(
    { _id: req.params.id, userId: req.userId },
    { $set: { isRead } },
    { new: true }
  );
  if (!msg) throw notFound('Message not found.');
  res.json({ message: msg });
}

export async function deleteInboxMessage(req, res) {
  const deleted = await HrMessage.findOneAndDelete({
    _id: req.params.id,
    userId: req.userId,
  });
  if (!deleted) throw notFound('Message not found.');

  await logAudit({
    userId: req.userId,
    action: 'inbox.message_delete',
    resourceType: 'HrMessage',
    resourceId: deleted._id,
    status: 'success',
    req,
  });

  res.json({
    success: true,
    message: 'Reply removed from AutoApply AI.',
  });
}

export async function getTrackedEmails(req, res) {
  const [user, apps] = await Promise.all([
    User.findById(req.userId).select('trackedEmails'),
    Application.find({ userId: req.userId, recipientEmail: { $ne: '' } }).select(
      'recipientEmail companyName jobTitle'
    ),
  ]);

  const seen = new Set();
  const autoTrackedEmails = [];
  for (const app of apps) {
    const email = String(app.recipientEmail || '').trim().toLowerCase();
    if (!email || seen.has(email)) continue;
    seen.add(email);
    autoTrackedEmails.push({
      email,
      companyName: app.companyName,
      jobTitle: app.jobTitle,
    });
  }

  res.json({
    trackedEmails: user?.trackedEmails || [],
    autoTrackedEmails,
  });
}

export async function addTrackedEmail(req, res) {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const label = String(req.body?.label || '').trim().slice(0, 120);

  if (!isValidEmail(email)) {
    throw badRequest('Please enter a valid HR email address.', 'INVALID_EMAIL');
  }

  const user = await User.findById(req.userId);
  if (!user) throw notFound('User not found.');

  const exists = (user.trackedEmails || []).some((t) => t.email === email);
  if (!exists) {
    user.trackedEmails.push({ email, label, addedAt: new Date() });
    await user.save();
  }

  // Immediately pull all existing emails from this sender if Gmail read access is active
  let syncedMessages = 0;
  let syncWarning = null;
  try {
    const account = await GmailAccount.findOne({ userId: req.userId });
    if (account && hasGmailReadScope(account)) {
      const syncRes = await syncHrRepliesFromGmail(req.userId, { onlyEmail: email });
      syncedMessages = syncRes.newMessages;
    } else if (account) {
      syncWarning = 'Reconnect Gmail once to grant read permission so emails from this sender can load.';
    }
  } catch (err) {
    syncWarning = err?.message || 'Could not sync immediately; click Sync replies to retry.';
  }

  await logAudit({
    userId: req.userId,
    action: 'inbox.track_email_add',
    resourceType: 'User',
    resourceId: req.userId,
    status: 'success',
    req,
    metadata: { email, label, syncedMessages },
  });

  res.status(exists ? 200 : 201).json({
    trackedEmails: user.trackedEmails,
    syncedMessages,
    syncWarning,
    message: exists
      ? `${email} is already tracked${syncedMessages > 0 ? ` — synced ${syncedMessages} new email(s).` : '.'}`
      : syncedMessages > 0
      ? `Added ${email} and loaded ${syncedMessages} email(s).`
      : `Now tracking all emails from ${email}.`,
  });
}

export async function removeTrackedEmail(req, res) {
  const email = decodeURIComponent(req.params.email || '').trim().toLowerCase();
  const user = await User.findById(req.userId);
  if (!user) throw notFound('User not found.');

  user.trackedEmails = (user.trackedEmails || []).filter((t) => t.email !== email);
  await user.save();

  res.json({
    trackedEmails: user.trackedEmails,
    message: `Stopped tracking ${email}.`,
  });
}
