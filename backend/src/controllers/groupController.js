import { Group, SharedJob, GroupMessage, User, Application, Job, Recruiter, Resume } from '../models/index.js';
import { badRequest, forbidden, notFound } from '../utils/errors.js';
import { isValidEmail } from '../utils/email.js';
import { isGeminiConfigured } from '../config/env.js';
import { escapeRegex, sanitizeUrl } from '../utils/sanitize.js';
import {
  runResumeParsingPipeline,
  runMatchingPipeline,
  runEmailGenerationPipeline,
} from '../services/aiPipelineService.js';
import { logAudit } from '../services/auditService.js';

async function linkPendingInvites(user) {
  const email = String(user.email || '').trim().toLowerCase();
  if (!email) return;
  await Group.updateMany(
    { members: { $elemMatch: { email, userId: null } } },
    {
      $set: {
        'members.$[elem].userId': user._id,
        'members.$[elem].name': user.name || '',
      },
    },
    { arrayFilters: [{ 'elem.email': email, 'elem.userId': null }] }
  ).catch(() => {});
}

function isGroupMember(group, userId, email) {
  const uid = String(userId);
  const em = String(email || '').trim().toLowerCase();
  return (group.members || []).some(
    (m) => (m.userId && String(m.userId) === uid) || m.email === em
  );
}

async function getAuthorizedGroup(groupId, user) {
  const group = await Group.findById(groupId);
  if (!group) throw notFound('Group not found.');
  if (!isGroupMember(group, user._id, user.email)) {
    throw forbidden('You are not a member of this group.');
  }
  return group;
}

function serializeGroup(group, currentUserId, jobCounts = null) {
  const isOwner = String(group.createdBy) === String(currentUserId);
  return {
    id: group._id.toString(),
    name: group.name,
    description: group.description || '',
    inviteCode: group.inviteCode,
    isOwner,
    memberCount: group.members.length,
    jobCount: jobCounts?.total ?? 0,
    appliedCount: jobCounts?.applied ?? 0,
    notAppliedCount: jobCounts?.notApplied ?? 0,
    members: group.members.map((m) => ({
      userId: m.userId ? m.userId.toString() : null,
      email: m.email,
      name: m.name || '',
      role: m.role,
      status: m.userId ? 'active' : 'pending_signup',
      joinedAt: m.joinedAt,
    })),
    createdAt: group.createdAt,
  };
}

export async function listGroups(req, res) {
  await linkPendingInvites(req.user);

  const groups = await Group.find({
    $or: [
      { createdBy: req.userId },
      { 'members.userId': req.userId },
      { 'members.email': req.user.email.toLowerCase() },
    ],
  }).sort({ createdAt: -1 });

  const groupIds = groups.map((g) => g._id);
  const countsRaw = await SharedJob.aggregate([
    { $match: { groupId: { $in: groupIds } } },
    {
      $group: {
        _id: { groupId: '$groupId', status: '$sharedStatus' },
        count: { $sum: 1 },
      },
    },
  ]);

  const countMap = new Map();
  for (const row of countsRaw) {
    const gid = String(row._id.groupId);
    const prev = countMap.get(gid) || { total: 0, applied: 0, notApplied: 0 };
    prev.total += row.count;
    if (row._id.status === 'applied') prev.applied += row.count;
    else prev.notApplied += row.count;
    countMap.set(gid, prev);
  }

  res.json({
    groups: groups.map((g) => serializeGroup(g, req.userId, countMap.get(String(g._id)))),
  });
}

export async function createGroup(req, res) {
  const name = String(req.body?.name || '').trim();
  const description = String(req.body?.description || '').trim().slice(0, 400);
  if (name.length < 2) {
    throw badRequest('Group name must be at least 2 characters.');
  }

  const group = await Group.create({
    name,
    description,
    createdBy: req.userId,
    members: [
      {
        userId: req.userId,
        email: req.user.email.toLowerCase(),
        name: req.user.name,
        role: 'owner',
        joinedAt: new Date(),
      },
    ],
  });

  await logAudit({
    userId: req.userId,
    action: 'group.create',
    resourceType: 'Group',
    resourceId: group._id,
    status: 'success',
    req,
  });

  res.status(201).json({ group: serializeGroup(group, req.userId) });
}

export async function joinGroupByCode(req, res) {
  const code = String(req.body?.inviteCode || '').trim().toUpperCase();
  if (!code) throw badRequest('Enter a group invite code.');

  const group = await Group.findOne({ inviteCode: code });
  if (!group) throw notFound('No group found with that invite code.');

  const email = req.user.email.toLowerCase();
  const existing = group.members.find(
    (m) => (m.userId && String(m.userId) === String(req.userId)) || m.email === email
  );
  if (existing) {
    if (!existing.userId) {
      existing.userId = req.userId;
      existing.name = req.user.name;
      await group.save();
    }
    return res.json({
      group: serializeGroup(group, req.userId),
      message: `You are already a member of ${group.name}.`,
    });
  }

  group.members.push({
    userId: req.userId,
    email,
    name: req.user.name,
    role: 'member',
    joinedAt: new Date(),
  });
  await group.save();

  res.json({
    group: serializeGroup(group, req.userId),
    message: `Joined ${group.name}!`,
  });
}

export async function getGroupDetail(req, res) {
  const group = await getAuthorizedGroup(req.params.groupId, req.user);
  const { status = 'all', search = '' } = req.query;

  const filter = { groupId: group._id };
  if (status === 'applied' || status === 'not_applied') {
    filter.sharedStatus = status;
  }
  if (search && String(search).trim()) {
    const rx = new RegExp(escapeRegex(String(search).trim()), 'i');
    filter.$or = [{ companyName: rx }, { jobTitle: rx }, { recipientEmail: rx }, { notes: rx }];
  }

  const jobs = await SharedJob.find(filter).sort({ createdAt: -1 }).limit(100);
  const allCounts = await SharedJob.aggregate([
    { $match: { groupId: group._id } },
    { $group: { _id: '$sharedStatus', count: { $sum: 1 } } },
  ]);
  const counts = { total: 0, applied: 0, notApplied: 0 };
  for (const r of allCounts) {
    counts.total += r.count;
    if (r._id === 'applied') counts.applied += r.count;
    else counts.notApplied += r.count;
  }

  const uid = String(req.userId);
  const serializedJobs = jobs.map((j) => {
    const myEntry = (j.appliedBy || []).find((a) => String(a.userId) === uid);
    return {
      id: j._id.toString(),
      groupId: j.groupId.toString(),
      sharedBy: j.sharedBy.toString(),
      sharedByName: j.sharedByName,
      companyName: j.companyName,
      jobTitle: j.jobTitle,
      recipientEmail: j.recipientEmail,
      recruiterName: j.recruiterName,
      jobDescription: j.jobDescription,
      jobLocation: j.jobLocation,
      employmentType: j.employmentType,
      portalUrl: j.portalUrl,
      notes: j.notes,
      sharedStatus: j.sharedStatus,
      appliedBy: (j.appliedBy || []).map((a) => ({
        userId: a.userId.toString(),
        name: a.name,
        appliedAt: a.appliedAt,
      })),
      hasCurrentUserApplied: Boolean(myEntry),
      myApplicationId: myEntry?.applicationId ? myEntry.applicationId.toString() : null,
      canDelete:
        String(j.sharedBy) === uid || String(group.createdBy) === uid,
      createdAt: j.createdAt,
    };
  });

  res.json({
    group: serializeGroup(group, req.userId, counts),
    jobs: serializedJobs,
  });
}

export async function addMember(req, res) {
  const group = await getAuthorizedGroup(req.params.groupId, req.user);
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!isValidEmail(email)) {
    throw badRequest('Please enter a valid friend email address.');
  }

  if (group.members.some((m) => m.email === email)) {
    return res.json({
      group: serializeGroup(group, req.userId),
      message: `${email} is already in this group.`,
    });
  }

  const friendUser = await User.findOne({ email }).select('_id name email');
  group.members.push({
    userId: friendUser?._id || null,
    email,
    name: friendUser?.name || '',
    role: 'member',
    joinedAt: new Date(),
  });
  await group.save();

  res.status(201).json({
    group: serializeGroup(group, req.userId),
    friendRegistered: Boolean(friendUser),
    message: friendUser
      ? `Added ${friendUser.name} (${email}) to ${group.name}!`
      : `Invited ${email} — they will automatically join when they sign up with this email (or use invite code ${group.inviteCode}).`,
  });
}

export async function removeMember(req, res) {
  const group = await getAuthorizedGroup(req.params.groupId, req.user);
  const targetEmail = decodeURIComponent(req.params.memberEmail || '').trim().toLowerCase();

  const isOwner = String(group.createdBy) === String(req.userId);
  const isSelf = targetEmail === req.user.email.toLowerCase();
  if (!isOwner && !isSelf) {
    throw forbidden('Only the group owner can remove other members.');
  }

  const target = group.members.find((m) => m.email === targetEmail);
  if (!target) throw notFound('Member not found in this group.');
  if (target.role === 'owner') {
    throw badRequest('The group owner cannot be removed. Delete the group instead.');
  }

  group.members = group.members.filter((m) => m.email !== targetEmail);
  await group.save();

  res.json({
    group: serializeGroup(group, req.userId),
    message: isSelf ? `Left ${group.name}.` : `Removed ${targetEmail} from ${group.name}.`,
  });
}

export async function deleteGroup(req, res) {
  const group = await getAuthorizedGroup(req.params.groupId, req.user);
  if (String(group.createdBy) !== String(req.userId)) {
    throw forbidden('Only the group owner can delete this group.');
  }

  await Promise.all([
    SharedJob.deleteMany({ groupId: group._id }),
    GroupMessage.deleteMany({ groupId: group._id }),
    Group.deleteOne({ _id: group._id }),
  ]);

  res.json({ success: true, message: 'Group deleted.' });
}

export async function shareJobToGroup(req, res) {
  const group = await getAuthorizedGroup(req.params.groupId, req.user);
  const {
    applicationId,
    companyName = '',
    jobTitle = '',
    recipientEmail = '',
    recruiterName = '',
    jobDescription = '',
    jobLocation = '',
    employmentType = '',
    portalUrl = '',
    notes = '',
    sharedStatus,
  } = req.body || {};

  let payload;

  if (applicationId) {
    const app = await Application.findOne({ _id: applicationId, userId: req.userId });
    if (!app) throw notFound('Application not found.');
    const jobDoc = app.jobId
      ? await Job.findOne({ _id: app.jobId, userId: req.userId })
      : null;

    const autoApplied = [
      'Sent',
      'Applied via Form',
      'Response Received',
      'Interview Scheduled',
      'Follow-up Required',
      'Rejected',
    ].includes(app.emailStatus);
    const finalStatus =
      sharedStatus === 'applied' || sharedStatus === 'not_applied'
        ? sharedStatus
        : autoApplied
        ? 'applied'
        : 'not_applied';

    payload = {
      groupId: group._id,
      sharedBy: req.userId,
      sharedByName: req.user.name,
      sourceApplicationId: app._id,
      companyName: app.companyName || jobDoc?.companyName || 'Unavailable',
      jobTitle: app.jobTitle || jobDoc?.jobTitle || 'Role',
      recipientEmail: String(app.recipientEmail || jobDoc?.hrEmail || '').trim().toLowerCase(),
      recruiterName: app.recruiterName || jobDoc?.hrName || '',
      jobDescription: (jobDoc?.jobDescription || app.shortJd || '').slice(0, 20000),
      jobLocation: jobDoc?.jobLocation && jobDoc.jobLocation !== 'Unavailable' ? jobDoc.jobLocation : '',
      employmentType:
        jobDoc?.employmentType && jobDoc.employmentType !== 'Unavailable'
          ? jobDoc.employmentType
          : '',
      portalUrl: app.portalUrl || jobDoc?.portalUrls?.[0] || '',
      notes: String(notes || '').trim(),
      sharedStatus: finalStatus,
      appliedBy: autoApplied
        ? [
            {
              userId: req.userId,
              name: req.user.name,
              applicationId: app._id,
              appliedAt: app.sentAt || new Date(),
            },
          ]
        : [],
    };
  } else {
    const cleanRole = String(jobTitle).trim();
    const cleanEmail = String(recipientEmail).trim().toLowerCase();
    if (cleanRole.length < 2) {
      throw badRequest('Job role / title is required.');
    }
    if (cleanEmail && !isValidEmail(cleanEmail)) {
      throw badRequest('Recruiter email address is invalid.');
    }
    const cleanPortal = portalUrl ? sanitizeUrl(portalUrl) : '';
    if (!cleanEmail && !cleanPortal && !String(jobDescription).trim()) {
      throw badRequest('Provide an HR email, portal URL, or job description.');
    }

    const finalStatus = sharedStatus === 'applied' ? 'applied' : 'not_applied';
    payload = {
      groupId: group._id,
      sharedBy: req.userId,
      sharedByName: req.user.name,
      sourceApplicationId: null,
      companyName: String(companyName).trim() || 'Unavailable',
      jobTitle: cleanRole,
      recipientEmail: cleanEmail,
      recruiterName: String(recruiterName).trim(),
      jobDescription: String(jobDescription).trim().slice(0, 20000),
      jobLocation: String(jobLocation).trim(),
      employmentType: String(employmentType).trim(),
      portalUrl: cleanPortal,
      notes: String(notes || '').trim(),
      sharedStatus: finalStatus,
      appliedBy:
        finalStatus === 'applied'
          ? [{ userId: req.userId, name: req.user.name, applicationId: null, appliedAt: new Date() }]
          : [],
    };
  }

  const shared = await SharedJob.create(payload);

  await logAudit({
    userId: req.userId,
    action: 'group.share_job',
    resourceType: 'SharedJob',
    resourceId: shared._id,
    status: 'success',
    req,
    metadata: { groupId: group._id.toString(), sharedStatus: shared.sharedStatus },
  });

  res.status(201).json({
    sharedJob: shared,
    message: `Shared "${shared.jobTitle}" to ${group.name}!`,
  });
}

export async function deleteSharedJob(req, res) {
  const group = await getAuthorizedGroup(req.params.groupId, req.user);
  const shared = await SharedJob.findOne({
    _id: req.params.sharedJobId,
    groupId: group._id,
  });
  if (!shared) throw notFound('Shared job not found.');

  const isOwner = String(group.createdBy) === String(req.userId);
  const isSharer = String(shared.sharedBy) === String(req.userId);
  if (!isOwner && !isSharer) {
    throw forbidden('Only the sharer or group owner can remove this job.');
  }

  await SharedJob.deleteOne({ _id: shared._id });
  res.json({ success: true, message: 'Removed shared job.' });
}

export async function applyToSharedJob(req, res) {
  const group = await getAuthorizedGroup(req.params.groupId, req.user);
  const shared = await SharedJob.findOne({
    _id: req.params.sharedJobId,
    groupId: group._id,
  });
  if (!shared) throw notFound('Shared job not found.');

  const { resumeId, markFormApplied = false } = req.body || {};

  // Handle Google Form / portal-only shared jobs cleanly (no email recipient required)
  if (!shared.recipientEmail && shared.portalUrl) {
    const defResume = resumeId
      ? await Resume.findOne({ _id: resumeId, userId: req.userId }).select('_id originalFilename')
      : await Resume.findOne({ userId: req.userId, isDefault: true }).select('_id originalFilename');

    const application = await Application.create({
      userId: req.userId,
      resumeId: defResume?._id || null,
      resumeName: defResume?.originalFilename || '',
      attachResume: false,
      companyName: shared.companyName || 'Unavailable',
      jobTitle: shared.jobTitle,
      recipientEmail: '',
      applicationChannel: 'form',
      portalUrl: shared.portalUrl,
      emailStatus: markFormApplied ? 'Applied via Form' : 'Form Pending',
      sentAt: markFormApplied ? new Date() : null,
      notes: shared.notes || '',
    });

    const alreadyRecorded = (shared.appliedBy || []).some(
      (a) => String(a.userId) === String(req.userId)
    );
    if (!alreadyRecorded) {
      shared.appliedBy.push({
        userId: req.userId,
        name: req.user.name,
        applicationId: application._id,
        appliedAt: new Date(),
      });
      await shared.save();
    }

    return res.status(201).json({
      application,
      nextRoute: `/applications/${application._id}`,
      portalUrl: shared.portalUrl,
      message: markFormApplied
        ? 'Recorded as Applied via Form!'
        : 'Form application tracked! Submit the form and mark it applied on the details page.',
    });
  }

  const resume = resumeId
    ? await Resume.findOne({ _id: resumeId, userId: req.userId })
    : await Resume.findOne({ userId: req.userId, isDefault: true });
  if (!resume) {
    throw badRequest('Please upload a resume in Resume Manager before applying.');
  }

  if (!resume.isParsedByAI && isGeminiConfigured()) {
    await runResumeParsingPipeline(resume);
  }

  const [job, recruiter] = await Promise.all([
    Job.create({
      userId: req.userId,
      companyName: shared.companyName || 'Unavailable',
      jobTitle: shared.jobTitle,
      jobDescription: shared.jobDescription || `Application for ${shared.jobTitle} (shared in group ${group.name}).`,
      jobLocation: shared.jobLocation || 'Unavailable',
      employmentType: shared.employmentType || 'Unavailable',
      hrName: shared.recruiterName || '',
      hrEmail: shared.recipientEmail || '',
      portalUrls: shared.portalUrl ? [shared.portalUrl] : [],
      isPortalOnly: Boolean(shared.portalUrl && !shared.recipientEmail),
    }),
    shared.recipientEmail
      ? Recruiter.create({
          userId: req.userId,
          recruiterName: shared.recruiterName || '',
          recruiterEmail: shared.recipientEmail,
          companyName: shared.companyName !== 'Unavailable' ? shared.companyName : '',
          detectedEmails: [
            {
              email: shared.recipientEmail,
              name: shared.recruiterName || '',
              confidence: 'high',
            },
          ],
          extractionMethod: 'manual',
          verificationStatus: 'valid',
        })
      : Promise.resolve(null),
  ]);

  let application;
  let nextRoute;

  const hasFullJd = Boolean(shared.jobDescription && shared.jobDescription.trim().length >= 60);

  if (hasFullJd && isGeminiConfigured()) {
    const analysis = await runMatchingPipeline({
      job,
      resume,
      extraSkills: Array.isArray(req.user?.skills) ? req.user.skills : [],
    });
    application = await Application.create({
      userId: req.userId,
      jobId: job._id,
      recruiterId: recruiter?._id || null,
      resumeId: resume._id,
      resumeName: resume.originalFilename,
      companyName: shared.companyName || 'Unavailable',
      jobTitle: shared.jobTitle,
      recipientEmail: shared.recipientEmail || '',
      recruiterName: shared.recruiterName || '',
      matchScore: analysis.matchScore,
      scoreBreakdown: analysis.scoreBreakdown,
      matchedSkills: analysis.matchingSkills,
      partialSkills: analysis.partialSkills,
      missingSkills: analysis.missingSkills,
      relevantExperience: analysis.relevantExperience,
      educationMatchSummary: analysis.educationMatchSummary,
      candidateStrengths: analysis.candidateStrengths,
      improvementSuggestions: analysis.improvementSuggestions,
      emailStatus: 'Draft',
      aiConsentConfirmed: true,
    });
    nextRoute = `/applications/${application._id}/analysis`;
  } else {
    let generated = { subject: `Application for ${shared.jobTitle} – ${req.user.name}`, body: '' };
    if (isGeminiConfigured()) {
      const resumeSkills = [
        ...(resume.extractedProfile?.technicalSkills || []),
        ...(resume.extractedProfile?.programmingLanguages || []),
        ...(resume.extractedProfile?.frameworks || []),
        ...(resume.extractedProfile?.databases || []),
        ...(resume.extractedProfile?.tools || []),
        ...(Array.isArray(req.user?.skills) ? req.user.skills : []),
      ];
      generated = await runEmailGenerationPipeline({
        job: {
          companyName:
            shared.companyName && shared.companyName !== 'Unavailable'
              ? shared.companyName
              : 'your company',
          jobTitle: shared.jobTitle,
          jobResponsibilities: [],
          requiredSkills: [],
        },
        recruiterName: shared.recruiterName || '',
        recipientEmail: shared.recipientEmail || '',
        candidateProfile: req.user.toSafeObject(),
        resumeProfile: resume.extractedProfile || {},
        matchAnalysis: {
          matchedSkills: [...new Set(resumeSkills)].slice(0, 10),
          relevantExperience: [],
          candidateStrengths: [],
        },
        tone: req.user.preferences?.defaultTone || 'professional',
      });
    }
    application = await Application.create({
      userId: req.userId,
      jobId: job._id,
      recruiterId: recruiter?._id || null,
      resumeId: resume._id,
      resumeName: resume.originalFilename,
      attachResume: true,
      companyName: shared.companyName || 'Unavailable',
      jobTitle: shared.jobTitle,
      recipientEmail: shared.recipientEmail || '',
      recruiterName: shared.recruiterName || '',
      generatedSubject: generated.subject,
      generatedBody: generated.body,
      finalSubject: generated.subject,
      finalBody: generated.body,
      emailStatus: generated.body ? 'Ready to Send' : 'Draft',
      aiConsentConfirmed: true,
    });
    nextRoute = `/applications/${application._id}/preview`;
  }

  // Record that this friend started/created an application from the shared job
  const alreadyRecorded = (shared.appliedBy || []).some(
    (a) => String(a.userId) === String(req.userId)
  );
  if (!alreadyRecorded) {
    shared.appliedBy.push({
      userId: req.userId,
      name: req.user.name,
      applicationId: application._id,
      appliedAt: new Date(),
    });
    await shared.save();
  }

  res.status(201).json({
    application,
    nextRoute,
    message: 'Created your personalized application! Review and approve to send via your Gmail.',
  });
}

// ---------- Text-only Group Chat ----------

export async function listGroupMessages(req, res) {
  const group = await getAuthorizedGroup(req.params.groupId, req.user);
  const { after } = req.query;

  const filter = { groupId: group._id };
  if (after) {
    const afterDate = new Date(String(after));
    if (!Number.isNaN(afterDate.getTime())) {
      filter.createdAt = { $gt: afterDate };
    }
  }

  const messages = await GroupMessage.find(filter)
    .sort({ createdAt: -1 })
    .limit(100);

  // Return oldest -> newest for natural chat order
  messages.reverse();

  const uid = String(req.userId);
  const isOwner = String(group.createdBy) === uid;

  res.json({
    messages: messages.map((m) => ({
      id: m._id.toString(),
      groupId: m.groupId.toString(),
      senderId: m.senderId.toString(),
      senderName: m.senderName,
      senderEmail: m.senderEmail,
      text: m.text,
      isMine: String(m.senderId) === uid,
      canDelete: String(m.senderId) === uid || isOwner,
      createdAt: m.createdAt,
    })),
  });
}

export async function sendGroupMessage(req, res) {
  const group = await getAuthorizedGroup(req.params.groupId, req.user);
  const rawText = typeof req.body?.text === 'string' ? req.body.text : '';
  const text = rawText.replace(/\u0000/g, '').trim();

  if (!text) {
    throw badRequest('Message text cannot be empty.');
  }
  if (text.length > 2000) {
    throw badRequest('Message must be 2000 characters or fewer.');
  }

  const msg = await GroupMessage.create({
    groupId: group._id,
    senderId: req.userId,
    senderName: req.user.name || req.user.email,
    senderEmail: req.user.email.toLowerCase(),
    text,
  });

  res.status(201).json({
    message: {
      id: msg._id.toString(),
      groupId: msg.groupId.toString(),
      senderId: msg.senderId.toString(),
      senderName: msg.senderName,
      senderEmail: msg.senderEmail,
      text: msg.text,
      isMine: true,
      canDelete: true,
      createdAt: msg.createdAt,
    },
  });
}

export async function deleteGroupMessage(req, res) {
  const group = await getAuthorizedGroup(req.params.groupId, req.user);
  const msg = await GroupMessage.findOne({
    _id: req.params.messageId,
    groupId: group._id,
  });
  if (!msg) throw notFound('Message not found.');

  const isOwner = String(group.createdBy) === String(req.userId);
  const isSender = String(msg.senderId) === String(req.userId);
  if (!isOwner && !isSender) {
    throw forbidden('Only the sender or group owner can delete this message.');
  }

  await GroupMessage.deleteOne({ _id: msg._id });
  res.json({ success: true });
}
