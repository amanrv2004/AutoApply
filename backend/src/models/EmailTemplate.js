import mongoose from 'mongoose';

const emailTemplateSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    subjectTemplate: { type: String, required: true, trim: true, maxlength: 300 },
    bodyTemplate: { type: String, required: true, maxlength: 6000 },
    tone: {
      type: String,
      enum: ['professional', 'enthusiastic', 'concise'],
      default: 'professional',
    },
    isDefault: { type: Boolean, default: false },
  },
  { timestamps: true }
);

emailTemplateSchema.index({ userId: 1, createdAt: -1 });

export const EmailTemplate = mongoose.model('EmailTemplate', emailTemplateSchema);
