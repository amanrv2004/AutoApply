import { Job, Resume, Recruiter, Application, EmailTemplate } from '../models/index.js';
import { badRequest, notFound, conflict } from '../utils/errors.js';
import { isValidEmail } from '../utils/email.js';
import {
  runResumeParsingPipeline,
  runMatchingPipeline,
  runEmailGenerationPipeline,
} from '../services/aiPipelineService.js';
import { logAudit } from '../services/auditService.js';

export async function analyzeResume(req, res) {
  const { resumeId } = req.body || {};
  if (!resumeId) throw badRequest('resumeId is required.');
  const resume = await Resume.findOne({ _id: resumeId, userId: req.userId });
  if (!resume) throw notFound('Resume not found.');

  const result = await runResumeParsingPipeline(resume);
  res.json({
    resume: {
      id: result.resume._id.toString(),
      originalFilename: result.resume.originalFilename,
      extractedProfile: result.resume.extractedProfile,
      isParsedByAI: result.resume.isParsedByAI,
    },
    aiStatus: result.aiStatus,
    aiWarning: result.aiWarning,
  });
}

export async function matchJob(req, res) {
  const {
    jobId,
    resumeId,
    recruiterId,
    recipientEmail,
    recruiterName,
    applicationId,
    allowDuplicate = false,
    aiConsent = false,
  } = req.body;

  const [job, resume] = await Promise.all([
    Job.findOne({ _id: jobId, userId: req.userId }),
    Resume.findOne({ _id: resumeId, userId: req.userId }),
  ]);

  if (!job) throw notFound('Job description record not found.');
  if (!resume) throw notFound('Resume not found.');

  // Parse resume with AI first if not yet parsed
  if (!resume.isParsedByAI) {
    await runResumeParsingPipeline(resume);
  }

  let recruiter = null;
  if (recruiterId) {
    recruiter = await Recruiter.findOne({ _id: recruiterId, userId: req.userId });
  }

  const candidateEmailFromJob =
    job.hrEmail && isValidEmail(job.hrEmail) ? job.hrEmail.trim().toLowerCase() : '';
  const candidateEmailFromRecruiter =
    recruiter?.recruiterEmail && isValidEmail(recruiter.recruiterEmail)
      ? recruiter.recruiterEmail.trim().toLowerCase()
      : '';
  const candidateEmailManual =
    recipientEmail && isValidEmail(recipientEmail)
      ? String(recipientEmail).trim().toLowerCase()
      : '';

  const finalRecipient =
    candidateEmailManual || candidateEmailFromRecruiter || candidateEmailFromJob || '';
  const finalRecruiterName = String(
    recruiterName || recruiter?.recruiterName || job.hrName || ''
  ).trim();

  // If no Recruiter record was uploaded/entered manually, auto-save one from JD extracted HR email
  if (!recruiter && finalRecipient) {
    recruiter = await Recruiter.create({
      userId: req.userId,
      recruiterName: finalRecruiterName,
      recruiterEmail: finalRecipient,
      companyName: job.companyName && job.companyName !== 'Unavailable' ? job.companyName : '',
      detectedEmails: [
        {
          email: finalRecipient,
          name: finalRecruiterName,
          designation: '',
          confidence: 'medium',
        },
      ],
      extractionMethod: 'jd-extracted',
      verificationStatus: 'valid',
    });
  }

  // Duplicate detection against same company + job title
  if (!applicationId && !allowDuplicate && job.companyName !== 'Unavailable' && job.jobTitle !== 'Unavailable') {
    const existing = await Application.findOne({
      userId: req.userId,
      companyKey: job.companyName.trim().toLowerCase(),
      jobTitleKey: job.jobTitle.trim().toLowerCase(),
      emailStatus: { $in: ['Sent', 'Interview Scheduled', 'Response Received'] },
    });
    if (existing) {
      throw conflict(
        `You already applied to ${job.jobTitle} at ${job.companyName}. Enable "Allow duplicate application" if you want to create another.`,
        'DUPLICATE_APPLICATION',
        { existingApplicationId: existing._id.toString() }
      );
    }
  }

  const analysis = await runMatchingPipeline({
    job,
    resume,
    extraSkills: Array.isArray(req.user?.skills) ? req.user.skills : [],
  });

  const fields = {
    userId: req.userId,
    jobId: job._id,
    recruiterId: recruiter?._id || null,
    resumeId: resume._id,
    resumeName: resume.originalFilename,
    companyName: job.companyName || 'Unavailable',
    jobTitle: job.jobTitle || 'Unavailable',
    recipientEmail: isValidEmail(finalRecipient) ? finalRecipient : finalRecipient,
    recruiterName: finalRecruiterName,
    matchScore: analysis.matchScore,
    scoreBreakdown: analysis.scoreBreakdown,
    matchedSkills: analysis.matchingSkills,
    partialSkills: analysis.partialSkills,
    missingSkills: analysis.missingSkills,
    relevantExperience: analysis.relevantExperience,
    educationMatchSummary: analysis.educationMatchSummary,
    candidateStrengths: analysis.candidateStrengths,
    improvementSuggestions: analysis.improvementSuggestions,
    aiConsentConfirmed: Boolean(aiConsent),
  };

  let application;
  if (applicationId) {
    application = await Application.findOne({ _id: applicationId, userId: req.userId });
    if (!application) throw notFound('Application not found.');
    Object.assign(application, fields);
    await application.save();
  } else {
    application = await Application.create({
      ...fields,
      emailStatus: 'Draft',
    });
  }

  await logAudit({
    userId: req.userId,
    action: 'ai.match_job',
    resourceType: 'Application',
    resourceId: application._id,
    status: 'success',
    req,
    metadata: { matchScore: analysis.matchScore },
  });

  res.json({
    application,
    analysis,
  });
}

async function generateOrRegenerate(req, res, isRegenerate = false) {
  const { applicationId, tone, templateId, customInstructions, greeting } = req.body;
  const application = await Application.findOne({
    _id: applicationId,
    userId: req.userId,
  });
  if (!application) throw notFound('Application not found.');

  const [job, resume, template] = await Promise.all([
    application.jobId ? Job.findOne({ _id: application.jobId, userId: req.userId }) : null,
    application.resumeId
      ? Resume.findOne({ _id: application.resumeId, userId: req.userId })
      : null,
    templateId
      ? EmailTemplate.findOne({ _id: templateId, userId: req.userId })
      : null,
  ]);

  const effectiveTone = tone || req.user.preferences?.defaultTone || 'professional';
  const generated = await runEmailGenerationPipeline({
    job: job || {
      companyName: application.companyName,
      jobTitle: application.jobTitle,
      jobResponsibilities: [],
      requiredSkills: application.matchedSkills,
    },
    recruiterName: application.recruiterName,
    recipientEmail: application.recipientEmail,
    candidateProfile: req.user.toSafeObject(),
    resumeProfile: resume?.extractedProfile || {},
    matchAnalysis: {
      matchedSkills: application.matchedSkills,
      relevantExperience: application.relevantExperience,
      candidateStrengths: application.candidateStrengths,
    },
    tone: effectiveTone,
    template,
    greeting,
    customInstructions,
  });

  application.generatedSubject = generated.subject;
  application.generatedBody = generated.body;
  application.finalSubject = generated.subject;
  application.finalBody = generated.body;
  if (application.emailStatus === 'Draft') {
    application.emailStatus = 'Ready to Send';
  }
  await application.save();

  await logAudit({
    userId: req.userId,
    action: isRegenerate ? 'ai.regenerate_email' : 'ai.generate_email',
    resourceType: 'Application',
    resourceId: application._id,
    status: 'success',
    req,
    metadata: { wordCount: generated.wordCount, tone: effectiveTone },
  });

  res.json({
    application,
    email: generated,
  });
}

export const generateEmail = (req, res) => generateOrRegenerate(req, res, false);
export const regenerateEmail = (req, res) => generateOrRegenerate(req, res, true);

/**
 * Quick role-only application flow:
 * When the user has ONLY an HR email and a job role (no full JD),
 * generate a personalized application email tailored to that role
 * from the candidate's real resume & profile, and save as Ready to Send
 * for review and explicit approval before sending.
 */
export async function quickRoleApplication(req, res) {
  const {
    recipientEmail,
    jobTitle,
    resumeId,
    companyName = '',
    recruiterName = '',
    tone,
    aiConsent = false,
  } = req.body;

  const cleanEmail = String(recipientEmail).trim().toLowerCase();
  const cleanRole = String(jobTitle).trim();
  const cleanCompany = String(companyName || '').trim() || 'your company';
  const cleanRecruiterName = String(recruiterName || '').trim();

  const resume = await Resume.findOne({ _id: resumeId, userId: req.userId });
  if (!resume) throw notFound('Selected resume not found.');

  if (!resume.isParsedByAI) {
    await runResumeParsingPipeline(resume);
  }

  const [job, recruiter] = await Promise.all([
    Job.create({
      userId: req.userId,
      companyName: String(companyName || '').trim() || 'Unavailable',
      jobTitle: cleanRole,
      jobDescription: `Application for ${cleanRole} role (role-only quick apply; no full JD uploaded).`,
      hrName: cleanRecruiterName,
      hrEmail: cleanEmail,
      analyzedByAI: false,
    }),
    Recruiter.create({
      userId: req.userId,
      recruiterName: cleanRecruiterName,
      recruiterEmail: cleanEmail,
      companyName: String(companyName || '').trim(),
      detectedEmails: [
        { email: cleanEmail, name: cleanRecruiterName, designation: '', confidence: 'high' },
      ],
      extractionMethod: 'manual',
      verificationStatus: 'valid',
    }),
  ]);

  const effectiveTone = tone || req.user.preferences?.defaultTone || 'professional';
  const resumeSkills = [
    ...(resume.extractedProfile?.technicalSkills || []),
    ...(resume.extractedProfile?.programmingLanguages || []),
    ...(resume.extractedProfile?.frameworks || []),
    ...(resume.extractedProfile?.databases || []),
    ...(resume.extractedProfile?.tools || []),
    ...(Array.isArray(req.user?.skills) ? req.user.skills : []),
  ];

  const generated = await runEmailGenerationPipeline({
    job: {
      companyName: cleanCompany,
      jobTitle: cleanRole,
      jobResponsibilities: [],
      requiredSkills: [],
    },
    recruiterName: cleanRecruiterName,
    recipientEmail: cleanEmail,
    candidateProfile: req.user.toSafeObject(),
    resumeProfile: resume.extractedProfile || {},
    matchAnalysis: {
      matchedSkills: [...new Set(resumeSkills)].slice(0, 10),
      relevantExperience: [],
      candidateStrengths: [],
    },
    tone: effectiveTone,
    customInstructions: String(companyName || '').trim()
      ? `Write specifically for the ${cleanRole} role at ${cleanCompany}. Highlight only the candidate's most relevant real skills, internships, and projects for this role.`
      : `No company name was provided, so do not invent or write "Unavailable" or a placeholder company name — focus specifically on applying for the ${cleanRole} role and highlight the candidate's most relevant real skills, internships, and projects.`,
  });

  const application = await Application.create({
    userId: req.userId,
    jobId: job._id,
    recruiterId: recruiter._id,
    resumeId: resume._id,
    resumeName: resume.originalFilename,
    attachResume: true,
    companyName: String(companyName || '').trim() || 'Unavailable',
    jobTitle: cleanRole,
    recipientEmail: cleanEmail,
    recruiterName: cleanRecruiterName,
    matchScore: null,
    generatedSubject: generated.subject,
    generatedBody: generated.body,
    finalSubject: generated.subject,
    finalBody: generated.body,
    emailStatus: 'Ready to Send',
    aiConsentConfirmed: Boolean(aiConsent),
  });

  await logAudit({
    userId: req.userId,
    action: 'ai.quick_role_application',
    resourceType: 'Application',
    resourceId: application._id,
    status: 'success',
    req,
    metadata: { jobTitle: cleanRole, recipientEmail: cleanEmail, wordCount: generated.wordCount },
  });

  res.status(201).json({
    application,
    email: generated,
  });
}
