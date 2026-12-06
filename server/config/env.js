import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');

dotenv.config({ path: path.join(ROOT_DIR, '.env') });

const toPositiveInt = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

export const env = {
  rootDir: ROOT_DIR,
  port: toPositiveInt(process.env.PORT, 5000),
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  dbPath: path.resolve(ROOT_DIR, process.env.DB_PATH || './database/elare.db'),
  sessionSecret:
    process.env.SESSION_SECRET || 'elare-dev-session-secret-replace-in-prod',
  csrfSecret:
    process.env.CSRF_SECRET || 'elare-dev-csrf-secret-replace-in-prod',
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  bcryptRounds: toPositiveInt(process.env.BCRYPT_ROUNDS, 12),
  lockoutDurationsSeconds: [
    toPositiveInt(process.env.LOCKOUT_FIRST_SECONDS, 180),
    toPositiveInt(process.env.LOCKOUT_SECOND_SECONDS, 300),
    toPositiveInt(process.env.LOCKOUT_THIRD_SECONDS, 600),
    toPositiveInt(process.env.LOCKOUT_FOURTH_SECONDS, 1800),
  ],
};
