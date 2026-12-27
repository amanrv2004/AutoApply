import { EmailTemplate } from '../models/index.js';
import { notFound } from '../utils/errors.js';

export async function listTemplates(req, res) {
  const templates = await EmailTemplate.find({ userId: req.userId }).sort({
    isDefault: -1,
    createdAt: -1,
  });
  res.json({ templates });
}

export async function createTemplate(req, res) {
  if (req.body.isDefault) {
    await EmailTemplate.updateMany({ userId: req.userId }, { $set: { isDefault: false } });
  }
  const template = await EmailTemplate.create({
    ...req.body,
    userId: req.userId,
  });
  res.status(201).json({ template });
}

export async function updateTemplate(req, res) {
  if (req.body.isDefault) {
    await EmailTemplate.updateMany(
      { userId: req.userId, _id: { $ne: req.params.id } },
      { $set: { isDefault: false } }
    );
  }
  const template = await EmailTemplate.findOneAndUpdate(
    { _id: req.params.id, userId: req.userId },
    { $set: req.body },
    { new: true }
  );
  if (!template) throw notFound('Template not found.');
  res.json({ template });
}

export async function deleteTemplate(req, res) {
  const deleted = await EmailTemplate.findOneAndDelete({
    _id: req.params.id,
    userId: req.userId,
  });
  if (!deleted) throw notFound('Template not found.');
  res.json({ success: true });
}
