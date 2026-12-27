import mongoose from 'mongoose';

const groupMessageSchema = new mongoose.Schema(
  {
    groupId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Group',
      required: true,
      index: true,
    },
    senderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    senderName: { type: String, required: true, trim: true, maxlength: 120 },
    senderEmail: { type: String, default: '', lowercase: true, trim: true, maxlength: 254 },
    text: { type: String, required: true, trim: true, maxlength: 2000 },
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false }
);

groupMessageSchema.index({ groupId: 1, createdAt: 1 });

export const GroupMessage = mongoose.model('GroupMessage', groupMessageSchema);
