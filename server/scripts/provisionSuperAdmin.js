import readline from 'node:readline';
import { pathToFileURL } from 'node:url';
import bcrypt from 'bcryptjs';
import pg from 'pg';
import { env } from '../config/env.js';
import {
  assertPreviewDatabaseUrl,
  resolvePreviewPgSslConfig,
} from '../config/previewGuard.js';
import { ADMIN_ROLES } from '../config/roles.js';
import {
  isValidEmail,
  sanitizeText,
  validatePasswordStrength,
} from '../middleware/validation.js';

const { Pool } = pg;

// Dedicated PostgreSQL advisory lock key for one-time admin provisioning
const PROVISION_LOCK_KEY = 74820195;

function promptText(rl, label) {
  return new Promise((resolve) => {
    rl.question(label, (answer) => resolve(answer));
  });
}

function promptHiddenPassword(label) {
  return new Promise((resolve) => {
    process.stdout.write(label);
    const stdin = process.stdin;
    const wasRaw = Boolean(stdin.isRaw);
    if (stdin.isTTY && typeof stdin.setRawMode === 'function') {
      stdin.setRawMode(true);
    }
    stdin.resume();

    let value = '';
    const onData = (chunk) => {
      const str = chunk.toString('utf8');
      for (const ch of str) {
        if (ch === '\r' || ch === '\n') {
          if (stdin.isTTY && typeof stdin.setRawMode === 'function') {
            stdin.setRawMode(wasRaw);
          }
          stdin.pause();
          stdin.removeListener('data', onData);
          process.stdout.write('\n');
          resolve(value);
          return;
        }
        if (ch === '\u0003') {
          if (stdin.isTTY && typeof stdin.setRawMode === 'function') {
            stdin.setRawMode(wasRaw);
          }
          process.stdout.write('\n');
          process.exit(130);
        }
        if (ch === '\u007f' || ch === '\b') {
          value = value.slice(0, -1);
        } else {
          value += ch;
        }
      }
    };
    stdin.on('data', onData);
  });
}

async function resolveCredentialsInteractively() {
  if (!process.stdin.isTTY) {
    throw new Error(
      'Missing INITIAL_SUPER_ADMIN_NAME, INITIAL_SUPER_ADMIN_EMAIL, or INITIAL_SUPER_ADMIN_PASSWORD in environment, and stdin is not interactive.'
    );
  }

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  try {
    const fullName = await promptText(rl, 'Initial Super Admin Full Name: ');
    const email = await promptText(rl, 'Initial Super Admin Email: ');
    rl.close();

    const password = await promptHiddenPassword(
      'Initial Super Admin Password (min 8 chars, upper, lower, number): '
    );
    const confirmPassword = await promptHiddenPassword('Confirm Password: ');

    if (password !== confirmPassword) {
      throw new Error('Passwords do not match.');
    }

    return {
      fullName: sanitizeText(fullName, 100),
      email: sanitizeText(email, 160).toLowerCase(),
      password,
      source: 'interactive_cli',
    };
  } catch (err) {
    rl.close();
    throw err;
  }
}

/**
 * Provisions the single initial Super Administrator inside PostgreSQL.
 * Permanently refuses to run once any administrator account exists.
 */
export async function provisionInitialSuperAdmin(
  pool,
  { fullName, email, password, source = 'env' }
) {
  const cleanName = sanitizeText(fullName, 100);
  const cleanEmail = sanitizeText(email, 160).toLowerCase();

  if (cleanName.length < 2) {
    throw new Error('Initial Super Admin full name must be at least 2 characters.');
  }
  if (!isValidEmail(cleanEmail)) {
    throw new Error('Please supply a valid Initial Super Admin email address.');
  }
  const pwError = validatePasswordStrength(password);
  if (pwError) {
    throw new Error(`Initial Super Admin password policy error: ${pwError}`);
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
    await client.query('SELECT pg_advisory_xact_lock($1)', [PROVISION_LOCK_KEY]);

    const schemaCheck = await client.query(
      "SELECT to_regclass('public.users') AS users_tbl, to_regclass('public.audit_logs') AS audit_tbl"
    );
    if (!schemaCheck.rows[0]?.users_tbl || !schemaCheck.rows[0]?.audit_tbl) {
      throw new Error(
        'PostgreSQL schema is not initialized yet (users/audit_logs tables missing). Apply database/schema-pg.sql first.'
      );
    }

    const adminCountRes = await client.query(
      'SELECT COUNT(*)::int AS admin_count FROM users WHERE role = ANY($1::text[])',
      [ADMIN_ROLES]
    );
    if (adminCountRes.rows[0].admin_count > 0) {
      throw new Error(
        'One-time Super Administrator provisioning is permanently locked because an administrator account already exists. Create additional staff via the Super Admin Staff Management portal (/admin/staff).'
      );
    }

    const emailCheck = await client.query(
      'SELECT id, role FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1',
      [cleanEmail]
    );
    if (emailCheck.rows.length > 0) {
      throw new Error(
        'An existing non-administrator account already uses this email address. Supply a dedicated administrator email.'
      );
    }

    const passwordHash = await bcrypt.hash(password, env.bcryptRounds);
    const insertRes = await client.query(
      `INSERT INTO users (full_name, email, password_hash, role, account_status)
       VALUES ($1, $2, $3, 'super_admin', 'active')
       RETURNING id, full_name, email, role, created_at`,
      [cleanName, cleanEmail, passwordHash]
    );
    const createdAdmin = insertRes.rows[0];

    await client.query(
      `INSERT INTO audit_logs (
        admin_id, admin_name, admin_role, action, entity_type, entity_id,
        new_value, reference, ip_address
      ) VALUES ($1, $2, 'super_admin', 'INITIAL_SUPER_ADMIN_PROVISIONED', 'staff', $3, $4, $5, '127.0.0.1')`,
      [
        createdAdmin.id,
        createdAdmin.full_name,
        String(createdAdmin.id),
        JSON.stringify({
          fullName: createdAdmin.full_name,
          email: createdAdmin.email,
          role: 'super_admin',
          source,
        }),
        createdAdmin.email,
      ]
    );

    await client.query('COMMIT');
    return createdAdmin;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export function resolveProvisionTarget({
  argv = process.argv.slice(2),
  envObj = env,
  prodDatabaseUrl = process.env.DATABASE_URL || '',
  testDatabaseUrl = process.env.TEST_DATABASE_URL || '',
} = {}) {
  const isPreview = argv.includes('--preview') || Boolean(envObj.isPreviewMode);
  if (isPreview) {
    const previewMeta = assertPreviewDatabaseUrl(envObj.previewDatabaseUrl, {
      prodDatabaseUrl,
      testDatabaseUrl,
      requireExactTargetName: 'elare_preview',
    });
    return {
      isPreview: true,
      connectionString: previewMeta.databaseUrl,
      pgSsl: resolvePreviewPgSslConfig(previewMeta),
      databaseName: previewMeta.databaseName,
    };
  }
  return {
    isPreview: false,
    connectionString: envObj.databaseUrl,
    pgSsl: envObj.pgSsl,
    databaseName: null,
  };
}

async function main() {
  const target = resolveProvisionTarget();
  const targetConnectionString = target.connectionString;
  const targetPgSsl = target.pgSsl;

  if (!targetConnectionString) {
    console.error(
      '[Elaré Provision] Error: Target PostgreSQL connection string must be configured to provision the Super Administrator.'
    );
    process.exit(1);
  }

  const usePrompt = process.argv.includes('--prompt');
  const hasEnvCreds = Boolean(
    env.initialSuperAdmin.fullName &&
      env.initialSuperAdmin.email &&
      env.initialSuperAdmin.password
  );

  let creds;
  try {
    if (!usePrompt && hasEnvCreds) {
      creds = {
        fullName: env.initialSuperAdmin.fullName,
        email: env.initialSuperAdmin.email,
        password: env.initialSuperAdmin.password,
        source: 'env',
      };
    } else {
      creds = await resolveCredentialsInteractively();
    }
  } catch (err) {
    console.error(`[Elaré Provision] ${err.message}`);
    process.exit(1);
  }

  const pool = new Pool({
    connectionString: targetConnectionString,
    max: 2,
    ssl: targetPgSsl,
  });

  try {
    const admin = await provisionInitialSuperAdmin(pool, creds);
    console.log(
      `[Elaré Provision] Initial Super Administrator created cleanly: ${admin.full_name} <${admin.email}> (id=${admin.id}, role=${admin.role}).`
    );
    if (creds.source === 'env') {
      console.log(
        '[Elaré Provision] Security Reminder: Remove INITIAL_SUPER_ADMIN_PASSWORD (and INITIAL_SUPER_ADMIN_*) from runtime environment variables now that initial setup is complete.'
      );
    }
  } catch (err) {
    console.error(`[Elaré Provision] ${err.message}`);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  main();
}
