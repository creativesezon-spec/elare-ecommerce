import { getDb } from '../config/db.js';
import { env } from '../config/env.js';
import {
  createNotification,
  createUser,
  findUserByEmail,
  formatPublicUser,
  updateUserPassword,
} from '../models/userModel.js';
import { createAdminNotification } from '../models/auditModel.js';
import {
  CSRF_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  checkLockoutStatus,
  createSession,
  createSignedCsrfToken,
  generateRandomToken,
  getCookieOptions,
  hashPassword,
  hashToken,
  recordFailedAttempt,
  resetFailedAttempts,
  revokeAllUserSessions,
  revokeSession,
  verifyPassword,
} from '../services/securityService.js';
import {
  isValidEmail,
  sanitizeText,
  validatePasswordStrength,
} from '../middleware/validation.js';

// Precomputed dummy bcrypt hash to equalize timing when user does not exist
const DUMMY_PASSWORD_HASH =
  '$2a$12$R9h/cIPz0gi.URNNX3kh2OPST9/PgBkqquzi.Ss7KIUgO2t0jWMUW';

export function getCsrfToken(req, res) {
  const token = createSignedCsrfToken();
  res.cookie(CSRF_COOKIE_NAME, token, getCookieOptions(24 * 60 * 60 * 1000));
  return res.json({ csrfToken: token });
}

export async function register(req, res) {
  const { fullName, email, password } = req.validated;
  const db = getDb();

  const existing = findUserByEmail(db, email);
  if (existing) {
    return res.status(409).json({
      error: 'Unable to register with this email address. Please sign in or use another email.',
    });
  }

  const passwordHash = await hashPassword(password);
  const user = createUser(db, { fullName, email, passwordHash });

  createNotification(db, {
    userId: user.id,
    type: 'account',
    title: 'Welcome to Elaré',
    message:
      'Your Maison Elaré customer account is ready. Explore our skincare, makeup, and beauty essentials.',
    linkUrl: '/shop',
  });
  createAdminNotification(db, {
    category: 'customer',
    severity: 'info',
    title: 'New Customer Registered',
    message: `${user.full_name} (${user.email}) joined Elaré.`,
    linkUrl: '/admin/customers',
    targetRole: 'super_admin',
  });

  const session = createSession(db, {
    userId: user.id,
    rememberMe: false,
    userAgent: req.get('User-Agent'),
    ipAddress: req.ip,
  });

  res.cookie(
    SESSION_COOKIE_NAME,
    session.rawToken,
    getCookieOptions(session.maxAgeMs)
  );

  return res.status(201).json({
    message: 'Welcome to Elaré! Your account has been created.',
    user: formatPublicUser(user),
  });
}

export async function login(req, res) {
  const { email, password, rememberMe } = req.validated;
  const db = getDb();

  const lockout = checkLockoutStatus(db, email);
  if (lockout.isLocked) {
    return res.status(423).json({
      error:
        'Login is temporarily locked due to multiple unsuccessful attempts. Please wait until the countdown expires.',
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

  if (!user || !passwordMatches) {
    const attempt = recordFailedAttempt(db, email, req.ip);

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
      error: 'Invalid email or password.',
      warning: attempt.warning,
      remainingAttempts: attempt.remainingAttempts,
      failedAttempts: attempt.failedAttempts,
    });
  }

  if (user.account_status && user.account_status !== 'active') {
    return res.status(403).json({
      error: 'Your account has been deactivated. Please contact concierge support.',
    });
  }

  resetFailedAttempts(db, email);
  db.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?").run(user.id);

  const session = createSession(db, {
    userId: user.id,
    rememberMe,
    userAgent: req.get('User-Agent'),
    ipAddress: req.ip,
  });

  res.cookie(
    SESSION_COOKIE_NAME,
    session.rawToken,
    getCookieOptions(session.maxAgeMs)
  );

  return res.json({
    message: 'Signed in successfully.',
    user: formatPublicUser(user),
  });
}

export function logout(req, res) {
  const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
  if (rawToken) {
    const db = getDb();
    revokeSession(db, rawToken);
  }
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: 'lax',
    path: '/',
  });
  return res.json({ message: 'Signed out successfully.' });
}

export function getMe(req, res) {
  return res.json({ user: req.user || null });
}

export function forgotPassword(req, res) {
  const email = sanitizeText(req.body?.email, 160).toLowerCase();
  if (!isValidEmail(email)) {
    return res
      .status(400)
      .json({ error: 'Please enter a valid email address.' });
  }

  const db = getDb();
  const user = findUserByEmail(db, email);

  if (user) {
    const rawResetToken = generateRandomToken(32);
    const tokenHash = hashToken(rawResetToken);
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

    db.prepare(`
      INSERT INTO password_resets (user_id, token_hash, expires_at)
      VALUES (?, ?, ?)
    `).run(user.id, tokenHash, expiresAt);

    if (!env.isProduction) {
      console.info(
        `[Elaré Dev Password Reset] Reset URL for ${user.email}: ${env.clientOrigin}/reset-password?token=${rawResetToken}`
      );
    }
  }

  return res.json({
    message:
      'If an account exists for that email address, a secure password reset link has been generated (expires in 15 minutes).',
  });
}

export async function resetPassword(req, res) {
  const token = sanitizeText(req.body?.token, 128);
  const newPassword = req.body?.newPassword;
  const confirmPassword = req.body?.confirmPassword;

  if (!token) {
    return res.status(400).json({ error: 'Reset token is required.' });
  }

  const pwError = validatePasswordStrength(newPassword);
  if (pwError) {
    return res.status(400).json({ error: pwError });
  }
  if (newPassword !== confirmPassword) {
    return res.status(400).json({ error: 'Passwords do not match.' });
  }

  const db = getDb();
  const tokenHash = hashToken(token);
  const resetRow = db
    .prepare(`
      SELECT pr.id, pr.user_id, pr.expires_at, pr.used_at, u.email
      FROM password_resets pr
      JOIN users u ON u.id = pr.user_id
      WHERE pr.token_hash = ?
    `)
    .get(tokenHash);

  if (
    !resetRow ||
    resetRow.used_at ||
    Date.parse(resetRow.expires_at) <= Date.now()
  ) {
    return res
      .status(400)
      .json({ error: 'This password reset link is invalid or has expired.' });
  }

  const newHash = await hashPassword(newPassword);
  updateUserPassword(db, resetRow.user_id, newHash);
  db.prepare(
    "UPDATE password_resets SET used_at = datetime('now') WHERE id = ?"
  ).run(resetRow.id);

  revokeAllUserSessions(db, resetRow.user_id);
  resetFailedAttempts(db, resetRow.email);

  return res.json({
    message: 'Your password has been reset. Please sign in with your new password.',
  });
}
