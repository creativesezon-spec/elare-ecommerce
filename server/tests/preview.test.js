import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import {
  assertPreviewDatabaseUrl,
  isLoopbackHostname,
  resolvePreviewPgSslConfig,
} from '../config/previewGuard.js';
import { runSqliteToPostgresMigration } from '../scripts/migrateSqliteToPostgres.js';
import { resolveProvisionTarget } from '../scripts/provisionSuperAdmin.js';

const FAKE_PROD_URL = 'postgresql://u_prod:pw_prod@render.example.com:5432/elare_db';
const FAKE_TEST_URL = 'postgresql://u_local:pw_local@localhost:5432/elare_test';
const FAKE_PREVIEW_URL = 'postgresql://u_local:pw_local@localhost:5432/elare_preview';

test('Preview guard blocks empty PREVIEW_DATABASE_URL without falling back to DATABASE_URL', () => {
  assert.throws(
    () =>
      assertPreviewDatabaseUrl('', {
        prodDatabaseUrl: FAKE_PROD_URL,
        testDatabaseUrl: FAKE_TEST_URL,
      }),
    /PREVIEW_DATABASE_URL is not configured/i
  );
});

test('Preview guard rejects elare_db, elare_ecommerce, elare_test, and collisions', () => {
  for (const forbidden of [
    'postgresql://u:p@localhost:5432/elare_db',
    'postgresql://u:p@localhost:5432/elare%5Fdb',
    'postgresql://u:p@localhost:5432/elare_ecommerce',
    'postgresql://u:p@localhost:5432/elare_test',
    'postgresql://u:p@localhost:5432/elare%5Ftest',
  ]) {
    assert.throws(
      () =>
        assertPreviewDatabaseUrl(forbidden, {
          prodDatabaseUrl: FAKE_PROD_URL,
          testDatabaseUrl: FAKE_TEST_URL,
        }),
      /Refusing to use/i
    );
  }

  // Matches DATABASE_URL even with custom name
  assert.throws(
    () =>
      assertPreviewDatabaseUrl(
        'postgresql://u2:p2@render.example.com/custom_prod',
        {
          prodDatabaseUrl: 'postgresql://u1:p1@render.example.com:5432/custom_prod',
          testDatabaseUrl: FAKE_TEST_URL,
        }
      ),
    /same host, port, and database/i
  );

  // Matches TEST_DATABASE_URL even with custom name
  assert.throws(
    () =>
      assertPreviewDatabaseUrl(
        'postgresql://u2:p2@127.0.0.1/custom_test',
        {
          prodDatabaseUrl: FAKE_PROD_URL,
          testDatabaseUrl: 'postgresql://u1:p1@127.0.0.1:5432/custom_test',
        }
      ),
    /same host, port, and database/i
  );

  const ok = assertPreviewDatabaseUrl(FAKE_PREVIEW_URL, {
    prodDatabaseUrl: FAKE_PROD_URL,
    testDatabaseUrl: FAKE_TEST_URL,
    requireExactTargetName: 'elare_preview',
  });
  assert.equal(ok.databaseName, 'elare_preview');
  assert.equal(ok.hostname, 'localhost');
});

test('Preview SSL config disables TLS on loopback hosts unless explicitly configured', () => {
  for (const hostToken of ['localhost', '127.0.0.1', '[::1]']) {
    const meta = assertPreviewDatabaseUrl(
      `postgresql://u:p@${hostToken}:5432/elare_preview`,
      { prodDatabaseUrl: FAKE_PROD_URL, testDatabaseUrl: FAKE_TEST_URL }
    );
    assert.equal(isLoopbackHostname(meta.hostname), true);
    assert.equal(resolvePreviewPgSslConfig(meta, { previewSslMode: '' }), false);

    // Explicit URL query overrides loopback default
    const sslUrlMeta = assertPreviewDatabaseUrl(
      `postgresql://u:p@${hostToken}:5432/elare_preview?sslmode=require`,
      { prodDatabaseUrl: FAKE_PROD_URL, testDatabaseUrl: FAKE_TEST_URL }
    );
    assert.deepEqual(resolvePreviewPgSslConfig(sslUrlMeta, { previewSslMode: '' }), {
      rejectUnauthorized: false,
    });

    // Explicit PREVIEW_PGSSLMODE overrides loopback default
    assert.deepEqual(
      resolvePreviewPgSslConfig(meta, { previewSslMode: 'require' }),
      { rejectUnauthorized: false }
    );
  }
});

test('env.js enforces isolated PREVIEW_DATABASE_URL under preview wrapper & preserves production for npm start', () => {
  // 1. Preview launcher sets ELARE_PREVIEW_MODE=true even when PGSSLMODE=require & DATABASE_URL=elare_db
  const previewOut = execFileSync(
    process.execPath,
    [
      'server/scripts/runWithPreviewEnv.js',
      process.execPath,
      '--input-type=module',
      '-e',
      "import { env } from './server/config/env.js'; const db = new URL(env.databaseUrl).pathname.slice(1); console.log(JSON.stringify({ isPreviewMode: env.isPreviewMode, db, pgSsl: env.pgSsl }));",
    ],
    {
      env: {
        ...process.env,
        NODE_ENV: 'development',
        DATABASE_URL: FAKE_PROD_URL,
        TEST_DATABASE_URL: FAKE_TEST_URL,
        PREVIEW_DATABASE_URL: FAKE_PREVIEW_URL,
        PGSSLMODE: 'require',
      },
      encoding: 'utf-8',
    }
  );
  const previewParsed = JSON.parse(previewOut.trim());
  assert.equal(previewParsed.isPreviewMode, true);
  assert.equal(previewParsed.db, 'elare_preview');
  assert.equal(previewParsed.pgSsl, false);

  // 2. Preview launcher aborts if PREVIEW_DATABASE_URL points to elare_db (never falls back to DATABASE_URL)
  assert.throws(() => {
    execFileSync(
      process.execPath,
      [
        'server/scripts/runWithPreviewEnv.js',
        process.execPath,
        '--input-type=module',
        '-e',
        "import './server/config/env.js';",
      ],
      {
        env: {
          ...process.env,
          NODE_ENV: 'development',
          DATABASE_URL: FAKE_PROD_URL,
          TEST_DATABASE_URL: FAKE_TEST_URL,
          PREVIEW_DATABASE_URL: FAKE_PROD_URL,
        },
        stdio: 'pipe',
      }
    );
  });

  // 3. Normal production startup (npm start without preview mode) preserves DATABASE_URL + SSL
  const prodOut = execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      "import { env } from './server/config/env.js'; const db = new URL(env.databaseUrl).pathname.slice(1); console.log(JSON.stringify({ isPreviewMode: env.isPreviewMode, db, pgSsl: env.pgSsl }));",
    ],
    {
      env: {
        ...process.env,
        NODE_ENV: 'production',
        ELARE_PREVIEW_MODE: '',
        DATABASE_URL: FAKE_PROD_URL,
        PREVIEW_DATABASE_URL: FAKE_PREVIEW_URL,
        PGSSLMODE: 'require',
      },
      encoding: 'utf-8',
    }
  );
  const prodParsed = JSON.parse(prodOut.trim());
  assert.equal(prodParsed.isPreviewMode, false);
  assert.equal(prodParsed.db, 'elare_db');
  assert.deepEqual(prodParsed.pgSsl, { rejectUnauthorized: false });
});

test('Migration and provision scripts enforce exact elare_preview target when --preview is active', async () => {
  await assert.rejects(
    () =>
      runSqliteToPostgresMigration({
        execute: true,
        preview: true,
        targetDb: 'elare_db',
        previewDatabaseUrl: FAKE_PREVIEW_URL,
        prodDatabaseUrl: FAKE_PROD_URL,
        testDatabaseUrl: FAKE_TEST_URL,
      }),
    /elare_preview/i
  );

  await assert.rejects(
    () =>
      runSqliteToPostgresMigration({
        execute: true,
        preview: true,
        targetDb: 'other_preview',
        previewDatabaseUrl: 'postgresql://u:p@localhost:5432/other_preview',
        prodDatabaseUrl: FAKE_PROD_URL,
        testDatabaseUrl: FAKE_TEST_URL,
      }),
    /Preview target database must be "elare_preview"/i
  );

  assert.throws(
    () =>
      resolveProvisionTarget({
        argv: ['--preview', '--prompt'],
        envObj: {
          isPreviewMode: false,
          databaseUrl: FAKE_PROD_URL,
          previewDatabaseUrl: FAKE_PROD_URL,
          pgSsl: { rejectUnauthorized: false },
        },
        prodDatabaseUrl: FAKE_PROD_URL,
        testDatabaseUrl: FAKE_TEST_URL,
      }),
    /Refusing to use "elare_db"/i
  );

  const okProv = resolveProvisionTarget({
    argv: ['--preview', '--prompt'],
    envObj: {
      isPreviewMode: false,
      databaseUrl: FAKE_PROD_URL,
      previewDatabaseUrl: FAKE_PREVIEW_URL,
      pgSsl: { rejectUnauthorized: false },
    },
    prodDatabaseUrl: FAKE_PROD_URL,
    testDatabaseUrl: FAKE_TEST_URL,
  });
  assert.equal(okProv.isPreview, true);
  assert.equal(okProv.databaseName, 'elare_preview');
  assert.equal(okProv.pgSsl, false);
});
