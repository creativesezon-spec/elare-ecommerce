import { getPool, query, queryOne, withTransaction } from '../config/db.js';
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
  const pool = getPool();

  const existing = await findUserByEmail(pool, email);
  if (existing) {
    return res.status(409).json({
      error: 'Unable to register with this email address. Please sign in or use another email.',
    });
  }

  const passwordHash = await hashPassword(password);

  const { user, session } = await withTransaction(
    async (client) => {
      // Re-check inside transaction in case of concurrent registration
      const conflictCheck = await findUserByEmail(client, email);
      if (conflictCheck) {
        const err = new Error(
          'Unable to register with this email address. Please sign in or use another email.'
        );
        err.statusCode = 409;
        throw err;
      }

      const createdUser = await createUser(client, {
        fullName,
        email,
        passwordHash,
      });

      await createNotification(client, {
        userId: createdUser.id,
        type: 'account',
        title: 'Welcome to Elaré',
        message:
          'Your Maison Elaré customer account is ready. Explore our skincare, makeup, and beauty essentials.',
        linkUrl: '/shop',
      });
      await createAdminNotification(client, {
        category: 'customer',
        severity: 'info',
        title: 'New Customer Registered',
        message: `${createdUser.full_name} (${createdUser.email}) joined Elaré.`,
        linkUrl: '/admin/customers',
        targetRole: 'super_admin',
      });

      const createdSession = await createSession(client, {
        userId: createdUser.id,
        rememberMe: false,
        sessionScope: 'customer',
        userAgent: req.get('User-Agent'),
        ipAddress: req.ip,
      });

      return { user: createdUser, session: createdSession };
    },
    { executor: pool }
  ).catch((err) => {
    if (err.code === '23505') {
      const dupErr = new Error(
        'Unable to register with this email address. Please sign in or use another email.'
      );
      dupErr.statusCode = 409;
      throw dupErr;
    }
    throw err;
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
  const pool = getPool();

  const lockout = await checkLockoutStatus(pool, email);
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

  const user = await findUserByEmail(pool, email);
  const passwordMatches = await verifyPassword(
    password,
    user ? user.password_hash : DUMMY_PASSWORD_HASH
  );

  if (!user || !passwordMatches) {
    const attempt = await recordFailedAttempt(pool, email, req.ip);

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

  const session = await withTransaction(
    async (client) => {
      await resetFailedAttempts(client, email);
      await query(
        'UPDATE users SET last_login_at = NOW() WHERE id = $1',
        [user.id],
        client
      );
      return createSession(client, {
        userId: user.id,
        rememberMe,
        sessionScope: 'customer',
        userAgent: req.get('User-Agent'),
        ipAddress: req.ip,
      });
    },
    { executor: pool }
  );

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

export async function logout(req, res) {
  const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
  if (rawToken) {
    try {
      const pool = getPool();
      await revokeSession(pool, rawToken);
    } catch {
      // Clear client cookie even if session record already expired/removed
    }
  }
  res.clearCookie(SESSION_COOKIE_NAME, getCookieOptions());
  return res.json({ message: 'Signed out successfully.' });
}

export function getMe(req, res) {
  return res.json({ user: req.user || null });
}

export async function forgotPassword(req, res) {
  const email = sanitizeText(req.body?.email, 160).toLowerCase();
  if (!isValidEmail(email)) {
    return res
      .status(400)
      .json({ error: 'Please enter a valid email address.' });
  }

  const pool = getPool();
  const user = await findUserByEmail(pool, email);

  if (user) {
    const rawResetToken = generateRandomToken(32);
    const tokenHash = hashToken(rawResetToken);
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

    await query(
      `INSERT INTO password_resets (user_id, token_hash, expires_at)
       VALUES ($1, $2, $3)`,
      [user.id, tokenHash, expiresAt],
      pool
    );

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

  const pool = getPool();
  const tokenHash = hashToken(token);
  const newHash = await hashPassword(newPassword);

  const result = await withTransaction(
    async (client) => {
      const resetRow = await queryOne(
        `SELECT pr.id, pr.user_id, pr.expires_at, pr.used_at, u.email
         FROM password_resets pr
         JOIN users u ON u.id = pr.user_id
         WHERE pr.token_hash = $1
         FOR UPDATE OF pr`,
        [tokenHash],
        client
      );

      const expiresMs = resetRow?.expires_at
        ? resetRow.expires_at instanceof Date
          ? resetRow.expires_at.getTime()
          : Date.parse(resetRow.expires_at)
        : 0;

      if (!resetRow || resetRow.used_at || expiresMs <= Date.now()) {
        return { invalid: true };
      }

      await updateUserPassword(client, resetRow.user_id, newHash);
      await query(
        'UPDATE password_resets SET used_at = NOW() WHERE id = $1',
        [resetRow.id],
        client
      );
      await revokeAllUserSessions(client, resetRow.user_id);
      await resetFailedAttempts(client, resetRow.email);
      return { invalid: false };
    },
    { executor: pool }
  );

  if (result.invalid) {
    return res
      .status(400)
      .json({ error: 'This password reset link is invalid or has expired.' });
  }

  return res.json({
    message: 'Your password has been reset. Please sign in with your new password.',
  });
}
