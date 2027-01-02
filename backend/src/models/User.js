import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
      index: true,
    },
    passwordHash: { type: String, required: true, select: false },
    phone: { type: String, default: '', trim: true, maxlength: 40 },
    linkedin: { type: String, default: '', trim: true, maxlength: 300 },
    github: { type: String, default: '', trim: true, maxlength: 300 },
    portfolio: { type: String, default: '', trim: true, maxlength: 300 },
    profileSummary: { type: String, default: '', trim: true, maxlength: 2000 },
    skills: { type: [String], default: [] },
    trackedEmails: {
      type: [
        {
          email: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
          label: { type: String, default: '', trim: true, maxlength: 120 },
          addedAt: { type: Date, default: Date.now },
        },
      ],
      default: [],
    },
    preferences: {
      defaultTone: {
        type: String,
        enum: ['professional', 'enthusiastic', 'concise'],
        default: 'professional',
      },
      aiConsentGivenAt: { type: Date, default: null },
      theme: { type: String, enum: ['light', 'dark', 'system'], default: 'light' },
    },
    passwordResetTokenHash: { type: String, default: null, select: false },
    passwordResetExpiresAt: { type: Date, default: null, select: false },
  },
  { timestamps: true }
);

userSchema.methods.toSafeObject = function toSafeObject() {
  return {
    id: this._id.toString(),
    name: this.name,
    email: this.email,
    phone: this.phone || '',
    linkedin: this.linkedin || '',
    github: this.github || '',
    portfolio: this.portfolio || '',
    profileSummary: this.profileSummary || '',
    skills: Array.isArray(this.skills) ? this.skills : [],
    trackedEmails: (this.trackedEmails || []).map((t) => ({
      email: t.email,
      label: t.label || '',
      addedAt: t.addedAt,
    })),
    preferences: this.preferences || { defaultTone: 'professional', theme: 'light' },
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

export const User = mongoose.model('User', userSchema);
