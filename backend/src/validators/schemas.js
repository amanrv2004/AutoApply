import { z } from 'zod';
import { EMAIL_STATUSES } from '../models/Application.js';

export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Full name must be at least 2 characters.').max(120),
  email: z.string().trim().email('Please provide a valid email address.').max(254),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .max(128),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Please provide a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Please provide a valid email address.'),
});

export const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().max(40).optional(),
  linkedin: z.string().trim().max(300).optional(),
  github: z.string().trim().max(300).optional(),
  portfolio: z.string().trim().max(300).optional(),
  profileSummary: z.string().trim().max(2000).optional(),
  skills: z.array(z.string().trim().min(1).max(80)).max(200).optional(),
  preferences: z
    .object({
      defaultTone: z.enum(['professional', 'enthusiastic', 'concise']).optional(),
      theme: z.enum(['light', 'dark', 'system']).optional(),
      aiConsentGivenAt: z.string().nullable().optional(),
    })
    .optional(),
});

export const validateRecruiterEmailSchema = z.object({
  email: z.string().trim().min(1, 'Email is required.'),
  recruiterName: z.string().trim().max(120).optional(),
  companyName: z.string().trim().max(160).optional(),
  designation: z.string().trim().max(160).optional(),
});

export const updateRecruiterSchema = z.object({
  recruiterName: z.string().trim().max(120).optional(),
  recruiterEmail: z.string().trim().max(254).optional(),
  companyName: z.string().trim().max(160).optional(),
  designation: z.string().trim().max(160).optional(),
  verificationStatus: z
    .enum(['unverified', 'valid', 'invalid', 'needs_review', 'portal_only'])
    .optional(),
  notes: z.string().max(1000).optional(),
});

export const updateJobSchema = z.object({
  companyName: z.string().trim().max(200).optional(),
  jobTitle: z.string().trim().max(200).optional(),
  jobDescription: z.string().max(25000).optional(),
  requiredSkills: z.array(z.string()).optional(),
  requiredSoftSkills: z.array(z.string()).optional(),
  educationalQualifications: z.string().max(500).optional(),
  experienceRequirements: z.string().max(500).optional(),
  jobResponsibilities: z.array(z.string()).optional(),
  employmentType: z.string().max(120).optional(),
  jobLocation: z.string().max(200).optional(),
  salary: z.string().max(200).optional(),
  applicationInstructions: z.string().max(2000).optional(),
  hrName: z.string().max(160).optional(),
  hrEmail: z.string().max(254).optional(),
  applicationDeadline: z.string().max(200).optional(),
});

export const matchJobSchema = z.object({
  jobId: z.string().min(1, 'jobId is required.'),
  resumeId: z.string().min(1, 'resumeId is required.'),
  recruiterId: z.string().optional().nullable(),
  recipientEmail: z.string().optional(),
  recruiterName: z.string().optional(),
  applicationId: z.string().optional().nullable(),
  allowDuplicate: z.boolean().optional(),
  aiConsent: z.boolean().optional(),
});

export const generateEmailSchema = z.object({
  applicationId: z.string().min(1, 'applicationId is required.'),
  tone: z.enum(['professional', 'enthusiastic', 'concise']).optional(),
  templateId: z.string().optional().nullable(),
  customInstructions: z.string().max(600).optional(),
  greeting: z.string().max(120).optional(),
});

export const quickRoleApplicationSchema = z.object({
  recipientEmail: z.string().trim().email('Please provide a valid HR email address.'),
  jobTitle: z.string().trim().min(2, 'Please enter the job role (e.g., React Developer).').max(200),
  resumeId: z.string().min(1, 'Please upload or select a resume.'),
  companyName: z.string().trim().max(200).optional(),
  recruiterName: z.string().trim().max(160).optional(),
  tone: z.enum(['professional', 'enthusiastic', 'concise']).optional(),
  aiConsent: z.boolean().optional(),
});

export const saveDraftSchema = z.object({
  applicationId: z.string().optional().nullable(),
  jobId: z.string().optional().nullable(),
  recruiterId: z.string().optional().nullable(),
  resumeId: z.string().optional().nullable(),
  attachResume: z.boolean().optional(),
  companyName: z.string().trim().max(200).optional(),
  jobTitle: z.string().trim().max(200).optional(),
  recipientEmail: z.string().trim().max(254).optional(),
  recruiterName: z.string().trim().max(160).optional(),
  finalSubject: z.string().max(300).optional(),
  finalBody: z.string().max(15000).optional(),
  notes: z.string().max(4000).optional(),
});

export const sendEmailSchema = z.object({
  applicationId: z.string().min(1, 'applicationId is required.'),
  recipientEmail: z.string().trim().email('Please provide a valid recipient email address.'),
  subject: z.string().trim().min(1, 'Email subject is required.').max(300),
  body: z.string().trim().min(10, 'Email body must be at least 10 characters.').max(15000),
  resumeId: z.string().optional().nullable(),
  attachResume: z.boolean().default(true),
  userApproved: z.literal(true, {
    errorMap: () => ({
      message: 'Explicit user approval is required before sending any email.',
    }),
  }),
});

export const updateApplicationSchema = z.object({
  companyName: z.string().trim().max(200).optional(),
  jobTitle: z.string().trim().max(200).optional(),
  recipientEmail: z.string().trim().max(254).optional(),
  recruiterName: z.string().trim().max(160).optional(),
  applicationChannel: z.enum(['email', 'form']).optional(),
  portalUrl: z.string().trim().max(500).optional(),
  resumeId: z.string().optional().nullable(),
  attachResume: z.boolean().optional(),
  finalSubject: z.string().max(300).optional(),
  finalBody: z.string().max(15000).optional(),
  notes: z.string().max(4000).optional(),
});

export const updateApplicationStatusSchema = z.object({
  emailStatus: z.enum(EMAIL_STATUSES).optional(),
  responseStatus: z
    .enum([
      'None',
      'Follow-up Required',
      'Response Received',
      'Interview Scheduled',
      'Rejected',
      'Offer',
    ])
    .optional(),
  notes: z.string().max(4000).optional(),
});

export const updateApplicationSkillsSchema = z.object({
  action: z.enum(['add', 'add_all_missing', 'remove']).default('add'),
  skills: z.array(z.string().trim().min(1).max(80)).max(50).optional(),
  saveToResume: z.boolean().optional(),
});

export const templateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  subjectTemplate: z.string().trim().min(2).max(300),
  bodyTemplate: z.string().min(10).max(6000),
  tone: z.enum(['professional', 'enthusiastic', 'concise']).optional(),
  isDefault: z.boolean().optional(),
});
