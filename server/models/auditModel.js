export function recordAuditLog(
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

  db.prepare(`
    INSERT INTO audit_logs (
      admin_id, admin_name, admin_role, action, entity_type, entity_id,
      previous_value, new_value, reference, ip_address
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    admin?.id || null,
    admin?.fullName || 'System',
    admin?.role || '',
    String(action || ''),
    String(entityType || ''),
    String(entityId || ''),
    prevStr,
    nextStr,
    String(reference || ''),
    String(ipAddress || '').slice(0, 64)
  );
}

export function createAdminNotification(
  db,
  { category = 'system', severity = 'info', title, message, linkUrl = null, targetRole = null }
) {
  db.prepare(`
    INSERT INTO admin_notifications (category, severity, title, message, link_url, target_role)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(category, severity, title, message, linkUrl, targetRole);
}
