import mongoose from 'mongoose';

const sourceFileSchema = new mongoose.Schema(
  {
    originalFilename: { type: String, required: true },
    mimeType: { type: String, required: true },
    fileSize: { type: Number, required: true },
    storageReference: { type: String, required: true },
    fileData: { type: Buffer, default: null, select: false },
    fileKind: { type: String, enum: ['document', 'image'], required: true },
    extractedText: { type: String, default: '' },
    extractionMethod: {
      type: String,
      enum: ['pdf-parse', 'mammoth', 'text', 'gemini-vision', 'ocr', 'pending', 'none'],
      default: 'pending',
    },
  },
  { _id: true }
);

const jobSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    companyName: { type: String, default: 'Unavailable', trim: true },
    jobTitle: { type: String, default: 'Unavailable', trim: true },
    jobDescription: { type: String, default: '' },
    requiredSkills: { type: [String], default: [] },
    requiredSoftSkills: { type: [String], default: [] },
    educationalQualifications: { type: String, default: 'Unavailable' },
    experienceRequirements: { type: String, default: 'Unavailable' },
    jobResponsibilities: { type: [String], default: [] },
    employmentType: { type: String, default: 'Unavailable' },
    jobLocation: { type: String, default: 'Unavailable' },
    salary: { type: String, default: 'Unavailable' },
    applicationInstructions: { type: String, default: 'Unavailable' },
    hrName: { type: String, default: '' },
    hrEmail: { type: String, default: '' },
    applicationDeadline: { type: String, default: 'Unavailable' },
    isPortalOnly: { type: Boolean, default: false },
    portalUrls: { type: [String], default: [] },
    rawCombinedText: { type: String, default: '' },
    sourceFiles: { type: [sourceFileSchema], default: [] },
    analyzedByAI: { type: Boolean, default: false },
    createdAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

jobSchema.index({ userId: 1, createdAt: -1 });

export const Job = mongoose.model('Job', jobSchema);
