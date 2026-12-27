import mongoose from 'mongoose';

const recruiterSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    recruiterName: { type: String, default: '', trim: true },
    recruiterEmail: { type: String, default: '', lowercase: true, trim: true },
    companyName: { type: String, default: '', trim: true },
    designation: { type: String, default: '', trim: true },
    detectedEmails: {
      type: [
        {
          email: String,
          name: String,
          designation: String,
          confidence: String,
        },
      ],
      default: [],
    },
    sourceImage: { type: String, default: '' },
    sourceOriginalFilename: { type: String, default: '' },
    sourceMimeType: { type: String, default: '' },
    extractionMethod: {
      type: String,
      enum: ['manual', 'gemini-vision', 'ocr', 'jd-extracted', 'combined'],
      default: 'manual',
    },
    verificationStatus: {
      type: String,
      enum: ['unverified', 'valid', 'invalid', 'needs_review', 'portal_only'],
      default: 'unverified',
    },
    notes: { type: String, default: '' },
    createdAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

recruiterSchema.index({ userId: 1, recruiterEmail: 1 });

export const Recruiter = mongoose.model('Recruiter', recruiterSchema);
