import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { User, EmailTemplate, GmailAccount, Resume, Application } from '../models/index.js';
import { signAuthToken, setAuthCookie, clearAuthCookie } from '../middleware/auth.js';
import { badRequest, conflict, unauthorized } from '../utils/errors.js';
import { sanitizeUrl } from '../utils/sanitize.js';
import { logAudit } from '../services/auditService.js';

const DEFAULT_TEMPLATES = [
  {
    name: 'Standard Professional Application',
    tone: 'professional',
    isDefault: true,
    subjectTemplate: 'Application for [Job Title] – [Candidate Name]',
    bodyTemplate: `Dear [Recruiter Name / Hiring Team],

I hope you are doing well.

I am writing to express my interest in the [Job Title] position at [Company Name].

I am a [Candidate Background] with knowledge and practical experience in [Relevant Technical Skills].

During my internship and project work, I have worked on [Relevant Experience and Projects].

My experience with [Relevant JD Skills] aligns with the requirements of this position, and I would welcome the opportunity to contribute to your team.

Please find my resume attached for your consideration.

Thank you for your time. I look forward to hearing from you.

Best regards,
[Candidate Name]
LinkedIn: [LinkedIn]
GitHub: [GitHub]`,
  },
  {
    name: 'Concise Direct Application',
    tone: 'concise',
    isDefault: false,
    subjectTemplate: 'Application: [Job Title] at [Company Name] – [Candidate Name]',
    bodyTemplate: `Dear [Recruiter Name / Hiring Team],

I am applying for the [Job Title] role at [Company Name]. My background includes hands-on experience in [Relevant Technical Skills], demonstrated through [Relevant Experience and Projects].

I would value the opportunity to discuss how my skills can support your team. My resume is attached for your review.

Best regards,
[Candidate Name]
LinkedIn: [LinkedIn]
GitHub: [GitHub]`,
  },
];

export async function register(req, res) {
  const { name, email, password } = req.body;
  const normalizedEmail = email.toLowerCase();

  const existing = await User.findOne({ email: normalizedEmail });
  if (existing) {
    throw conflict('An account with this email already exists.', 'EMAIL_EXISTS');
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const user = await User.create({
    name,
    email: normalizedEmail,
    passwordHash,
  });

  // Seed helpful starter email templates for the new user
  await EmailTemplate.insertMany(
    DEFAULT_TEMPLATES.map((t) => ({ ...t, userId: user._id }))
  ).catch(() => {});

  const token = signAuthToken(user._id);
  setAuthCookie(res, token);

  await logAudit({
    userId: user._id,
    action: 'auth.register',
    resourceType: 'User',
    resourceId: user._id,
    status: 'success',
    req,
  });

  res.status(201).json({
    token,
    user: user.toSafeObject(),
  });
}

export async function login(req, res) {
  const { email, password } = req.body;
  const normalizedEmail = email.toLowerCase();

  const user = await User.findOne({ email: normalizedEmail }).select('+passwordHash');
  if (!user) {
    throw unauthorized('Invalid email or password.', 'INVALID_CREDENTIALS');
  }

  const match = await bcrypt.compare(password, user.passwordHash);
  if (!match) {
    await logAudit({
      userId: user._id,
      action: 'auth.login',
      resourceType: 'User',
      resourceId: user._id,
      status: 'failure',
      req,
    });
    throw unauthorized('Invalid email or password.', 'INVALID_CREDENTIALS');
  }

  const token = signAuthToken(user._id);
  setAuthCookie(res, token);

  await logAudit({
    userId: user._id,
    action: 'auth.login',
    resourceType: 'User',
    resourceId: user._id,
    status: 'success',
    req,
  });

  res.json({
    token,
    user: user.toSafeObject(),
  });
}

export async function logout(req, res) {
  clearAuthCookie(res);
  if (req.userId) {
    await logAudit({
      userId: req.userId,
      action: 'auth.logout',
      resourceType: 'User',
      resourceId: req.userId,
      status: 'success',
      req,
    });
  }
  res.json({ success: true, message: 'Signed out successfully.' });
}

export async function me(req, res) {
  const [gmail, defaultResume, applicationCount] = await Promise.all([
    GmailAccount.findOne({ userId: req.userId }).select('gmailAddress displayName connectedAt'),
    Resume.findOne({ userId: req.userId, isDefault: true }).select('originalFilename fileSize createdAt'),
    Application.countDocuments({ userId: req.userId }),
  ]);

  res.json({
    user: req.user.toSafeObject(),
    gmail: gmail
      ? {
          connected: true,
          gmailAddress: gmail.gmailAddress,
          displayName: gmail.displayName,
          connectedAt: gmail.connectedAt,
        }
      : { connected: false },
    defaultResume: defaultResume || null,
    applicationCount,
  });
}

export async function updateProfile(req, res) {
  const updates = {};
  if (req.body.name !== undefined) updates.name = req.body.name;
  if (req.body.phone !== undefined) updates.phone = req.body.phone;
  if (req.body.linkedin !== undefined) updates.linkedin = req.body.linkedin ? sanitizeUrl(req.body.linkedin) || req.body.linkedin : '';
  if (req.body.github !== undefined) updates.github = req.body.github ? sanitizeUrl(req.body.github) || req.body.github : '';
  if (req.body.portfolio !== undefined) updates.portfolio = req.body.portfolio ? sanitizeUrl(req.body.portfolio) || req.body.portfolio : '';
  if (req.body.profileSummary !== undefined) updates.profileSummary = req.body.profileSummary;
  if (Array.isArray(req.body.skills)) {
    const seen = new Set();
    const cleaned = [];
    for (const raw of req.body.skills) {
      const s = String(raw || '').trim();
      if (!s) continue;
      const key = s.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      cleaned.push(s.slice(0, 80));
    }
    updates.skills = cleaned.slice(0, 200);
  }

  if (req.body.preferences) {
    if (req.body.preferences.defaultTone) {
      updates['preferences.defaultTone'] = req.body.preferences.defaultTone;
    }
    if (req.body.preferences.theme) {
      updates['preferences.theme'] = req.body.preferences.theme;
    }
    if (req.body.preferences.aiConsentGivenAt !== undefined) {
      updates['preferences.aiConsentGivenAt'] = req.body.preferences.aiConsentGivenAt
        ? new Date(req.body.preferences.aiConsentGivenAt)
        : null;
    }
  }

  const user = await User.findByIdAndUpdate(req.userId, { $set: updates }, { new: true });
  await logAudit({
    userId: req.userId,
    action: 'profile.update',
    resourceType: 'User',
    resourceId: req.userId,
    status: 'success',
    req,
  });

  res.json({ user: user.toSafeObject() });
}

export async function forgotPassword(req, res) {
  const { email } = req.body;
  const user = await User.findOne({ email: email.toLowerCase() });
  if (user) {
    const rawToken = crypto.randomBytes(24).toString('hex');
    const hash = crypto.createHash('sha256').update(rawToken).digest('hex');
    await User.updateOne(
      { _id: user._id },
      {
        $set: {
          passwordResetTokenHash: hash,
          passwordResetExpiresAt: new Date(Date.now() + 60 * 60 * 1000),
        },
      }
    );
    await logAudit({
      userId: user._id,
      action: 'auth.forgot_password',
      resourceType: 'User',
      resourceId: user._id,
      status: 'info',
      req,
    });
  }

  // Always return neutral confirmation to prevent account enumeration
  res.json({
    success: true,
    message:
      'If an account exists for that email address, a password reset request has been recorded. Configure an outbound system mailer (SMTP) in production to deliver reset links automatically.',
  });
}

export async function changePassword(req, res) {
  const { currentPassword, newPassword } = req.body || {};
  if (!currentPassword || !newPassword || String(newPassword).length < 8) {
    throw badRequest('Provide current password and a new password of at least 8 characters.');
  }
  const user = await User.findById(req.userId).select('+passwordHash');
  const ok = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!ok) throw unauthorized('Current password is incorrect.');
  user.passwordHash = await bcrypt.hash(newPassword, 12);
  await user.save();
  res.json({ success: true, message: 'Password updated successfully.' });
}
