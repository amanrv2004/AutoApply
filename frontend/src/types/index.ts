export interface UserProfile {
  id: string;
  name: string;
  email: string;
  phone: string;
  linkedin: string;
  github: string;
  portfolio: string;
  profileSummary: string;
  skills?: string[];
  preferences?: {
    defaultTone: 'professional' | 'enthusiastic' | 'concise';
    theme: 'light' | 'dark' | 'system';
    aiConsentGivenAt?: string | null;
  };
  createdAt?: string;
  updatedAt?: string;
}

export interface GmailInfo {
  connected: boolean;
  gmailAddress?: string;
  displayName?: string;
  connectedAt?: string;
  tokenExpiry?: string | null;
  scopes?: string[];
}

export interface ResumeItem {
  id: string;
  originalFilename: string;
  mimeType: string;
  fileSize: number;
  extractedText?: string;
  extractedProfile?: {
    fullName?: string;
    email?: string;
    phoneNumber?: string;
    professionalSummary?: string;
    technicalSkills?: string[];
    programmingLanguages?: string[];
    frameworks?: string[];
    databases?: string[];
    tools?: string[];
    workExperience?: any[];
    internshipExperience?: any[];
    projects?: any[];
    education?: any[];
    certifications?: string[];
    achievements?: string[];
    github?: string;
    linkedin?: string;
    portfolio?: string;
  };
  isParsedByAI: boolean;
  isDefault: boolean;
  createdAt: string;
}

export interface JobSourceFile {
  id?: string;
  originalFilename: string;
  mimeType: string;
  fileSize: number;
  fileKind: 'document' | 'image';
  extractionMethod: string;
}

export interface JobItem {
  id: string;
  companyName: string;
  jobTitle: string;
  jobDescription: string;
  requiredSkills: string[];
  requiredSoftSkills: string[];
  educationalQualifications: string;
  experienceRequirements: string;
  jobResponsibilities: string[];
  employmentType: string;
  jobLocation: string;
  salary: string;
  applicationInstructions: string;
  hrName: string;
  hrEmail: string;
  applicationDeadline: string;
  isPortalOnly: boolean;
  portalUrls: string[];
  analyzedByAI: boolean;
  sourceFiles: JobSourceFile[];
  createdAt: string;
}

export interface DetectedEmail {
  email: string;
  name?: string;
  designation?: string;
  confidence?: string;
}

export interface RecruiterItem {
  id: string;
  recruiterName: string;
  recruiterEmail: string;
  companyName: string;
  designation: string;
  detectedEmails: DetectedEmail[];
  sourceOriginalFilename?: string;
  extractionMethod: string;
  verificationStatus: 'unverified' | 'valid' | 'invalid' | 'needs_review' | 'portal_only';
  notes?: string;
  createdAt: string;
}

export type EmailStatus =
  | 'Draft'
  | 'Ready to Send'
  | 'Sending'
  | 'Sent'
  | 'Failed'
  | 'Form Pending'
  | 'Applied via Form'
  | 'Follow-up Required'
  | 'Response Received'
  | 'Rejected'
  | 'Interview Scheduled';

export interface ScoreBreakdownItem {
  score: number;
  max: number;
  reason: string;
}

export interface ApplicationItem {
  _id: string;
  id?: string;
  jobId?: string | null;
  recruiterId?: string | null;
  resumeId?: string | null;
  resumeName?: string;
  attachResume: boolean;
  companyName: string;
  jobTitle: string;
  recipientEmail: string;
  recruiterName?: string;
  applicationChannel?: 'email' | 'form';
  portalUrl?: string;
  shortJd?: string;
  matchScore: number | null;
  scoreBreakdown?: {
    skills: ScoreBreakdownItem;
    experience: ScoreBreakdownItem;
    education: ScoreBreakdownItem;
  };
  matchedSkills: string[];
  partialSkills: string[];
  missingSkills: string[];
  addedSkills?: string[];
  relevantExperience: string[];
  educationMatchSummary?: string;
  candidateStrengths: string[];
  improvementSuggestions: string[];
  generatedSubject?: string;
  generatedBody?: string;
  finalSubject?: string;
  finalBody?: string;
  emailStatus: EmailStatus;
  gmailMessageId?: string | null;
  gmailThreadId?: string | null;
  lastError?: string;
  sentAt?: string | null;
  responseStatus: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface EmailTemplateItem {
  _id: string;
  name: string;
  subjectTemplate: string;
  bodyTemplate: string;
  tone: 'professional' | 'enthusiastic' | 'concise';
  isDefault: boolean;
  createdAt: string;
}

export interface TrackedEmailItem {
  email: string;
  label?: string;
  addedAt?: string;
}

export interface HrMessageItem {
  _id: string;
  gmailMessageId: string;
  gmailThreadId?: string;
  applicationId?: {
    _id: string;
    companyName: string;
    jobTitle: string;
    emailStatus: string;
    matchScore?: number | null;
  } | null;
  fromEmail: string;
  fromName?: string;
  toEmail?: string;
  subject: string;
  snippet: string;
  bodyText: string;
  receivedAt: string;
  isRead: boolean;
  matchedBy: 'tracked' | 'application' | 'thread';
}

export interface GroupMemberItem {
  userId: string | null;
  email: string;
  name: string;
  role: 'owner' | 'member';
  status: 'active' | 'pending_signup';
  joinedAt: string;
}

export interface GroupItem {
  id: string;
  name: string;
  description: string;
  inviteCode: string;
  isOwner: boolean;
  memberCount: number;
  jobCount: number;
  appliedCount: number;
  notAppliedCount: number;
  members: GroupMemberItem[];
  createdAt: string;
}

export interface SharedJobItem {
  id: string;
  groupId: string;
  sharedBy: string;
  sharedByName: string;
  companyName: string;
  jobTitle: string;
  recipientEmail: string;
  recruiterName: string;
  jobDescription: string;
  jobLocation: string;
  employmentType: string;
  portalUrl: string;
  notes: string;
  sharedStatus: 'applied' | 'not_applied';
  appliedBy: Array<{ userId: string; name: string; appliedAt: string }>;
  hasCurrentUserApplied: boolean;
  myApplicationId: string | null;
  canDelete: boolean;
  createdAt: string;
}

export interface GroupMessageItem {
  id: string;
  groupId: string;
  senderId: string;
  senderName: string;
  senderEmail: string;
  text: string;
  isMine: boolean;
  canDelete: boolean;
  createdAt: string;
}

export interface DashboardStatsResponse {
  stats: {
    total: number;
    sent: number;
    drafts: number;
    pending: number;
    failed: number;
    responses: number;
  };
  recentApplications: ApplicationItem[];
  gmail: GmailInfo;
  defaultResume: { id: string; originalFilename: string; fileSize: number } | null;
  resumeCount: number;
  integrations: {
    geminiConfigured: boolean;
    geminiModel: string;
    gmailConfigured: boolean;
  };
}
