import mongoose from 'mongoose';

const gmailAccountSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
      index: true,
    },
    gmailAddress: { type: String, required: true, lowercase: true, trim: true },
    displayName: { type: String, default: '' },
    encryptedAccessToken: { type: String, required: true },
    encryptedRefreshToken: { type: String, default: '' },
    tokenExpiry: { type: Date, default: null },
    scopes: { type: [String], default: [] },
    connectedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

export const GmailAccount = mongoose.model('GmailAccount', gmailAccountSchema);
