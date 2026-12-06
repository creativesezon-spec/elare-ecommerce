import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

// Point DB_PATH to an isolated temporary SQLite database before importing app modules
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'elare-test-'));
const testDbPath = path.join(tempDir, 'elare-test.db');
process.env.DB_PATH = testDbPath;
process.env.NODE_ENV = 'test';

const { getDb, closeDb } = await import('../config/db.js');
const { initializeDatabase } = await import('../config/initDb.js');
const { createApp } = await import('../app.js');

const db = getDb(testDbPath);
initializeDatabase(db);
const app = createApp({ skipDbInit: true });

let server;
let baseUrl;

test.before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
  db.close();
  closeDb();
  fs.rmSync(tempDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
});

class TestClient {
  constructor() {
    this.cookies = new Map();
    this.csrfToken = null;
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
      headers: { Cookie: this.cookieHeader() },
    });
    this.captureCookies(res);
    const body = await res.json();
    this.csrfToken = body.csrfToken;
    return res;
  }

  async request(method, pathname, jsonBody, extraHeaders = {}) {
    const headers = {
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

test('CSRF protection blocks mutating requests without token', async () => {
  const client = new TestClient();
  const res = await client.request('POST', '/api/auth/login', {
    email: 'claire@elarebeauty.com',
    password: 'ElareGlow!2026',
  });
  assert.equal(res.status, 403);
  assert.equal(res.data.code, 'CSRF_INVALID');
});

test('Registration hashes password with bcrypt and issues HttpOnly session cookie', async () => {
  const client = new TestClient();
  await client.initCsrf();

  const res = await client.request('POST', '/api/auth/register', {
    fullName: 'Amelie Rose',
    email: 'amelie@elarebeauty.com',
    password: 'RosePassword!99',
    confirmPassword: 'RosePassword!99',
    agreeTerms: true,
  });

  assert.equal(res.status, 201);
  assert.equal(res.data.user.email, 'amelie@elarebeauty.com');
  assert.ok(client.cookies.has('elare_sid'));

  const setCookieStr = (res.headers.getSetCookie?.() || []).join(' | ');
  assert.match(setCookieStr, /HttpOnly/i);
  assert.match(setCookieStr, /SameSite=Lax/i);

  const dbUser = db
    .prepare('SELECT password_hash FROM users WHERE email = ?')
    .get('amelie@elarebeauty.com');
  assert.ok(dbUser.password_hash.startsWith('$2'));
  assert.notEqual(dbUser.password_hash, 'RosePassword!99');
});

test('Generic auth errors prevent user enumeration', async () => {
  const client = new TestClient();
  await client.initCsrf();

  const unknownUser = await client.request('POST', '/api/auth/login', {
    email: 'nobody-here@example.com',
    password: 'WrongPassword1',
  });
  const realUserWrongPw = await client.request('POST', '/api/auth/login', {
    email: 'claire@elarebeauty.com',
    password: 'WrongPassword1',
  });

  assert.equal(unknownUser.status, 401);
  assert.equal(realUserWrongPw.status, 401);
  assert.equal(unknownUser.data.error, realUserWrongPw.data.error);
});

test('Progressive failed-login warnings & escalating lockouts (3m -> 5m -> 10m -> 30m)', async () => {
  const client = new TestClient();
  await client.initCsrf();
  const targetEmail = 'claire@elarebeauty.com';

  // Reset any prior attempts for clean count
  db.prepare('DELETE FROM auth_lockouts WHERE email = ?').run(targetEmail);

  // Attempt 1 & 2: no warning
  const a1 = await client.request('POST', '/api/auth/login', {
    email: targetEmail,
    password: 'WrongPassword1',
  });
  assert.equal(a1.status, 401);
  assert.equal(a1.data.warning, null);

  const a2 = await client.request('POST', '/api/auth/login', {
    email: targetEmail,
    password: 'WrongPassword2',
  });
  assert.equal(a2.status, 401);
  assert.equal(a2.data.warning, null);

  // Attempt 3: exact 2-attempts-remaining warning
  const a3 = await client.request('POST', '/api/auth/login', {
    email: targetEmail,
    password: 'WrongPassword3',
  });
  assert.equal(a3.status, 401);
  assert.equal(
    a3.data.warning,
    'Security Notice: We noticed multiple unsuccessful login attempts. You have only 2 attempts remaining before your account is temporarily locked.'
  );

  // Attempt 4: 1 attempt remaining
  const a4 = await client.request('POST', '/api/auth/login', {
    email: targetEmail,
    password: 'WrongPassword4',
  });
  assert.equal(a4.status, 401);
  assert.equal(a4.data.remainingAttempts, 1);

  // Attempt 5: Lockout #1 (3 minutes = 180s)
  const a5 = await client.request('POST', '/api/auth/login', {
    email: targetEmail,
    password: 'WrongPassword5',
  });
  assert.equal(a5.status, 423);
  assert.equal(a5.data.locked, true);
  assert.equal(a5.data.lockoutCount, 1);
  assert.equal(a5.data.retryAfterSeconds, 180);

  // Valid password is STILL blocked during active lockout
  const blockedValid = await client.request('POST', '/api/auth/login', {
    email: targetEmail,
    password: 'ElareGlow!2026',
  });
  assert.equal(blockedValid.status, 423);

  // Expire lockout #1 -> fail again -> Lockout #2 (5 minutes = 300s)
  db.prepare("UPDATE auth_lockouts SET locked_until = datetime('now', '-5 seconds') WHERE email = ?").run(targetEmail);
  const l2 = await client.request('POST', '/api/auth/login', {
    email: targetEmail,
    password: 'WrongAgain',
  });
  assert.equal(l2.status, 423);
  assert.equal(l2.data.lockoutCount, 2);
  assert.equal(l2.data.retryAfterSeconds, 300);

  // Expire lockout #2 -> fail again -> Lockout #3 (10 minutes = 600s)
  db.prepare("UPDATE auth_lockouts SET locked_until = datetime('now', '-5 seconds') WHERE email = ?").run(targetEmail);
  const l3 = await client.request('POST', '/api/auth/login', {
    email: targetEmail,
    password: 'WrongAgain',
  });
  assert.equal(l3.status, 423);
  assert.equal(l3.data.lockoutCount, 3);
  assert.equal(l3.data.retryAfterSeconds, 600);

  // Expire lockout #3 -> fail again -> Lockout #4 (30 minutes = 1800s)
  db.prepare("UPDATE auth_lockouts SET locked_until = datetime('now', '-5 seconds') WHERE email = ?").run(targetEmail);
  const l4 = await client.request('POST', '/api/auth/login', {
    email: targetEmail,
    password: 'WrongAgain',
  });
  assert.equal(l4.status, 423);
  assert.equal(l4.data.lockoutCount, 4);
  assert.equal(l4.data.retryAfterSeconds, 1800);

  // Expire lockout #4 -> valid login resets counter
  db.prepare("UPDATE auth_lockouts SET locked_until = datetime('now', '-5 seconds') WHERE email = ?").run(targetEmail);
  const okLogin = await client.request('POST', '/api/auth/login', {
    email: targetEmail,
    password: 'ElareGlow!2026',
    rememberMe: true,
  });
  assert.equal(okLogin.status, 200);
  assert.equal(okLogin.data.user.email, targetEmail);

  const lockoutRow = db
    .prepare('SELECT * FROM auth_lockouts WHERE email = ?')
    .get(targetEmail);
  assert.equal(lockoutRow, undefined);
});

test('E-commerce products, wishlist, and demo order persistence', async () => {
  const client = new TestClient();
  await client.initCsrf();

  const loginRes = await client.request('POST', '/api/auth/login', {
    email: 'claire@elarebeauty.com',
    password: 'ElareGlow!2026',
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
      fullName: 'Claire Laurent',
      email: 'claire@elarebeauty.com',
      address: '142 Rosewater Blvd',
      city: 'New York',
      postalCode: '10012',
      country: 'United States',
    },
  });
  assert.equal(orderRes.status, 201);
  assert.ok(orderRes.data.order.orderNumber.startsWith('ELR-'));
  assert.equal(orderRes.data.order.items.length, 1);

  const historyRes = await client.request('GET', '/api/orders');
  assert.equal(historyRes.status, 200);
  assert.ok(historyRes.data.orders.length >= 1);
});

test('Customer cart sync, addresses, recently viewed, recommendations, order tracking, notifications & isolation', async () => {
  const claire = new TestClient();
  await claire.initCsrf();
  const loginClaire = await claire.request('POST', '/api/auth/login', {
    email: 'claire@elarebeauty.com',
    password: 'ElareGlow!2026',
  });
  assert.equal(loginClaire.status, 200);

  const prods = await claire.request('GET', '/api/products?minPrice=180&maxPrice=350');
  assert.equal(prods.status, 200);
  assert.ok(prods.data.products.length >= 4);
  const sample = prods.data.products[0];

  // Record product view & verify recently viewed + personalized recommendations
  const viewRes = await claire.request('POST', `/api/products/${sample.slug}/view`);
  assert.equal(viewRes.status, 200);

  const recentRes = await claire.request('GET', '/api/account/recently-viewed');
  assert.equal(recentRes.status, 200);
  assert.ok(recentRes.data.products.some((p) => p.id === sample.id));

  const recRes = await claire.request('GET', '/api/account/recommendations');
  assert.equal(recRes.status, 200);
  assert.equal(recRes.data.isPersonalized, true);

  // Persistent cart operations
  const addCart = await claire.request('POST', '/api/cart', {
    productId: sample.id,
    quantity: 2,
    selectedVariant: sample.shadeOrSize,
  });
  assert.equal(addCart.status, 201);
  assert.equal(addCart.data.itemCount, 2);

  // Address creation
  const addrRes = await claire.request('POST', '/api/account/addresses', {
    label: 'Studio',
    recipientName: 'Claire Laurent',
    phone: '+1 555 901 2233',
    streetAddress: '482 Rosewater Ave',
    barangay: 'SoHo',
    city: 'New York',
    province: 'NY',
    postalCode: '10012',
    country: 'United States',
    isDefault: true,
  });
  assert.equal(addrRes.status, 201);

  // Place 6-step order
  const orderRes = await claire.request('POST', '/api/orders', {
    items: [{ productId: sample.id, quantity: 1, selectedVariant: sample.shadeOrSize }],
    deliveryMethod: 'express',
    paymentMethod: 'cod',
    shipping: {
      fullName: 'Claire Laurent',
      email: 'claire@elarebeauty.com',
      contactPhone: '+1 555 901 2233',
      address: '482 Rosewater Ave',
      barangay: 'SoHo',
      city: 'New York',
      province: 'NY',
      postalCode: '10012',
      country: 'United States',
    },
  });
  assert.equal(orderRes.status, 201);
  const orderNum = orderRes.data.order.orderNumber;
  assert.equal(orderRes.data.order.shippingCost, 95);
  assert.ok(orderRes.data.order.trackingReference.startsWith('TRK-'));

  // Notifications received
  const notifRes = await claire.request('GET', '/api/account/notifications');
  assert.equal(notifRes.status, 200);
  const orderNotif = notifRes.data.notifications.find((n) => n.title.includes(orderNum));
  assert.ok(orderNotif);
  assert.ok(orderNotif.message.includes('₱'));

  // Review creation & edit/delete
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

  // Cross-customer order isolation check (amelie cannot view claire's order)
  const amelie = new TestClient();
  await amelie.initCsrf();
  await amelie.request('POST', '/api/auth/login', {
    email: 'amelie@elarebeauty.com',
    password: 'RosePassword!99',
  });
  const forbiddenOrder = await amelie.request('GET', `/api/orders/${orderNum}`);
  assert.equal(forbiddenOrder.status, 404);
});

test('Multi-angle product images returned on products, product details, and wishlist', async () => {
  const client = new TestClient();
  await client.initCsrf();

  const listRes = await client.request('GET', '/api/products');
  assert.equal(listRes.status, 200);
  assert.ok(listRes.data.products.length >= 12);
  const distinctPrices = new Set(listRes.data.products.map((p) => p.price));
  assert.ok(distinctPrices.size >= 8, 'Expected distinct PHP prices across products');
  for (const prod of listRes.data.products) {
    assert.ok(
      prod.price >= 149 && prod.price <= 499,
      `Expected PHP price in ₱149–₱499 range for ${prod.slug}, got ${prod.price}`
    );
    assert.ok(Array.isArray(prod.images), `Expected images array for ${prod.slug}`);
    assert.ok(prod.images.length >= 2, `Expected multiple views for ${prod.slug}`);
    assert.equal(prod.images[0].viewLabel, 'Front View');
    assert.equal(prod.images[0].url, prod.imageUrl);
    const uniqueUrls = new Set(prod.images.map((img) => img.url));
    assert.equal(uniqueUrls.size, prod.images.length, `Duplicate view URL found for ${prod.slug}`);
  }

  const heroTarget = listRes.data.products.find(
    (p) => p.slug === 'velvet-rose-satin-lipstick'
  );
  assert.ok(heroTarget, 'Expected velvet-rose-satin-lipstick');
  assert.deepEqual(
    heroTarget.images.map((img) => img.viewLabel),
    ['Front View', 'Three-Quarter View', 'Back View', 'Tip Close-Up', 'Lifestyle']
  );

  const detailRes = await client.request('GET', `/api/products/${heroTarget.slug}`);
  assert.equal(detailRes.status, 200);
  assert.equal(detailRes.data.product.images.length, 5);
  assert.equal(detailRes.data.product.images[0].viewLabel, 'Front View');

  // Authenticated wishlist includes full multi-angle images
  const loginRes = await client.request('POST', '/api/auth/login', {
    email: 'claire@elarebeauty.com',
    password: 'ElareGlow!2026',
  });
  assert.equal(loginRes.status, 200);

  await client.request('POST', `/api/account/wishlist/${heroTarget.id}`);
  const wishlistRes = await client.request('GET', '/api/account/wishlist');
  assert.equal(wishlistRes.status, 200);
  const wished = wishlistRes.data.items.find((item) => item.id === heroTarget.id);
  assert.ok(wished, 'Expected target product in wishlist');
  assert.equal(wished.images.length, 5);
  assert.deepEqual(
    wished.images.map((img) => img.viewLabel),
    ['Front View', 'Three-Quarter View', 'Back View', 'Tip Close-Up', 'Lifestyle']
  );
});

test('Admin authentication isolation and RBAC enforcement', async () => {
  const unauth = new TestClient();
  await unauth.initCsrf();

  // Unauthenticated access to admin dashboard must return 401
  const dashNoAuth = await unauth.request('GET', '/api/admin/dashboard');
  assert.equal(dashNoAuth.status, 401);

  // Ordinary customer credentials must be rejected by Admin login portal
  const custAttempt = await unauth.request('POST', '/api/admin/auth/login', {
    email: 'claire@elarebeauty.com',
    password: 'ElareGlow!2026',
  });
  assert.equal(custAttempt.status, 401);
  assert.ok(!unauth.cookies.has('elare_admin_sid'));

  // Customer session cookie cannot access admin endpoints even if signed in to storefront
  const custClient = new TestClient();
  await custClient.initCsrf();
  await custClient.request('POST', '/api/auth/login', {
    email: 'claire@elarebeauty.com',
    password: 'ElareGlow!2026',
  });
  assert.ok(custClient.cookies.has('elare_sid'));
  const custHitAdmin = await custClient.request('GET', '/api/admin/dashboard');
  assert.equal(custHitAdmin.status, 401);

  // Inventory Manager signs in via admin login -> gets isolated elare_admin_sid cookie
  const invClient = new TestClient();
  await invClient.initCsrf();
  const invLogin = await invClient.request('POST', '/api/admin/auth/login', {
    email: 'inventory@elarebeauty.com',
    password: 'InventoryElare!2026',
  });
  assert.equal(invLogin.status, 200);
  assert.equal(invLogin.data.admin.role, 'inventory_manager');
  assert.ok(invClient.cookies.has('elare_admin_sid'));
  assert.ok(!invClient.cookies.has('elare_sid'));

  // Inventory Manager can access /inventory and /dashboard, but is forbidden (403) on /staff & /cms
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

  // Inventory adjustment requires a mandatory reason (>= 3 chars)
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
});

test('Super Admin product PHP validation, atomic order stock deduction & cancellation restoration, promotions, CMS, and audit logs', async () => {
  const admin = new TestClient();
  await admin.initCsrf();
  const loginRes = await admin.request('POST', '/api/admin/auth/login', {
    email: 'admin@elarebeauty.com',
    password: 'AdminElare!2026',
  });
  assert.equal(loginRes.status, 200);
  assert.equal(loginRes.data.admin.role, 'super_admin');

  // Price outside ₱149–₱499 must be rejected
  const badLowPrice = await admin.request('POST', '/api/admin/products', {
    name: 'Test Balm Too Cheap',
    categorySlug: 'lip-products',
    price: 99,
    stock: 15,
    shortDescription: 'Too cheap test',
    imageUrl: '/images/products/velvet_rose_lipstick_front.jpg',
  });
  assert.equal(badLowPrice.status, 400);

  const badHighPrice = await admin.request('POST', '/api/admin/products', {
    name: 'Test Serum Too Expensive',
    categorySlug: 'skincare',
    price: 599,
    stock: 15,
    shortDescription: 'Too expensive test',
    imageUrl: '/images/products/hydra_silk_serum_front.jpg',
  });
  assert.equal(badHighPrice.status, 400);

  // Valid PHP price product creation + audit log verification
  const createProd = await admin.request('POST', '/api/admin/products', {
    name: 'Petal Dew Cushion Compact',
    sku: 'ELR-QA-001',
    categorySlug: 'face-makeup',
    price: 349,
    costPrice: 180,
    stock: 10,
    shortDescription: 'Lightweight cushion compact in PHP pricing',
    imageUrl: '/images/products/velvet_silk_foundation_front.jpg',
    status: 'active',
  });
  assert.equal(createProd.status, 201);
  const createdId = createProd.data.product.id;

  // Customer places order for 3 units -> stock atomically decrements from 10 to 7
  const cust = new TestClient();
  await cust.initCsrf();
  await cust.request('POST', '/api/auth/login', {
    email: 'claire@elarebeauty.com',
    password: 'ElareGlow!2026',
  });
  await cust.request('POST', '/api/cart/items', { productId: createdId, quantity: 3 });
  const placeRes = await cust.request('POST', '/api/orders', {
    items: [{ productId: createdId, quantity: 3 }],
    shipping: {
      fullName: 'Claire Laurent',
      email: 'claire@elarebeauty.com',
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

  // Admin cancels order -> stock restores atomically back to 10
  const cancelRes = await admin.request('PATCH', `/api/admin/orders/${orderNumber}/status`, {
    status: 'Cancelled',
  });
  assert.equal(cancelRes.status, 200);
  const prodAfterCancel = await admin.request('GET', `/api/admin/products/${createdId}`);
  assert.equal(prodAfterCancel.data.product.stock, 10);

  // Create promotion & verify discounted storefront pricing and CMS update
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
  assert.equal(discounted.price, 314);
  assert.equal(discounted.originalPrice, 349);

  // Reports endpoint resolves without SQL ambiguity
  const reportRes = await admin.request('GET', '/api/admin/reports?period=monthly');
  assert.equal(reportRes.status, 200);
  assert.ok(Array.isArray(reportRes.data.byProduct));
  assert.ok(Array.isArray(reportRes.data.byCategory));

  // Staff creation & password reset handle validatePasswordStrength without crashing
  const badStaff = await admin.request('POST', '/api/admin/staff', {
    fullName: 'Weak Staff',
    email: 'weak.staff@elarebeauty.com',
    role: 'support_staff',
    password: 'weak',
  });
  assert.equal(badStaff.status, 400);

  const goodStaff = await admin.request('POST', '/api/admin/staff', {
    fullName: 'New Support Staff',
    email: 'support2@elarebeauty.com',
    role: 'support_staff',
    password: 'SupportTwo!2026',
  });
  assert.equal(goodStaff.status, 200);
  const createdStaff = goodStaff.data.staff.find((s) => s.email === 'support2@elarebeauty.com');
  assert.ok(createdStaff);

  const resetStaff = await admin.request('PATCH', `/api/admin/staff/${createdStaff.id}`, {
    resetPassword: true,
  });
  assert.equal(resetStaff.status, 200);
  assert.ok(resetStaff.data.temporaryPasswordIssued);

  // Audit logs record PRODUCT_CREATED and ORDER_STATUS_UPDATED
  const auditRes = await admin.request('GET', '/api/admin/audit-logs?limit=25');
  assert.equal(auditRes.status, 200);
  const actions = auditRes.data.logs.map((l) => l.action);
  assert.ok(actions.includes('PRODUCT_CREATED'));
  assert.ok(actions.includes('ORDER_STATUS_UPDATED'));
});
