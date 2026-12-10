import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import 'dotenv/config';
import pg from 'pg';
import {
  assertIsolatedTestDatabaseUrl,
  isLoopbackHostname,
  shouldDisableSslForTestDatabase,
} from './testIsolation.js';

const { Pool } = pg;

const rawProdDbUrl = String(process.env.DATABASE_URL || '').trim();
const rawTestDbUrl = String(process.env.TEST_DATABASE_URL || '').trim();

// Unit checks verifying the production-database isolation guard always executes safely
test('Database isolation guard blocks missing, invalid, or production database targets', () => {
  assert.throws(() => assertIsolatedTestDatabaseUrl('', rawProdDbUrl), /not configured/i);
  assert.throws(
    () => assertIsolatedTestDatabaseUrl('postgresql://u:p@localhost:5432/elare_db', rawProdDbUrl),
    /protected database/i
  );
  assert.throws(
    () =>
      assertIsolatedTestDatabaseUrl(
        'postgresql://u:p@host.example.com:5432/custom_prod',
        'postgresql://u:p@host.example.com:5432/custom_prod'
      ),
    /matches DATABASE_URL/i
  );
  assert.throws(
    () =>
      assertIsolatedTestDatabaseUrl(
        'postgresql://u1:p1@host.example.com:5432/custom_prod',
        'postgresql://u2:p2@host.example.com:5432/custom_prod'
      ),
    /same host, port, and database/i
  );
  const ok = assertIsolatedTestDatabaseUrl(
    'postgresql://u:p@localhost:5432/elare_test_isolated',
    'postgresql://u:p@render.example.com:5432/elare_db'
  );
  assert.equal(ok.databaseName, 'elare_test_isolated');
  assert.equal(ok.hostname, 'localhost');
  assert.equal(isLoopbackHostname(ok.hostname), true);
  assert.equal(shouldDisableSslForTestDatabase(ok), true);
});

let skipPgReason = null;
let validatedTestDb = null;

if (!rawTestDbUrl) {
  skipPgReason =
    'TEST_DATABASE_URL is not set — skipping live PostgreSQL tests to protect production elare_db.';
  console.warn(`[security.test] ${skipPgReason}`);
} else {
  // Throws immediately if misconfigured to point at elare_db or DATABASE_URL
  validatedTestDb = assertIsolatedTestDatabaseUrl(rawTestDbUrl, rawProdDbUrl);
}

const TEST_CUSTOMER_EMAIL = 'claire.test@elare-test.local';
const TEST_CUSTOMER_PW = 'ElareGlow!2026';
const TEST_AMELIE_EMAIL = 'amelie.test@elare-test.local';
const TEST_AMELIE_PW = 'RosePassword!99';
const TEST_SUPER_EMAIL = 'test.super@elare-test.local';
const TEST_SUPER_PW = 'AdminElare!2026';
const TEST_INVENTORY_EMAIL = 'test.inventory@elare-test.local';
const TEST_INVENTORY_PW = 'InventoryElare!2026';
const TEST_CONCURRENT_EMAIL = 'concurrent.lockout@elare-test.local';

let server;
let baseUrl;
let testPool;
let adminControlPool;
let testSchema;
let closePoolFn;
let setPoolFn;
let queryOneFn;
let queryFn;

class TestClient {
  constructor(forwardedIp = '198.51.100.10') {
    this.cookies = new Map();
    this.csrfToken = null;
    this.forwardedIp = forwardedIp;
  }

  captureCookies(res) {
    const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    for (const raw of setCookies) {
      const [pair] = raw.split(';');
      const eqIdx = pair.indexOf('=');
      if (eqIdx > 0) {
        const name = pair.slice(0, eqIdx).trim();
        const val = pair.slice(eqIdx + 1).trim();
        if (!val) this.cookies.delete(name);
        else this.cookies.set(name, val);
      }
    }
  }

  cookieHeader() {
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }

  async initCsrf() {
    const res = await fetch(`${baseUrl}/api/auth/csrf`, {
      headers: {
        Cookie: this.cookieHeader(),
        'X-Forwarded-For': this.forwardedIp,
      },
    });
    this.captureCookies(res);
    const body = await res.json();
    this.csrfToken = body.csrfToken;
    return res;
  }

  async request(method, pathname, jsonBody, extraHeaders = {}) {
    const headers = {
      'X-Forwarded-For': this.forwardedIp,
      ...(jsonBody ? { 'Content-Type': 'application/json' } : {}),
      ...(this.cookies.size ? { Cookie: this.cookieHeader() } : {}),
      ...(this.csrfToken && !['GET', 'HEAD'].includes(method)
        ? { 'X-CSRF-Token': this.csrfToken }
        : {}),
      ...extraHeaders,
    };

    const res = await fetch(`${baseUrl}${pathname}`, {
      method,
      headers,
      body: jsonBody ? JSON.stringify(jsonBody) : undefined,
    });
    this.captureCookies(res);
    const data = await res.json().catch(() => ({}));
    return { status: res.status, headers: res.headers, data };
  }
}

let envRef;
let dbModRef;
let initModRef;
let appModRef;
let secModRef;

if (validatedTestDb) {
  // Bind DATABASE_URL strictly to TEST_DATABASE_URL BEFORE loading env/db/app modules
  process.env.DATABASE_URL = validatedTestDb.databaseUrl;
  process.env.NODE_ENV = 'test';
  if (shouldDisableSslForTestDatabase(validatedTestDb)) {
    process.env.PGSSLMODE = 'disable';
  }

  const [envMod, dbMod, initMod, appMod, secMod] = await Promise.all([
    import('../config/env.js'),
    import('../config/db.js'),
    import('../config/initDb.js'),
    import('../app.js'),
    import('../services/securityService.js'),
  ]);

  envRef = envMod.env;
  dbModRef = dbMod;
  initModRef = initMod;
  appModRef = appMod;
  secModRef = secMod;

  if (shouldDisableSslForTestDatabase(validatedTestDb)) {
    assert.equal(envRef.pgSsl, false, 'Loopback test host must disable SSL');
  }

  closePoolFn = dbMod.closePool;
  setPoolFn = dbMod.setPool;
  queryOneFn = dbMod.queryOne;
  queryFn = dbMod.query;

  testSchema = `elare_test_${crypto.randomBytes(6).toString('hex')}`;
}

const pgOpts = skipPgReason ? { skip: skipPgReason } : {};

test.describe('PostgreSQL Security & Integration Suite', pgOpts, () => {
  if (validatedTestDb) {
    test.before(async () => {
      adminControlPool = new Pool({
        connectionString: validatedTestDb.databaseUrl,
        max: 2,
        ssl: envRef.pgSsl,
      });
      await adminControlPool.query(`CREATE SCHEMA IF NOT EXISTS "${testSchema}"`);

      testPool = new Pool({
        connectionString: validatedTestDb.databaseUrl,
        max: 8,
        ssl: envRef.pgSsl,
        options: `-c search_path=${testSchema},public`,
      });
      setPoolFn(testPool);

      await dbModRef.ensurePgSchemaAndMigrations(testPool);
      await initModRef.initializeDatabase(testPool);

      // Verify clean startup never auto-seeds demo admins or customers
      const existingUsers = await queryOneFn('SELECT COUNT(*)::int AS count FROM users', [], testPool);
      assert.equal(existingUsers.count, 0, 'Startup must not auto-seed demo accounts');

      const [custHash, superHash, invHash, concurrentHash] = await Promise.all([
        secModRef.hashPassword(TEST_CUSTOMER_PW),
        secModRef.hashPassword(TEST_SUPER_PW),
        secModRef.hashPassword(TEST_INVENTORY_PW),
        secModRef.hashPassword('ConcurrentLock!2026'),
      ]);

      await queryFn(
        `INSERT INTO users (full_name, email, password_hash, role, account_status)
         VALUES
           ('Claire Test', $1, $2, 'customer', 'active'),
           ('Test Super Admin', $3, $4, 'super_admin', 'active'),
           ('Test Inventory Admin', $5, $6, 'inventory_manager', 'active'),
           ('Concurrent Lockout Test', $7, $8, 'customer', 'active')`,
        [
          TEST_CUSTOMER_EMAIL,
          custHash,
          TEST_SUPER_EMAIL,
          superHash,
          TEST_INVENTORY_EMAIL,
          invHash,
          TEST_CONCURRENT_EMAIL,
          concurrentHash,
        ],
        testPool
      );

      const app = await appModRef.createApp({ skipDbInit: true, pool: testPool });
      await new Promise((resolve) => {
        server = app.listen(0, '127.0.0.1', () => {
          const addr = server.address();
          baseUrl = `http://127.0.0.1:${addr.port}`;
          resolve();
        });
      });
    });

    test.after(async () => {
      if (server) {
        server.closeAllConnections?.();
        await new Promise((resolve) => server.close(resolve));
      }
      if (closePoolFn) {
        await closePoolFn();
      }
      if (adminControlPool && testSchema) {
        await adminControlPool
          .query(`DROP SCHEMA IF EXISTS "${testSchema}" CASCADE`)
          .catch(() => {});
        await adminControlPool.end().catch(() => {});
      }
      if (setPoolFn) {
        setPoolFn(null);
      }
    });
  }

test('CSRF protection blocks mutating requests without token', async () => {
  const client = new TestClient('198.51.100.1');
  const res = await client.request('POST', '/api/auth/login', {
    email: TEST_CUSTOMER_EMAIL,
    password: TEST_CUSTOMER_PW,
  });
  assert.equal(res.status, 403);
  assert.equal(res.data.code, 'CSRF_INVALID');
});

test(
  'Registration validation, bcrypt hashing, HttpOnly cookie, session lookup, and logout',
  pgOpts,
  async () => {
    const client = new TestClient('198.51.100.2');
    await client.initCsrf();

    const weakRes = await client.request('POST', '/api/auth/register', {
      fullName: 'Weak Password User',
      email: 'weak.user@elare-test.local',
      password: '123',
      confirmPassword: '123',
      agreeTerms: true,
    });
    assert.equal(weakRes.status, 400);

    const res = await client.request('POST', '/api/auth/register', {
      fullName: 'Amelie Rose',
      email: TEST_AMELIE_EMAIL,
      password: TEST_AMELIE_PW,
      confirmPassword: TEST_AMELIE_PW,
      agreeTerms: true,
    });

    assert.equal(res.status, 201);
    assert.equal(res.data.user.email, TEST_AMELIE_EMAIL);
    assert.ok(client.cookies.has('elare_sid'));

    const setCookieStr = (res.headers.getSetCookie?.() || []).join(' | ');
    assert.match(setCookieStr, /HttpOnly/i);
    assert.match(setCookieStr, /SameSite=Lax/i);

    const dbUser = await queryOneFn(
      'SELECT password_hash FROM users WHERE email = $1',
      [TEST_AMELIE_EMAIL],
      testPool
    );
    assert.ok(dbUser.password_hash.startsWith('$2'));
    assert.notEqual(dbUser.password_hash, TEST_AMELIE_PW);

    const meRes = await client.request('GET', '/api/auth/me');
    assert.equal(meRes.status, 200);
    assert.equal(meRes.data.user.email, TEST_AMELIE_EMAIL);

    const logoutRes = await client.request('POST', '/api/auth/logout');
    assert.equal(logoutRes.status, 200);
    const afterLogoutMe = await client.request('GET', '/api/auth/me');
    assert.equal(afterLogoutMe.status, 200);
    assert.equal(afterLogoutMe.data.user, null);
  }
);

test('Generic auth errors prevent user enumeration', pgOpts, async () => {
  const client = new TestClient('198.51.100.3');
  await client.initCsrf();

  const unknownUser = await client.request('POST', '/api/auth/login', {
    email: 'nobody-here@elare-test.local',
    password: 'WrongPassword1',
  });
  const realUserWrongPw = await client.request('POST', '/api/auth/login', {
    email: TEST_CUSTOMER_EMAIL,
    password: 'WrongPassword1',
  });

  assert.equal(unknownUser.status, 401);
  assert.equal(realUserWrongPw.status, 401);
  assert.equal(unknownUser.data.error, realUserWrongPw.data.error);
});

test(
  'Progressive failed-login warnings & escalating lockouts (3m -> 5m -> 10m -> 30m)',
  pgOpts,
  async () => {
    const client = new TestClient('198.51.100.4');
    await client.initCsrf();

    await queryFn('DELETE FROM auth_lockouts WHERE email = $1', [TEST_CUSTOMER_EMAIL], testPool);

    const a1 = await client.request('POST', '/api/auth/login', {
      email: TEST_CUSTOMER_EMAIL,
      password: 'WrongPassword1',
    });
    assert.equal(a1.status, 401);
    assert.equal(a1.data.warning, null);

    const a2 = await client.request('POST', '/api/auth/login', {
      email: TEST_CUSTOMER_EMAIL,
      password: 'WrongPassword2',
    });
    assert.equal(a2.status, 401);
    assert.equal(a2.data.warning, null);

    const a3 = await client.request('POST', '/api/auth/login', {
      email: TEST_CUSTOMER_EMAIL,
      password: 'WrongPassword3',
    });
    assert.equal(a3.status, 401);
    assert.equal(
      a3.data.warning,
      'Security Notice: We noticed multiple unsuccessful login attempts. You have only 2 attempts remaining before your account is temporarily locked.'
    );

    const a4 = await client.request('POST', '/api/auth/login', {
      email: TEST_CUSTOMER_EMAIL,
      password: 'WrongPassword4',
    });
    assert.equal(a4.status, 401);
    assert.equal(a4.data.remainingAttempts, 1);

    const a5 = await client.request('POST', '/api/auth/login', {
      email: TEST_CUSTOMER_EMAIL,
      password: 'WrongPassword5',
    });
    assert.equal(a5.status, 423);
    assert.equal(a5.data.locked, true);
    assert.equal(a5.data.lockoutCount, 1);
    assert.equal(a5.data.retryAfterSeconds, 180);

    const blockedValid = await client.request('POST', '/api/auth/login', {
      email: TEST_CUSTOMER_EMAIL,
      password: TEST_CUSTOMER_PW,
    });
    assert.equal(blockedValid.status, 423);

    for (const [step, expectedSec] of [
      [2, 300],
      [3, 600],
      [4, 1800],
    ]) {
      await queryFn(
        "UPDATE auth_lockouts SET locked_until = NOW() - INTERVAL '5 seconds' WHERE email = $1",
        [TEST_CUSTOMER_EMAIL],
        testPool
      );
      const nextLock = await client.request('POST', '/api/auth/login', {
        email: TEST_CUSTOMER_EMAIL,
        password: 'WrongAgain',
      });
      assert.equal(nextLock.status, 423);
      assert.equal(nextLock.data.lockoutCount, step);
      assert.equal(nextLock.data.retryAfterSeconds, expectedSec);
    }

    await queryFn(
      "UPDATE auth_lockouts SET locked_until = NOW() - INTERVAL '5 seconds' WHERE email = $1",
      [TEST_CUSTOMER_EMAIL],
      testPool
    );
    const okLogin = await client.request('POST', '/api/auth/login', {
      email: TEST_CUSTOMER_EMAIL,
      password: TEST_CUSTOMER_PW,
      rememberMe: true,
    });
    assert.equal(okLogin.status, 200);
    assert.equal(okLogin.data.user.email, TEST_CUSTOMER_EMAIL);

    const lockoutRow = await queryOneFn(
      'SELECT * FROM auth_lockouts WHERE email = $1',
      [TEST_CUSTOMER_EMAIL],
      testPool
    );
    assert.equal(lockoutRow, null);
  }
);

test(
  'Concurrent failed-login attempts serialize cleanly via PostgreSQL FOR UPDATE row lock',
  pgOpts,
  async () => {
    const client = new TestClient('198.51.100.5');
    await client.initCsrf();

    const results = await Promise.all(
      Array.from({ length: 6 }, () =>
        client.request('POST', '/api/auth/login', {
          email: TEST_CONCURRENT_EMAIL,
          password: 'WrongConcurrentPassword!',
        })
      )
    );

    for (const res of results) {
      assert.ok(
        res.status === 401 || res.status === 423,
        `Unexpected status during concurrent lockout test: ${res.status}`
      );
    }

    const lockoutRow = await queryOneFn(
      'SELECT failed_attempts, lockout_count, locked_until FROM auth_lockouts WHERE email = $1',
      [TEST_CONCURRENT_EMAIL],
      testPool
    );
    assert.ok(lockoutRow);
    assert.ok(lockoutRow.lockout_count >= 1);
    assert.ok(lockoutRow.locked_until);
  }
);

test('E-commerce products, wishlist, and order persistence', pgOpts, async () => {
  const client = new TestClient('198.51.100.6');
  await client.initCsrf();

  const loginRes = await client.request('POST', '/api/auth/login', {
    email: TEST_CUSTOMER_EMAIL,
    password: TEST_CUSTOMER_PW,
  });
  assert.equal(loginRes.status, 200);

  const prodRes = await client.request('GET', '/api/products?category=skincare');
  assert.equal(prodRes.status, 200);
  assert.ok(prodRes.data.products.length >= 2);

  const firstProd = prodRes.data.products[0];
  const wishRes = await client.request('POST', `/api/account/wishlist/${firstProd.id}`);
  assert.equal(wishRes.status, 201);
  assert.equal(wishRes.data.wishlisted, true);

  const orderRes = await client.request('POST', '/api/orders', {
    items: [{ productId: firstProd.id, quantity: 2 }],
    shipping: {
      fullName: 'Claire Test',
      email: TEST_CUSTOMER_EMAIL,
      address: '142 Rosewater Blvd',
      city: 'Makati',
      postalCode: '1200',
      country: 'Philippines',
    },
  });
  assert.equal(orderRes.status, 201);
  assert.ok(orderRes.data.order.orderNumber.startsWith('ELR-'));
  assert.equal(orderRes.data.order.items.length, 1);

  const historyRes = await client.request('GET', '/api/orders');
  assert.equal(historyRes.status, 200);
  assert.ok(historyRes.data.orders.length >= 1);
});

test(
  'Customer cart sync, addresses, recently viewed, recommendations, order tracking, notifications & isolation',
  pgOpts,
  async () => {
    const claire = new TestClient('198.51.100.7');
    await claire.initCsrf();
    const loginClaire = await claire.request('POST', '/api/auth/login', {
      email: TEST_CUSTOMER_EMAIL,
      password: TEST_CUSTOMER_PW,
    });
    assert.equal(loginClaire.status, 200);

    const prods = await claire.request('GET', '/api/products?minPrice=180&maxPrice=350');
    assert.equal(prods.status, 200);
    assert.ok(prods.data.products.length >= 4);
    const sample = prods.data.products[0];

    const viewRes = await claire.request('POST', `/api/products/${sample.slug}/view`);
    assert.equal(viewRes.status, 200);

    const recentRes = await claire.request('GET', '/api/account/recently-viewed');
    assert.equal(recentRes.status, 200);
    assert.ok(recentRes.data.products.some((p) => p.id === sample.id));

    const recRes = await claire.request('GET', '/api/account/recommendations');
    assert.equal(recRes.status, 200);
    assert.equal(recRes.data.isPersonalized, true);

    const addCart = await claire.request('POST', '/api/cart', {
      productId: sample.id,
      quantity: 2,
      selectedVariant: sample.shadeOrSize,
    });
    assert.equal(addCart.status, 201);
    assert.equal(addCart.data.itemCount, 2);

    const addrRes = await claire.request('POST', '/api/account/addresses', {
      label: 'Studio',
      recipientName: 'Claire Test',
      phone: '+63 917 555 0101',
      streetAddress: '482 Rosewater Ave',
      barangay: 'Bel-Air',
      city: 'Makati',
      province: 'Metro Manila',
      postalCode: '1209',
      country: 'Philippines',
      isDefault: true,
    });
    assert.equal(addrRes.status, 201);

    const orderRes = await claire.request('POST', '/api/orders', {
      items: [{ productId: sample.id, quantity: 1, selectedVariant: sample.shadeOrSize }],
      deliveryMethod: 'express',
      paymentMethod: 'cod',
      shipping: {
        fullName: 'Claire Test',
        email: TEST_CUSTOMER_EMAIL,
        contactPhone: '+63 917 555 0101',
        address: '482 Rosewater Ave',
        barangay: 'Bel-Air',
        city: 'Makati',
        province: 'Metro Manila',
        postalCode: '1209',
        country: 'Philippines',
      },
    });
    assert.equal(orderRes.status, 201);
    const orderNum = orderRes.data.order.orderNumber;
    assert.equal(orderRes.data.order.shippingCost, 95);
    assert.ok(orderRes.data.order.trackingReference.startsWith('TRK-'));

    const notifRes = await claire.request('GET', '/api/account/notifications');
    assert.equal(notifRes.status, 200);
    const orderNotif = notifRes.data.notifications.find((n) => n.title.includes(orderNum));
    assert.ok(orderNotif);
    assert.ok(orderNotif.message.includes('₱'));

    const revAdd = await claire.request('POST', `/api/products/${sample.slug}/reviews`, {
      rating: 5,
      title: 'Silky perfection',
      comment: 'Feels wonderful on my skin all day.',
    });
    assert.equal(revAdd.status, 201);

    const myRevs = await claire.request('GET', '/api/account/reviews');
    assert.equal(myRevs.status, 200);
    const createdRev = myRevs.data.reviews[0];
    assert.equal(createdRev.verifiedPurchase, true);

    const editRev = await claire.request('PATCH', `/api/account/reviews/${createdRev.id}`, {
      rating: 4,
      title: 'Updated title',
      comment: 'Updated thoughtful beauty feedback.',
    });
    assert.equal(editRev.status, 200);

    const amelie = new TestClient('198.51.100.8');
    await amelie.initCsrf();
    await amelie.request('POST', '/api/auth/login', {
      email: TEST_AMELIE_EMAIL,
      password: TEST_AMELIE_PW,
    });
    const forbiddenOrder = await amelie.request('GET', `/api/orders/${orderNum}`);
    assert.equal(forbiddenOrder.status, 404);
  }
);

test(
  'Multi-angle product images returned on products, product details, and wishlist',
  pgOpts,
  async () => {
    const client = new TestClient('198.51.100.9');
    await client.initCsrf();

    const listRes = await client.request('GET', '/api/products');
    assert.equal(listRes.status, 200);
    assert.ok(listRes.data.products.length >= 12);
    const distinctPrices = new Set(listRes.data.products.map((p) => p.price));
    assert.ok(distinctPrices.size >= 8, 'Expected distinct PHP prices across products');
    for (const prod of listRes.data.products) {
      assert.ok(prod.price >= 149 && prod.price <= 499);
      assert.ok(Array.isArray(prod.images) && prod.images.length >= 2);
      assert.equal(prod.images[0].viewLabel, 'Front View');
      assert.equal(prod.images[0].url, prod.imageUrl);
      assert.equal(new Set(prod.images.map((i) => i.url)).size, prod.images.length);
    }

    const heroTarget = listRes.data.products.find(
      (p) => p.slug === 'velvet-rose-satin-lipstick'
    );
    assert.ok(heroTarget);
    assert.deepEqual(
      heroTarget.images.map((img) => img.viewLabel),
      ['Front View', 'Three-Quarter View', 'Back View', 'Tip Close-Up', 'Lifestyle']
    );

    const detailRes = await client.request('GET', `/api/products/${heroTarget.slug}`);
    assert.equal(detailRes.status, 200);
    assert.equal(detailRes.data.product.images.length, 5);

    const loginRes = await client.request('POST', '/api/auth/login', {
      email: TEST_CUSTOMER_EMAIL,
      password: TEST_CUSTOMER_PW,
    });
    assert.equal(loginRes.status, 200);

    await client.request('POST', `/api/account/wishlist/${heroTarget.id}`);
    const wishlistRes = await client.request('GET', '/api/account/wishlist');
    assert.equal(wishlistRes.status, 200);
    const wished = wishlistRes.data.items.find((item) => item.id === heroTarget.id);
    assert.ok(wished);
    assert.equal(wished.images.length, 5);
  }
);

test('Admin authentication isolation, logout, and RBAC enforcement', pgOpts, async () => {
  const unauth = new TestClient('198.51.100.10');
  await unauth.initCsrf();

  const dashNoAuth = await unauth.request('GET', '/api/admin/dashboard');
  assert.equal(dashNoAuth.status, 401);

  const custAttempt = await unauth.request('POST', '/api/admin/auth/login', {
    email: TEST_CUSTOMER_EMAIL,
    password: TEST_CUSTOMER_PW,
  });
  assert.equal(custAttempt.status, 401);
  assert.ok(!unauth.cookies.has('elare_admin_sid'));

  const custClient = new TestClient('198.51.100.11');
  await custClient.initCsrf();
  await custClient.request('POST', '/api/auth/login', {
    email: TEST_CUSTOMER_EMAIL,
    password: TEST_CUSTOMER_PW,
  });
  assert.ok(custClient.cookies.has('elare_sid'));
  const custHitAdmin = await custClient.request('GET', '/api/admin/dashboard');
  assert.equal(custHitAdmin.status, 401);

  const invClient = new TestClient('198.51.100.12');
  await invClient.initCsrf();
  const invLogin = await invClient.request('POST', '/api/admin/auth/login', {
    email: TEST_INVENTORY_EMAIL,
    password: TEST_INVENTORY_PW,
  });
  assert.equal(invLogin.status, 200);
  assert.equal(invLogin.data.admin.role, 'inventory_manager');
  assert.ok(invClient.cookies.has('elare_admin_sid'));
  assert.ok(!invClient.cookies.has('elare_sid'));

  const invDash = await invClient.request('GET', '/api/admin/dashboard');
  assert.equal(invDash.status, 200);
  const invStock = await invClient.request('GET', '/api/admin/inventory');
  assert.equal(invStock.status, 200);
  const invStaff = await invClient.request('GET', '/api/admin/staff');
  assert.equal(invStaff.status, 403);
  const invCms = await invClient.request('PUT', '/api/admin/cms/hero', {
    title: 'Blocked edit',
  });
  assert.equal(invCms.status, 403);

  const firstItem = invStock.data.inventory[0];
  const badAdj = await invClient.request('POST', '/api/admin/inventory/adjust', {
    productId: firstItem.id,
    delta: -1,
    reason: '',
  });
  assert.equal(badAdj.status, 400);
  const okAdj = await invClient.request('POST', '/api/admin/inventory/adjust', {
    productId: firstItem.id,
    delta: -1,
    reason: 'Routine QA inspection',
  });
  assert.equal(okAdj.status, 200);
  assert.equal(okAdj.data.newStock, firstItem.stock - 1);

  const adminLogout = await invClient.request('POST', '/api/admin/auth/logout');
  assert.equal(adminLogout.status, 200);
  const afterAdminLogout = await invClient.request('GET', '/api/admin/dashboard');
  assert.equal(afterAdminLogout.status, 401);
});

test(
  'Super Admin product PHP validation, atomic order stock deduction & cancellation restoration, promotions, reports, and audit logs',
  pgOpts,
  async () => {
    const admin = new TestClient('198.51.100.13');
    await admin.initCsrf();
    const loginRes = await admin.request('POST', '/api/admin/auth/login', {
      email: TEST_SUPER_EMAIL,
      password: TEST_SUPER_PW,
    });
    assert.equal(loginRes.status, 200);
    assert.equal(loginRes.data.admin.role, 'super_admin');

    const badLowPrice = await admin.request('POST', '/api/admin/products', {
      name: 'Test Balm Too Cheap',
      categorySlug: 'lip-products',
      price: 99,
      stock: 15,
      shortDescription: 'Too cheap test',
      imageUrl: '/images/products/velvet-rose-lipstick.png',
    });
    assert.equal(badLowPrice.status, 400);

    const badHighPrice = await admin.request('POST', '/api/admin/products', {
      name: 'Test Serum Too Expensive',
      categorySlug: 'skincare',
      price: 599,
      stock: 15,
      shortDescription: 'Too expensive test',
      imageUrl: '/images/products/rose-quartz-serum.png',
    });
    assert.equal(badHighPrice.status, 400);

    const createProd = await admin.request('POST', '/api/admin/products', {
      name: 'Petal Dew Cushion Compact',
      sku: 'ELR-QA-001',
      categorySlug: 'face-makeup',
      price: 349,
      costPrice: 180,
      stock: 10,
      shortDescription: 'Lightweight cushion compact in PHP pricing',
      imageUrl: '/images/products/velvet-silk-foundation.png',
      status: 'active',
    });
    assert.equal(createProd.status, 201);
    const createdId = createProd.data.product.id;

    const cust = new TestClient('198.51.100.14');
    await cust.initCsrf();
    await cust.request('POST', '/api/auth/login', {
      email: TEST_CUSTOMER_EMAIL,
      password: TEST_CUSTOMER_PW,
    });
    const cartAddRes = await cust.request('POST', '/api/cart', {
      productId: createdId,
      quantity: 3,
    });
    assert.equal(cartAddRes.status, 201);

    const placeRes = await cust.request('POST', '/api/orders', {
      items: [{ productId: createdId, quantity: 3 }],
      shipping: {
        fullName: 'Claire Test',
        email: TEST_CUSTOMER_EMAIL,
        phone: '+63 917 555 0101',
        address: '123 Makati Ave',
        city: 'Makati',
        postalCode: '1200',
        country: 'Philippines',
      },
      paymentMethod: 'gcash',
    });
    assert.equal(placeRes.status, 201);
    const orderNumber = placeRes.data.order.orderNumber;

    const prodAfterOrder = await admin.request('GET', `/api/admin/products/${createdId}`);
    assert.equal(prodAfterOrder.data.product.stock, 7);

    const cancelRes = await admin.request('PATCH', `/api/admin/orders/${orderNumber}/status`, {
      status: 'Cancelled',
    });
    assert.equal(cancelRes.status, 200);
    const prodAfterCancel = await admin.request('GET', `/api/admin/products/${createdId}`);
    assert.equal(prodAfterCancel.data.product.stock, 10);

    const promoRes = await admin.request('POST', '/api/admin/promotions', {
      name: 'QA 10% Off Compact',
      discountType: 'percentage',
      discountValue: 10,
      scopeType: 'product',
      productId: createdId,
      isActive: true,
    });
    assert.equal(promoRes.status, 200);

    const publicProds = await cust.request('GET', '/api/products');
    const discounted = publicProds.data.products.find((p) => p.id === createdId);
    assert.ok(discounted);
    assert.equal(discounted.price, 314.1);
    assert.equal(discounted.originalPrice, 349);

    const reportRes = await admin.request('GET', '/api/admin/reports?period=monthly');
    assert.equal(reportRes.status, 200);
    assert.ok(Array.isArray(reportRes.data.byProduct));
    assert.ok(Array.isArray(reportRes.data.byCategory));

    const badStaff = await admin.request('POST', '/api/admin/staff', {
      fullName: 'Weak Staff',
      email: 'weak.staff@elare-test.local',
      role: 'support_staff',
      password: 'weak',
    });
    assert.equal(badStaff.status, 400);

    const goodStaff = await admin.request('POST', '/api/admin/staff', {
      fullName: 'New Support Staff',
      email: 'support2@elare-test.local',
      role: 'support_staff',
      password: 'SupportTwo!2026',
    });
    assert.equal(goodStaff.status, 200);
    const createdStaff = goodStaff.data.staff.find(
      (s) => s.email === 'support2@elare-test.local'
    );
    assert.ok(createdStaff);

    const resetStaff = await admin.request('PATCH', `/api/admin/staff/${createdStaff.id}`, {
      resetPassword: true,
    });
    assert.equal(resetStaff.status, 200);
    assert.ok(resetStaff.data.temporaryPasswordIssued);

    const auditRes = await admin.request('GET', '/api/admin/audit-logs?limit=25');
    assert.equal(auditRes.status, 200);
    const actions = auditRes.data.logs.map((l) => l.action);
    assert.ok(actions.includes('PRODUCT_CREATED'));
    assert.ok(actions.includes('ORDER_STATUS_UPDATED'));
  }
);

test(
  'Product variants, distinct shade textures, multi-shade cart separation, isolated per-variant stock deduction & admin variant management',
  pgOpts,
  async () => {
    const client = new TestClient('198.51.100.15');
    await client.initCsrf();
    await client.request('POST', '/api/auth/login', {
      email: TEST_CUSTOMER_EMAIL,
      password: TEST_CUSTOMER_PW,
    });

    const lipRes = await client.request('GET', '/api/products/velvet-rose-satin-lipstick');
    assert.equal(lipRes.status, 200);
    const lip = lipRes.data.product;
    assert.ok(Array.isArray(lip.variants) && lip.variants.length === 4);
    assert.equal(new Set(lip.variants.map((v) => v.textureImageUrl)).size, 4);

    const rosewood = lip.variants.find((v) => v.shadeName === 'Rosewood Whisper');
    const softPeony = lip.variants.find((v) => v.shadeName === 'Soft Peony');
    const berry = lip.variants.find((v) => v.shadeName === 'Velvet Berry');
    assert.ok(rosewood && softPeony && berry);
    assert.equal(lip.swatchCompositionImage, '/images/swatches/swatch-comp-lipstick.webp');
    assert.equal(typeof rosewood.swatchPosX, 'number');
    assert.equal(typeof rosewood.swatchPosY, 'number');
    assert.equal(rosewood.swatchAngle, -42);

    const c1 = await client.request('POST', '/api/cart', {
      productId: lip.id,
      variantId: rosewood.id,
      quantity: 2,
      selectedVariant: rosewood.variantName,
    });
    assert.equal(c1.status, 201);

    const c2 = await client.request('POST', '/api/cart', {
      productId: lip.id,
      variantId: berry.id,
      quantity: 1,
      selectedVariant: berry.variantName,
    });
    assert.equal(c2.status, 201);
    assert.equal(c2.data.items.filter((i) => i.productId === lip.id).length, 2);

    const wishSave = await client.request('POST', `/api/account/wishlist/${lip.id}`, {
      variantId: berry.id,
      selectedVariant: berry.variantName,
    });
    assert.ok([200, 201].includes(wishSave.status));
    const wishGet = await client.request('GET', '/api/account/wishlist');
    assert.equal(wishGet.data.items.find((i) => i.id === lip.id).savedVariantId, berry.id);

    const orderRes = await client.request('POST', '/api/orders', {
      items: [
        {
          productId: lip.id,
          variantId: rosewood.id,
          quantity: 2,
          selectedVariant: rosewood.variantName,
        },
        {
          productId: lip.id,
          variantId: berry.id,
          quantity: 1,
          selectedVariant: berry.variantName,
        },
      ],
      shipping: {
        fullName: 'Claire Test',
        email: TEST_CUSTOMER_EMAIL,
        address: '142 Rosewater Blvd',
        city: 'Makati',
        postalCode: '1200',
        country: 'Philippines',
      },
    });
    assert.equal(orderRes.status, 201);

    const afterOrder = (await client.request('GET', '/api/products/velvet-rose-satin-lipstick'))
      .data.product;
    assert.equal(afterOrder.variants.find((v) => v.id === rosewood.id).stock, rosewood.stock - 2);
    assert.equal(afterOrder.variants.find((v) => v.id === berry.id).stock, berry.stock - 1);
    assert.equal(afterOrder.variants.find((v) => v.id === softPeony.id).stock, softPeony.stock);

    const cancelRes = await client.request(
      'POST',
      `/api/orders/${orderRes.data.order.orderNumber}/cancel`
    );
    assert.equal(cancelRes.status, 200);
    const afterCancel = (await client.request('GET', '/api/products/velvet-rose-satin-lipstick'))
      .data.product;
    assert.equal(afterCancel.variants.find((v) => v.id === rosewood.id).stock, rosewood.stock);
    assert.equal(afterCancel.variants.find((v) => v.id === berry.id).stock, berry.stock);

    const admin = new TestClient('198.51.100.16');
    await admin.initCsrf();
    await admin.request('POST', '/api/admin/auth/login', {
      email: TEST_SUPER_EMAIL,
      password: TEST_SUPER_PW,
    });

    const badVar = await admin.request('POST', `/api/admin/products/${lip.id}/variants`, {
      variantName: '#110 Unfinished Test',
      shadeName: 'Unfinished',
      sku: 'ELR-LIP-110',
      swatchColor: '#B65D78',
      stock: 5,
      isActive: true,
      productImageUrl: '',
      textureImageUrl: '',
    });
    assert.equal(badVar.status, 400);

    const addZeroStock = await admin.request('POST', `/api/admin/products/${lip.id}/variants`, {
      variantName: '#109 Cherry Kiss',
      shadeName: 'Cherry Kiss',
      sku: 'ELR-LIP-109',
      swatchColor: '#A62B47',
      finishType: 'Satin-Matte',
      stock: 0,
      isActive: true,
      productImageUrl: '/images/products/velvet-rose-lipstick.png',
      textureImageUrl: '/images/textures/lipstick-velvet-berry.webp',
    });
    assert.equal(addZeroStock.status, 201);
    const cherryVar = addZeroStock.data.product.variants.find((v) => v.sku === 'ELR-LIP-109');
    assert.ok(cherryVar);

    const buySoldOut = await client.request('POST', '/api/cart', {
      productId: lip.id,
      variantId: cherryVar.id,
      quantity: 1,
      selectedVariant: cherryVar.variantName,
    });
    assert.equal(buySoldOut.status, 400);

    const adjRes = await admin.request('POST', '/api/admin/inventory/adjust', {
      productId: lip.id,
      variantId: cherryVar.id,
      delta: 7,
      reason: 'Routine QA inspection',
    });
    assert.equal(adjRes.status, 200);
    assert.equal(adjRes.data.newStock, 7);

    const varCoordRes = await admin.request('PUT', `/api/admin/variants/${cherryVar.id}`, {
      swatchPosX: 48.5,
      swatchPosY: 61.2,
      swatchAngle: -38,
    });
    assert.equal(varCoordRes.status, 200);
    const updatedCherry = varCoordRes.data.product.variants.find((v) => v.id === cherryVar.id);
    assert.equal(updatedCherry.swatchPosX, 48.5);
    assert.equal(updatedCherry.swatchPosY, 61.2);
    assert.equal(updatedCherry.swatchAngle, -38);

    const compRes = await admin.request('PUT', `/api/admin/products/${lip.id}`, {
      swatchCompositionImage: '/images/swatches/swatch-comp-lip-gloss.webp',
    });
    assert.equal(compRes.status, 200);
    assert.equal(
      compRes.data.product.swatchCompositionImage,
      '/images/swatches/swatch-comp-lip-gloss.webp'
    );

    const restoreCompRes = await admin.request('PUT', `/api/admin/products/${lip.id}`, {
      swatchCompositionImage: '/images/swatches/swatch-comp-lipstick.webp',
    });
    assert.equal(restoreCompRes.status, 200);
  }
);

test('Auth endpoint rate limiter enforces 429 after 25 requests', pgOpts, async () => {
  const throttled = new TestClient('198.51.100.250');
  await throttled.initCsrf();

  let saw429 = false;
  let retryAfter = null;
  for (let i = 0; i < 27; i += 1) {
    const res = await throttled.request('POST', '/api/auth/login', {
      email: 'ratelimit.check@elare-test.local',
      password: 'WrongPassword1',
    });
    if (res.status === 429) {
      saw429 = true;
      retryAfter = res.headers.get('retry-after');
      break;
    }
  }
  assert.equal(saw429, true, 'Expected HTTP 429 after exceeding auth rate limit');
  assert.ok(Number(retryAfter) >= 1);
});
});
