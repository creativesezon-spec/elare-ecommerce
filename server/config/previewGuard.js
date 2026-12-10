const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

const FORBIDDEN_PREVIEW_DB_NAMES = new Set([
  'elare_db',
  'elare_ecommerce',
  'elare_test',
]);

export function isLoopbackHostname(hostname) {
  return LOOPBACK_HOSTS.has(String(hostname || '').trim().toLowerCase());
}

/**
 * Validates that local preview mode uses an isolated PREVIEW_DATABASE_URL
 * and can never fall back to production or test databases.
 */
export function assertPreviewDatabaseUrl(
  previewDatabaseUrl,
  { prodDatabaseUrl = '', testDatabaseUrl = '', requireExactTargetName = null } = {}
) {
  const candidate = String(previewDatabaseUrl || '').trim();
  if (!candidate) {
    throw new Error(
      'PREVIEW_DATABASE_URL is not configured. Refusing to fall back to production DATABASE_URL in preview mode.'
    );
  }

  let parsedPreview;
  try {
    parsedPreview = new URL(candidate);
  } catch {
    throw new Error('PREVIEW_DATABASE_URL must be a valid PostgreSQL connection URI.');
  }

  if (!['postgres:', 'postgresql:'].includes(parsedPreview.protocol)) {
    throw new Error('PREVIEW_DATABASE_URL must use the postgresql:// or postgres:// protocol.');
  }

  const previewDbName = decodeURIComponent(parsedPreview.pathname.replace(/^\/+/, ''))
    .trim()
    .toLowerCase();
  if (!previewDbName) {
    throw new Error('PREVIEW_DATABASE_URL must explicitly specify a database name.');
  }

  if (FORBIDDEN_PREVIEW_DB_NAMES.has(previewDbName)) {
    throw new Error(
      `Refusing to use "${previewDbName}" in preview mode. Use an isolated preview database such as "elare_preview".`
    );
  }

  if (requireExactTargetName && previewDbName !== requireExactTargetName.toLowerCase()) {
    throw new Error(
      `Preview target database must be "${requireExactTargetName}", got "${previewDbName}".`
    );
  }

  const checkCollision = (otherUrl, label) => {
    const other = String(otherUrl || '').trim();
    if (!other) return;
    if (candidate === other) {
      throw new Error(
        `PREVIEW_DATABASE_URL matches ${label}. Configure a separate local preview database.`
      );
    }
    try {
      const parsedOther = new URL(other);
      const otherDbName = decodeURIComponent(parsedOther.pathname.replace(/^\/+/, ''))
        .trim()
        .toLowerCase();
      const previewHost = parsedPreview.hostname.toLowerCase();
      const otherHost = parsedOther.hostname.toLowerCase();
      const previewPort = parsedPreview.port || '5432';
      const otherPort = parsedOther.port || '5432';
      if (previewHost === otherHost && previewPort === otherPort && previewDbName === otherDbName) {
        throw new Error(
          `PREVIEW_DATABASE_URL targets the same host, port, and database as ${label}.`
        );
      }
    } catch (err) {
      if (err.message.includes('same host, port, and database')) {
        throw err;
      }
    }
  };

  checkCollision(prodDatabaseUrl, 'production DATABASE_URL');
  checkCollision(testDatabaseUrl, 'TEST_DATABASE_URL');

  return {
    databaseUrl: candidate,
    databaseName: previewDbName,
    host: parsedPreview.host,
    hostname: parsedPreview.hostname.toLowerCase(),
  };
}

/**
 * Resolves PostgreSQL SSL settings for local preview connections:
 * disables SSL on loopback hosts unless explicitly required via URL query or PREVIEW_PGSSLMODE.
 */
export function resolvePreviewPgSslConfig(
  previewMeta,
  {
    previewSslMode = process.env.PREVIEW_PGSSLMODE || '',
    rejectUnauthorized = process.env.PG_SSL_REJECT_UNAUTHORIZED === 'true',
  } = {}
) {
  if (!previewMeta) return false;
  const mode = String(previewSslMode || '').trim().toLowerCase();
  const explicitUrlSsl = /sslmode=(require|verify-full)/i.test(previewMeta.databaseUrl);

  if (mode === 'disable') {
    return false;
  }
  if (mode === 'require' || mode === 'verify-full' || explicitUrlSsl) {
    return { rejectUnauthorized: Boolean(rejectUnauthorized) };
  }
  if (isLoopbackHostname(previewMeta.hostname)) {
    return false;
  }

  return { rejectUnauthorized: Boolean(rejectUnauthorized) };
}
