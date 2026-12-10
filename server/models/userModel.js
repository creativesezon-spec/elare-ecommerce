import { query, queryOne } from '../config/db.js';
import { toIsoStringOrNull } from '../services/securityService.js';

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
    createdAt: toIsoStringOrNull(row.created_at),
  };
}

export async function findUserByEmail(db, email) {
  return queryOne(
    'SELECT id, full_name, email, phone, notify_orders, notify_promos, password_hash, role, account_status, last_login_at, created_at FROM users WHERE LOWER(email) = LOWER($1)',
    [email],
    db
  );
}

export async function findUserById(db, id) {
  return queryOne(
    'SELECT id, full_name, email, phone, notify_orders, notify_promos, role, created_at FROM users WHERE id = $1',
    [id],
    db
  );
}

export async function findUserAuthById(db, id) {
  return queryOne(
    'SELECT id, full_name, email, phone, notify_orders, notify_promos, password_hash, role, created_at FROM users WHERE id = $1',
    [id],
    db
  );
}

export async function createUser(db, { fullName, email, passwordHash }) {
  return queryOne(
    `INSERT INTO users (full_name, email, password_hash, role)
     VALUES ($1, $2, $3, 'customer')
     RETURNING id, full_name, email, phone, notify_orders, notify_promos, role, created_at`,
    [fullName, email, passwordHash],
    db
  );
}

export async function updateUserPassword(db, userId, newPasswordHash) {
  await query(
    'UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2',
    [newPasswordHash, userId],
    db
  );
}

export async function updateUserEmail(db, userId, newEmail) {
  return queryOne(
    `UPDATE users SET email = $1, updated_at = NOW()
     WHERE id = $2
     RETURNING id, full_name, email, phone, notify_orders, notify_promos, role, created_at`,
    [newEmail, userId],
    db
  );
}

export async function updateUserProfile(
  db,
  userId,
  { fullName, phone, notifyOrders, notifyPromos }
) {
  const current = await findUserById(db, userId);
  if (!current) return null;

  return queryOne(
    `UPDATE users
     SET full_name = $1,
         phone = $2,
         notify_orders = $3,
         notify_promos = $4,
         updated_at = NOW()
     WHERE id = $5
     RETURNING id, full_name, email, phone, notify_orders, notify_promos, role, created_at`,
    [
      fullName ?? current.full_name,
      phone !== undefined ? phone : current.phone,
      notifyOrders !== undefined ? Boolean(notifyOrders) : Boolean(current.notify_orders),
      notifyPromos !== undefined ? Boolean(notifyPromos) : Boolean(current.notify_promos),
      userId,
    ],
    db
  );
}

export async function createNotification(
  db,
  { userId, type = 'account', title, message, linkUrl = null }
) {
  await query(
    'INSERT INTO notifications (user_id, type, title, message, link_url) VALUES ($1, $2, $3, $4, $5)',
    [userId, type, title, message, linkUrl],
    db
  );
}
