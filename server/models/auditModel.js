import { query } from '../config/db.js';

export async function recordAuditLog(
  db,
  {
    admin = null,
    action,
    entityType,
    entityId = '',
    previousValue = null,
    newValue = null,
    reference = '',
    ipAddress = '',
  }
) {
  const prevStr =
    previousValue === null || previousValue === undefined
      ? null
      : typeof previousValue === 'string'
      ? previousValue
      : JSON.stringify(previousValue);
  const nextStr =
    newValue === null || newValue === undefined
      ? null
      : typeof newValue === 'string'
      ? newValue
      : JSON.stringify(newValue);

  await query(
    `INSERT INTO audit_logs (
       admin_id, admin_name, admin_role, action, entity_type, entity_id,
       previous_value, new_value, reference, ip_address
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [
      admin?.id || null,
      admin?.fullName || 'System',
      admin?.role || '',
      String(action || ''),
      String(entityType || ''),
      String(entityId || ''),
      prevStr,
      nextStr,
      String(reference || ''),
      String(ipAddress || '').slice(0, 64),
    ],
    db
  );
}

export async function createAdminNotification(
  db,
  { category = 'system', severity = 'info', title, message, linkUrl = null, targetRole = null }
) {
  await query(
    `INSERT INTO admin_notifications (category, severity, title, message, link_url, target_role)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [category, severity, title, message, linkUrl, targetRole],
    db
  );
}
