const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

export function isLoopbackHostname(hostname) {
  return LOOPBACK_HOSTS.has(String(hostname || '').trim().toLowerCase());
}

export function shouldDisableSslForTestDatabase(testDbMeta) {
  if (!testDbMeta) return false;
  return (
    isLoopbackHostname(testDbMeta.hostname) &&
    !/sslmode=(require|verify-full)/i.test(String(testDbMeta.databaseUrl || ''))
  );
}

/**
 * Validates that automated test suites never connect to production databases.
 */
export function assertIsolatedTestDatabaseUrl(testDatabaseUrl, prodDatabaseUrl = '') {
  const candidate = String(testDatabaseUrl || '').trim();
  if (!candidate) {
    throw new Error(
      'TEST_DATABASE_URL is not configured. Refusing to run PostgreSQL tests against production DATABASE_URL.'
    );
  }

  let parsedTest;
  try {
    parsedTest = new URL(candidate);
  } catch {
    throw new Error('TEST_DATABASE_URL must be a valid PostgreSQL connection URI.');
  }

  if (!['postgres:', 'postgresql:'].includes(parsedTest.protocol)) {
    throw new Error('TEST_DATABASE_URL must use the postgresql:// or postgres:// protocol.');
  }

  const testDbName = decodeURIComponent(parsedTest.pathname.replace(/^\/+/, ''))
    .trim()
    .toLowerCase();
  if (!testDbName) {
    throw new Error('TEST_DATABASE_URL must explicitly specify a test database name.');
  }

  const protectedNames = new Set(['elare_db', 'elare_ecommerce']);
  if (protectedNames.has(testDbName)) {
    throw new Error(
      `Refusing to run destructive tests against protected database "${testDbName}".`
    );
  }

  const prod = String(prodDatabaseUrl || '').trim();
  if (prod) {
    if (candidate === prod) {
      throw new Error(
        'TEST_DATABASE_URL matches DATABASE_URL. Configure a separate isolated test database.'
      );
    }
    try {
      const parsedProd = new URL(prod);
      const prodDbName = decodeURIComponent(parsedProd.pathname.replace(/^\/+/, ''))
        .trim()
        .toLowerCase();
      const testHost = parsedTest.hostname.toLowerCase();
      const prodHost = parsedProd.hostname.toLowerCase();
      const testPort = parsedTest.port || '5432';
      const prodPort = parsedProd.port || '5432';
      if (testHost === prodHost && testPort === prodPort && testDbName === prodDbName) {
        throw new Error(
          'TEST_DATABASE_URL targets the same host, port, and database as production DATABASE_URL.'
        );
      }
    } catch (err) {
      if (err.message.includes('same host, port, and database')) {
        throw err;
      }
    }
  }

  return {
    databaseUrl: candidate,
    databaseName: testDbName,
    host: parsedTest.host,
    hostname: parsedTest.hostname.toLowerCase(),
  };
}
