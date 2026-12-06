export function formatPublicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    phone: row.phone || '',
    notifyOrders: row.notify_orders !== undefined ? Boolean(row.notify_orders) : true,
    notifyPromos: row.notify_promos !== undefined ? Boolean(row.notify_promos) : true,
    role: row.role,
    createdAt: row.created_at,
  };
}

export function findUserByEmail(db, email) {
  return db
    .prepare(
      'SELECT id, full_name, email, phone, notify_orders, notify_promos, password_hash, role, account_status, last_login_at, created_at FROM users WHERE email = ?'
    )
    .get(email);
}

export function findUserById(db, id) {
  return db
    .prepare(
      'SELECT id, full_name, email, phone, notify_orders, notify_promos, role, created_at FROM users WHERE id = ?'
    )
    .get(id);
}

export function findUserAuthById(db, id) {
  return db
    .prepare(
      'SELECT id, full_name, email, phone, notify_orders, notify_promos, password_hash, role, created_at FROM users WHERE id = ?'
    )
    .get(id);
}

export function createUser(db, { fullName, email, passwordHash }) {
  const result = db
    .prepare(
      'INSERT INTO users (full_name, email, password_hash, role) VALUES (?, ?, ?, ?)'
    )
    .run(fullName, email, passwordHash, 'customer');

  return findUserById(db, result.lastInsertRowid);
}

export function updateUserPassword(db, userId, newPasswordHash) {
  db.prepare(
    "UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?"
  ).run(newPasswordHash, userId);
}

export function updateUserEmail(db, userId, newEmail) {
  db.prepare(
    "UPDATE users SET email = ?, updated_at = datetime('now') WHERE id = ?"
  ).run(newEmail, userId);
  return findUserById(db, userId);
}

export function updateUserProfile(
  db,
  userId,
  { fullName, phone, notifyOrders, notifyPromos }
) {
  const current = findUserById(db, userId);
  if (!current) return null;

  db.prepare(
    `UPDATE users
     SET full_name = ?,
         phone = ?,
         notify_orders = ?,
         notify_promos = ?,
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    fullName ?? current.full_name,
    phone !== undefined ? phone : current.phone,
    notifyOrders !== undefined ? (notifyOrders ? 1 : 0) : current.notify_orders,
    notifyPromos !== undefined ? (notifyPromos ? 1 : 0) : current.notify_promos,
    userId
  );
  return findUserById(db, userId);
}

export function createNotification(
  db,
  { userId, type = 'account', title, message, linkUrl = null }
) {
  db.prepare(
    'INSERT INTO notifications (user_id, type, title, message, link_url) VALUES (?, ?, ?, ?, ?)'
  ).run(userId, type, title, message, linkUrl);
}
