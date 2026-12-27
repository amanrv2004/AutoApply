import mongoose from 'mongoose';

const appliedBySchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, default: '' },
    applicationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Application', default: null },
    appliedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const sharedJobSchema = new mongoose.Schema(
  {
    groupId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Group',
      required: true,
      index: true,
    },
    sharedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    sharedByName: { type: String, default: '' },
    sourceApplicationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Application',
      default: null,
    },
    companyName: { type: String, default: 'Unavailable', trim: true, maxlength: 200 },
    jobTitle: { type: String, required: true, trim: true, maxlength: 200 },
    recipientEmail: { type: String, default: '', lowercase: true, trim: true, maxlength: 254 },
    recruiterName: { type: String, default: '', trim: true, maxlength: 160 },
    jobDescription: { type: String, default: '', maxlength: 20000 },
    jobLocation: { type: String, default: '', trim: true, maxlength: 200 },
    employmentType: { type: String, default: '', trim: true, maxlength: 120 },
    portalUrl: { type: String, default: '', trim: true, maxlength: 500 },
    notes: { type: String, default: '', trim: true, maxlength: 1000 },
    sharedStatus: {
      type: String,
      enum: ['applied', 'not_applied'],
      default: 'not_applied',
      index: true,
    },
    appliedBy: { type: [appliedBySchema], default: [] },
  },
  { timestamps: true }
);

sharedJobSchema.index({ groupId: 1, createdAt: -1 });

export const SharedJob = mongoose.model('SharedJob', sharedJobSchema);
