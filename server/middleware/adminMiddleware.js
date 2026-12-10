import { getPool } from '../config/db.js';
import { hasPermission, isAdminRole } from '../config/roles.js';
import {
  ADMIN_SESSION_COOKIE_NAME,
  getSessionUser,
} from '../services/securityService.js';

export async function attachAdmin(req, res, next) {
  try {
    const rawToken = req.cookies?.[ADMIN_SESSION_COOKIE_NAME];
    if (rawToken) {
      const pool = getPool();
      const admin = await getSessionUser(pool, rawToken, 'admin');
      if (admin && isAdminRole(admin.role) && admin.accountStatus === 'active') {
        req.adminUser = admin;
        req.adminSessionToken = rawToken;
      }
    }
  } catch {
    // Ignore optional lookup errors cleanly
  }
  next();
}

export function requireAdmin(req, res, next) {
  if (!req.adminUser) {
    return res.status(401).json({
      error: 'Administrator authentication required.',
    });
  }
  if (!isAdminRole(req.adminUser.role) || req.adminUser.accountStatus !== 'active') {
    return res.status(403).json({
      error: 'Administrator access denied.',
    });
  }
  return next();
}

export function authorizePermission(...requiredPermissions) {
  return (req, res, next) => {
    if (!req.adminUser || !isAdminRole(req.adminUser.role)) {
      return res.status(401).json({ error: 'Administrator authentication required.' });
    }
    if (!hasPermission(req.adminUser.role, requiredPermissions)) {
      return res.status(403).json({
        error: 'You do not have permission to perform this administrative action.',
      });
    }
    return next();
  };
}
