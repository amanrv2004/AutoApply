import mongoose from 'mongoose';

const hrMessageSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    gmailMessageId: { type: String, required: true },
    gmailThreadId: { type: String, default: '', index: true },
    applicationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Application',
      default: null,
      index: true,
    },
    fromEmail: { type: String, required: true, lowercase: true, trim: true, index: true },
    fromName: { type: String, default: '', trim: true },
    toEmail: { type: String, default: '', lowercase: true, trim: true },
    subject: { type: String, default: '(No subject)' },
    snippet: { type: String, default: '' },
    bodyText: { type: String, default: '' },
    receivedAt: { type: Date, required: true, index: true },
    isRead: { type: Boolean, default: false },
    matchedBy: {
      type: String,
      enum: ['tracked', 'application', 'thread'],
      default: 'tracked',
    },
    syncedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

hrMessageSchema.index({ userId: 1, gmailMessageId: 1 }, { unique: true });
hrMessageSchema.index({ userId: 1, receivedAt: -1 });

export const HrMessage = mongoose.model('HrMessage', hrMessageSchema);
