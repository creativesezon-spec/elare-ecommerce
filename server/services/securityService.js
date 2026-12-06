import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';

export const SESSION_COOKIE_NAME = 'elare_sid';
export const ADMIN_SESSION_COOKIE_NAME = 'elare_admin_sid';
export const CSRF_COOKIE_NAME = 'elare_csrf';

export function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

export async function hashPassword(plainPassword) {
  return bcrypt.hash(plainPassword, env.bcryptRounds);
}

export async function verifyPassword(plainPassword, passwordHash) {
  if (!passwordHash || typeof plainPassword !== 'string') {
    return false;
  }
  return bcrypt.compare(plainPassword, passwordHash);
}

export function generateRandomToken(byteLength = 32) {
  return crypto.randomBytes(byteLength).toString('hex');
}

export function hashToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
}

export function createSignedCsrfToken() {
  const nonce = generateRandomToken(24);
  const signature = crypto
    .createHmac('sha256', env.csrfSecret)
    .update(nonce)
    .digest('hex');
  return `${nonce}.${signature}`;
}

export function verifySignedCsrfToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) {
    return false;
  }
  const [nonce, providedSig] = token.split('.');
  if (!nonce || !providedSig) return false;
  const expectedSig = crypto
    .createHmac('sha256', env.csrfSecret)
    .update(nonce)
    .digest('hex');
  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Progressive lockout durations:
 * 1st lockout: 3 minutes (180s)
 * 2nd lockout: 5 minutes (300s)
 * 3rd lockout: 10 minutes (600s)
 * 4th+ lockouts: 30 minutes (1800s)
 */
export function getLockoutDurationSeconds(lockoutCount) {
  const durations = env.lockoutDurationsSeconds;
  const index = Math.min(Math.max(lockoutCount - 1, 0), durations.length - 1);
  return durations[index];
}

export function formatDurationLabel(seconds) {
  if (seconds >= 60) {
    const mins = Math.ceil(seconds / 60);
    return `${mins} minute${mins === 1 ? '' : 's'}`;
  }
  return `${seconds} second${seconds === 1 ? '' : 's'}`;
}

export function checkLockoutStatus(db, email) {
  const normalized = normalizeEmail(email);
  if (!normalized) {
    return {
      isLocked: false,
      lockedUntil: null,
      retryAfterSeconds: 0,
      lockoutCount: 0,
      failedAttempts: 0,
    };
  }

  const row = db
    .prepare(
      'SELECT email, failed_attempts, lockout_count, locked_until FROM auth_lockouts WHERE email = ?'
    )
    .get(normalized);

  if (!row) {
    return {
      isLocked: false,
      lockedUntil: null,
      retryAfterSeconds: 0,
      lockoutCount: 0,
      failedAttempts: 0,
    };
  }

  if (row.locked_until) {
    const lockedUntilMs = Date.parse(row.locked_until);
    const nowMs = Date.now();
    if (Number.isFinite(lockedUntilMs) && lockedUntilMs > nowMs) {
      return {
        isLocked: true,
        lockedUntil: row.locked_until,
        retryAfterSeconds: Math.max(1, Math.ceil((lockedUntilMs - nowMs) / 1000)),
        lockoutCount: row.lockout_count,
        failedAttempts: row.failed_attempts,
      };
    }
  }

  return {
    isLocked: false,
    lockedUntil: null,
    retryAfterSeconds: 0,
    lockoutCount: row.lockout_count,
    failedAttempts: row.failed_attempts,
  };
}

export function recordFailedAttempt(db, email, ipAddress = null) {
  const normalized = normalizeEmail(email);
  const nowIso = new Date().toISOString();

  const existing = db
    .prepare(
      'SELECT failed_attempts, lockout_count, locked_until FROM auth_lockouts WHERE email = ?'
    )
    .get(normalized);

  const nextAttempts = (existing?.failed_attempts || 0) + 1;
  const currentLockoutCount = existing?.lockout_count || 0;

  if (nextAttempts >= 5) {
    const nextLockoutCount = currentLockoutCount + 1;
    const durationSeconds = getLockoutDurationSeconds(nextLockoutCount);
    const lockedUntilIso = new Date(
      Date.now() + durationSeconds * 1000
    ).toISOString();

    db.prepare(`
      INSERT INTO auth_lockouts (email, failed_attempts, lockout_count, locked_until, last_attempt_at, last_ip)
      VALUES (?, 5, ?, ?, ?, ?)
      ON CONFLICT(email) DO UPDATE SET
        failed_attempts = 5,
        lockout_count = excluded.lockout_count,
        locked_until = excluded.locked_until,
        last_attempt_at = excluded.last_attempt_at,
        last_ip = excluded.last_ip
    `).run(normalized, nextLockoutCount, lockedUntilIso, nowIso, ipAddress);

    return {
      locked: true,
      failedAttempts: 5,
      remainingAttempts: 0,
      lockoutCount: nextLockoutCount,
      retryAfterSeconds: durationSeconds,
      lockedUntil: lockedUntilIso,
      warning: `Too many unsuccessful login attempts. Login has been temporarily locked for ${formatDurationLabel(durationSeconds)}.`,
    };
  }

  db.prepare(`
    INSERT INTO auth_lockouts (email, failed_attempts, lockout_count, locked_until, last_attempt_at, last_ip)
    VALUES (?, ?, ?, NULL, ?, ?)
    ON CONFLICT(email) DO UPDATE SET
      failed_attempts = excluded.failed_attempts,
      locked_until = NULL,
      last_attempt_at = excluded.last_attempt_at,
      last_ip = excluded.last_ip
  `).run(normalized, nextAttempts, currentLockoutCount, nowIso, ipAddress);

  let warning = null;
  const remainingAttempts = 5 - nextAttempts;

  if (nextAttempts === 3) {
    warning =
      'Security Notice: We noticed multiple unsuccessful login attempts. You have only 2 attempts remaining before your account is temporarily locked.';
  } else if (nextAttempts === 4) {
    warning =
      'Security Notice: Multiple unsuccessful login attempts detected. You have only 1 attempt remaining before your account is temporarily locked.';
  }

  return {
    locked: false,
    failedAttempts: nextAttempts,
    remainingAttempts,
    lockoutCount: currentLockoutCount,
    retryAfterSeconds: 0,
    lockedUntil: null,
    warning,
  };
}

export function resetFailedAttempts(db, email) {
  const normalized = normalizeEmail(email);
  if (!normalized) return;
  db.prepare('DELETE FROM auth_lockouts WHERE email = ?').run(normalized);
}

export function createSession(
  db,
  { userId, rememberMe = false, userAgent = '', ipAddress = '', sessionScope = 'customer' }
) {
  const rawToken = generateRandomToken(32);
  const tokenHash = hashToken(rawToken);
  const maxAgeMs = rememberMe
    ? 30 * 24 * 60 * 60 * 1000
    : 24 * 60 * 60 * 1000;
  const expiresAt = new Date(Date.now() + maxAgeMs).toISOString();

  db.prepare(`
    INSERT INTO sessions (user_id, token_hash, session_scope, remember_me, user_agent, ip_address, expires_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    userId,
    tokenHash,
    sessionScope,
    rememberMe ? 1 : 0,
    String(userAgent || '').slice(0, 255),
    String(ipAddress || '').slice(0, 64),
    expiresAt
  );

  return { rawToken, expiresAt, maxAgeMs };
}

export function getSessionUser(db, rawToken, requiredScope = 'customer') {
  if (!rawToken || typeof rawToken !== 'string') {
    return null;
  }
  const tokenHash = hashToken(rawToken);
  const row = db
    .prepare(`
      SELECT
        s.id AS session_id,
        s.expires_at,
        s.remember_me,
        s.session_scope,
        u.id,
        u.full_name,
        u.email,
        u.phone,
        u.notify_orders,
        u.notify_promos,
        u.role,
        u.account_status,
        u.last_login_at,
        u.created_at
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?
    `)
    .get(tokenHash);

  if (!row) return null;

  if (requiredScope && row.session_scope !== requiredScope) {
    return null;
  }

  if (row.account_status && row.account_status !== 'active') {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(row.session_id);
    return null;
  }

  const expiresMs = Date.parse(row.expires_at);
  if (!Number.isFinite(expiresMs) || expiresMs <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(row.session_id);
    return null;
  }

  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    phone: row.phone || '',
    notifyOrders: Boolean(row.notify_orders),
    notifyPromos: Boolean(row.notify_promos),
    role: row.role,
    accountStatus: row.account_status || 'active',
    lastLoginAt: row.last_login_at || null,
    createdAt: row.created_at,
    sessionId: row.session_id,
  };
}

export function revokeSession(db, rawToken) {
  if (!rawToken) return;
  const tokenHash = hashToken(rawToken);
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
}

export function revokeAllUserSessions(db, userId) {
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
}

export function getCookieOptions(maxAgeMs) {
  return {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: 'lax',
    path: '/',
    ...(typeof maxAgeMs === 'number' ? { maxAge: maxAgeMs } : {}),
  };
}
