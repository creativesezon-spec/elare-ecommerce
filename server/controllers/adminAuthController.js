import { getDb } from '../config/db.js';
import { getPermissionsForRole, isAdminRole, ROLE_LABELS } from '../config/roles.js';
import { findUserByEmail } from '../models/userModel.js';
import { recordAuditLog } from '../models/auditModel.js';
import { isValidEmail } from '../middleware/validation.js';
import {
  ADMIN_SESSION_COOKIE_NAME,
  checkLockoutStatus,
  createSession,
  generateRandomToken,
  getCookieOptions,
  hashToken,
  normalizeEmail,
  recordFailedAttempt,
  resetFailedAttempts,
  revokeSession,
  verifyPassword,
} from '../services/securityService.js';

const DUMMY_PASSWORD_HASH =
  '$2a$12$R9h/cIPz0gi.URNNX3kh2OPST9/PgBkqquzi.Ss7KIUgO2t0jWMUW';

function formatAdminPublic(row, permissions) {
  return {
    id: row.id,
    fullName: row.fullName ?? row.full_name,
    email: row.email,
    phone: row.phone || '',
    role: row.role,
    roleLabel: ROLE_LABELS[row.role] || row.role,
    accountStatus: row.accountStatus || row.account_status || 'active',
    lastLoginAt: row.lastLoginAt || row.last_login_at || null,
    permissions: permissions || getPermissionsForRole(row.role),
  };
}

export async function adminLogin(req, res) {
  const email = normalizeEmail(req.body?.email);
  const password = String(req.body?.password || '');
  const rememberMe = Boolean(req.body?.rememberMe);

  if (!isValidEmail(email) || !password) {
    return res.status(400).json({ error: 'Please enter a valid administrator email and password.' });
  }

  const db = getDb();
  const lockout = checkLockoutStatus(db, `admin:${email}`);
  if (lockout.isLocked) {
    return res.status(423).json({
      error: 'Administrator login is temporarily locked due to repeated unsuccessful attempts.',
      locked: true,
      lockedUntil: lockout.lockedUntil,
      retryAfterSeconds: lockout.retryAfterSeconds,
      lockoutCount: lockout.lockoutCount,
    });
  }

  const user = findUserByEmail(db, email);
  const passwordMatches = await verifyPassword(
    password,
    user ? user.password_hash : DUMMY_PASSWORD_HASH
  );

  // Enforce strict server-side separation: ordinary customers can never log into admin portal
  if (!user || !passwordMatches || !isAdminRole(user.role)) {
    const attempt = recordFailedAttempt(db, `admin:${email}`, req.ip);
    if (attempt.locked) {
      return res.status(423).json({
        error: attempt.warning,
        locked: true,
        lockedUntil: attempt.lockedUntil,
        retryAfterSeconds: attempt.retryAfterSeconds,
        lockoutCount: attempt.lockoutCount,
      });
    }
    return res.status(401).json({
      error: 'Invalid administrator credentials.',
      warning: attempt.warning,
      remainingAttempts: attempt.remainingAttempts,
    });
  }

  if (user.account_status !== 'active') {
    return res.status(403).json({
      error: 'This administrator account has been deactivated. Contact a Super Administrator.',
    });
  }

  resetFailedAttempts(db, `admin:${email}`);
  db.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?").run(user.id);

  const session = createSession(db, {
    userId: user.id,
    rememberMe,
    sessionScope: 'admin',
    userAgent: req.get('User-Agent'),
    ipAddress: req.ip,
  });

  res.cookie(
    ADMIN_SESSION_COOKIE_NAME,
    session.rawToken,
    getCookieOptions(session.maxAgeMs)
  );

  const publicAdmin = formatAdminPublic(user);
  recordAuditLog(db, {
    admin: publicAdmin,
    action: 'ADMIN_LOGIN',
    entityType: 'staff',
    entityId: user.id,
    reference: publicAdmin.roleLabel,
    ipAddress: req.ip,
  });

  return res.json({
    message: `Welcome back, ${user.full_name}.`,
    admin: publicAdmin,
  });
}

export function adminLogout(req, res) {
  const db = getDb();
  if (req.adminSessionToken) {
    revokeSession(db, req.adminSessionToken);
  }
  if (req.adminUser) {
    recordAuditLog(db, {
      admin: req.adminUser,
      action: 'ADMIN_LOGOUT',
      entityType: 'staff',
      entityId: req.adminUser.id,
      ipAddress: req.ip,
    });
  }
  res.clearCookie(ADMIN_SESSION_COOKIE_NAME, { path: '/' });
  return res.json({ message: 'Signed out of Elaré Admin.' });
}

export function getAdminMe(req, res) {
  if (!req.adminUser) {
    return res.json({ admin: null });
  }
  return res.json({
    admin: formatAdminPublic(req.adminUser),
  });
}

export function adminForgotPassword(req, res) {
  const email = normalizeEmail(req.body?.email);
  if (!isValidEmail(email)) {
    return res.status(400).json({ error: 'Please provide a valid email address.' });
  }
  const db = getDb();
  const user = findUserByEmail(db, email);

  if (user && isAdminRole(user.role) && user.account_status === 'active') {
    const rawToken = generateRandomToken(24);
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    db.prepare(
      'INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, ?)'
    ).run(user.id, hashToken(rawToken), expiresAt);
    recordAuditLog(db, {
      admin: formatAdminPublic(user),
      action: 'ADMIN_PASSWORD_RESET_REQUESTED',
      entityType: 'staff',
      entityId: user.id,
      ipAddress: req.ip,
    });
  }

  return res.json({
    message:
      'If an active administrator account exists for that email, reset instructions have been issued to your security team.',
  });
}
