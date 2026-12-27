import { AuditLog } from '../models/index.js';

export async function logAudit({
  userId = null,
  action,
  resourceType = '',
  resourceId = '',
  status = 'info',
  req = null,
  metadata = {},
}) {
  try {
    await AuditLog.create({
      userId,
      action,
      resourceType,
      resourceId: resourceId ? String(resourceId) : '',
      status,
      ipAddress: req?.ip || req?.socket?.remoteAddress || '',
      metadata,
    });
  } catch (err) {
    // Audit logging must never crash user requests
    console.warn('[Audit] Failed to record log:', err?.message);
  }
}
