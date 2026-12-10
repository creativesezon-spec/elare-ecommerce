import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  assertPreviewDatabaseUrl,
  resolvePreviewPgSslConfig,
} from './previewGuard.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');

dotenv.config({ path: path.join(ROOT_DIR, '.env') });

const toPositiveInt = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';

const isPreviewMode =
  String(process.env.ELARE_PREVIEW_MODE || '').trim().toLowerCase() === 'true' ||
  process.argv.slice(2).includes('--preview');

if (isPreviewMode) {
  process.env.ELARE_PREVIEW_MODE = 'true';
}

const rawProdDatabaseUrl = String(process.env.DATABASE_URL || '').trim();
const rawTestDatabaseUrl = String(process.env.TEST_DATABASE_URL || '').trim();
const rawPreviewDatabaseUrl = String(process.env.PREVIEW_DATABASE_URL || '').trim();
const pgSslMode = String(process.env.PGSSLMODE || '').trim().toLowerCase();

let activeDatabaseUrl = rawProdDatabaseUrl;
let activePgSsl;
let previewDatabaseMeta = null;

function resolvePgSslConfig(targetUrl) {
  if (!targetUrl || pgSslMode === 'disable') {
    return false;
  }
  const requiresSsl =
    isProduction ||
    pgSslMode === 'require' ||
    pgSslMode === 'verify-full' ||
    /sslmode=(require|verify-full)/i.test(targetUrl);

  if (!requiresSsl) {
    return false;
  }

  return {
    rejectUnauthorized: process.env.PG_SSL_REJECT_UNAUTHORIZED === 'true',
  };
}

if (isPreviewMode) {
  previewDatabaseMeta = assertPreviewDatabaseUrl(rawPreviewDatabaseUrl, {
    prodDatabaseUrl: rawProdDatabaseUrl,
    testDatabaseUrl: rawTestDatabaseUrl,
  });
  activeDatabaseUrl = previewDatabaseMeta.databaseUrl;
  activePgSsl = resolvePreviewPgSslConfig(previewDatabaseMeta);
} else {
  activePgSsl = resolvePgSslConfig(activeDatabaseUrl);
}

export const env = {
  rootDir: ROOT_DIR,
  port: toPositiveInt(process.env.PORT, 5000),
  nodeEnv,
  isProduction,
  isPreviewMode,
  previewDatabaseName: previewDatabaseMeta?.databaseName || null,
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  dbPath: path.resolve(ROOT_DIR, process.env.DB_PATH || './database/elare.db'),
  databaseUrl: activeDatabaseUrl,
  previewDatabaseUrl: rawPreviewDatabaseUrl,
  pgPoolMax: toPositiveInt(process.env.PG_POOL_MAX, 10),
  pgSsl: activePgSsl,
  uploadDir: path.resolve(
    ROOT_DIR,
    process.env.UPLOAD_DIR || './public/images/uploads'
  ),
  cloudinary: {
    cloudName: String(process.env.CLOUDINARY_CLOUD_NAME || '').trim(),
    apiKey: String(process.env.CLOUDINARY_API_KEY || '').trim(),
    apiSecret: String(process.env.CLOUDINARY_API_SECRET || '').trim(),
  },
  sessionSecret:
    process.env.SESSION_SECRET || 'elare-dev-session-secret-replace-in-prod',
  csrfSecret:
    process.env.CSRF_SECRET || 'elare-dev-csrf-secret-replace-in-prod',
  cookieSecure:
    process.env.COOKIE_SECURE === 'true' ||
    (isProduction && process.env.COOKIE_SECURE !== 'false'),
  bcryptRounds: toPositiveInt(process.env.BCRYPT_ROUNDS, 12),
  lockoutDurationsSeconds: [
    toPositiveInt(process.env.LOCKOUT_FIRST_SECONDS, 180),
    toPositiveInt(process.env.LOCKOUT_SECOND_SECONDS, 300),
    toPositiveInt(process.env.LOCKOUT_THIRD_SECONDS, 600),
    toPositiveInt(process.env.LOCKOUT_FOURTH_SECONDS, 1800),
  ],
  initialSuperAdmin: {
    fullName: String(process.env.INITIAL_SUPER_ADMIN_NAME || '').trim(),
    email: String(process.env.INITIAL_SUPER_ADMIN_EMAIL || '').trim().toLowerCase(),
    password: String(process.env.INITIAL_SUPER_ADMIN_PASSWORD || ''),
  },
};
