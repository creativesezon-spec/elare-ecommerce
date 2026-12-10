import { getPool } from '../config/db.js';
import {
  CSRF_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  getSessionUser,
  verifySignedCsrfToken,
} from '../services/securityService.js';

export async function attachUser(req, res, next) {
  try {
    const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
    if (rawToken) {
      const pool = getPool();
      const user = await getSessionUser(pool, rawToken, 'customer');
      if (user) {
        req.user = user;
        req.sessionToken = rawToken;
      }
    }
  } catch {
    // Do not leak internal errors during optional session lookup
  }
  next();
}

export function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({
      error: 'Authentication required. Please sign in to continue.',
    });
  }
  return next();
}

export function requireCsrf(req, res, next) {
  const safeMethods = ['GET', 'HEAD', 'OPTIONS'];
  if (safeMethods.includes(req.method)) {
    return next();
  }

  const cookieToken = req.cookies?.[CSRF_COOKIE_NAME];
  const headerToken = req.get('X-CSRF-Token');

  if (
    !cookieToken ||
    !headerToken ||
    cookieToken !== headerToken ||
    !verifySignedCsrfToken(headerToken)
  ) {
    return res.status(403).json({
      error: 'Invalid or missing security token. Please refresh and try again.',
      code: 'CSRF_INVALID',
    });
  }

  return next();
}
