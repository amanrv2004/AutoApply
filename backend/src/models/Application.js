import mongoose from 'mongoose';

export const EMAIL_STATUSES = [
  'Draft',
  'Ready to Send',
  'Sending',
  'Sent',
  'Failed',
  'Form Pending',
  'Applied via Form',
  'Follow-up Required',
  'Response Received',
  'Rejected',
  'Interview Scheduled',
];

const applicationSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    jobId: { type: mongoose.Schema.Types.ObjectId, ref: 'Job', default: null },
    recruiterId: { type: mongoose.Schema.Types.ObjectId, ref: 'Recruiter', default: null },
    resumeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Resume', default: null },
    resumeName: { type: String, default: '' },
    attachResume: { type: Boolean, default: true },
    companyName: { type: String, required: true, trim: true, default: 'Unavailable' },
    jobTitle: { type: String, required: true, trim: true, default: 'Unavailable' },
    companyKey: { type: String, default: '', index: true },
    jobTitleKey: { type: String, default: '', index: true },
    recipientEmail: { type: String, default: '', lowercase: true, trim: true },
    recruiterName: { type: String, default: '', trim: true },
    applicationChannel: { type: String, enum: ['email', 'form'], default: 'email' },
    portalUrl: { type: String, default: '', trim: true, maxlength: 500 },
    shortJd: { type: String, default: '', maxlength: 4000 },
    matchScore: { type: Number, min: 0, max: 100, default: null },
    scoreBreakdown: {
      skills: { score: { type: Number, default: 0 }, max: { type: Number, default: 50 }, reason: { type: String, default: '' } },
      experience: { score: { type: Number, default: 0 }, max: { type: Number, default: 30 }, reason: { type: String, default: '' } },
      education: { score: { type: Number, default: 0 }, max: { type: Number, default: 20 }, reason: { type: String, default: '' } },
    },
    matchedSkills: { type: [String], default: [] },
    partialSkills: { type: [String], default: [] },
    missingSkills: { type: [String], default: [] },
    addedSkills: { type: [String], default: [] },
    relevantExperience: { type: [String], default: [] },
    educationMatchSummary: { type: String, default: '' },
    candidateStrengths: { type: [String], default: [] },
    improvementSuggestions: { type: [String], default: [] },
    generatedSubject: { type: String, default: '' },
    generatedBody: { type: String, default: '' },
    finalSubject: { type: String, default: '' },
    finalBody: { type: String, default: '' },
    emailStatus: {
      type: String,
      enum: EMAIL_STATUSES,
      default: 'Draft',
      index: true,
    },
    gmailMessageId: { type: String, default: null },
    gmailThreadId: { type: String, default: null },
    lastError: { type: String, default: '' },
    sentAt: { type: Date, default: null },
    sendAttempts: { type: Number, default: 0 },
    responseStatus: {
      type: String,
      enum: [
        'None',
        'Follow-up Required',
        'Response Received',
        'Interview Scheduled',
        'Rejected',
        'Offer',
      ],
      default: 'None',
    },
    notes: { type: String, default: '', maxlength: 4000 },
    allowDuplicate: { type: Boolean, default: false },
    aiConsentConfirmed: { type: Boolean, default: false },
  },
  { timestamps: true }
);

applicationSchema.pre('save', function setKeys(next) {
  this.companyKey = String(this.companyName || '').trim().toLowerCase();
  this.jobTitleKey = String(this.jobTitle || '').trim().toLowerCase();
  next();
});

applicationSchema.index({ userId: 1, createdAt: -1 });
applicationSchema.index({ userId: 1, companyKey: 1, jobTitleKey: 1 });
applicationSchema.index({ userId: 1, emailStatus: 1, createdAt: -1 });

export const Application = mongoose.model('Application', applicationSchema);
