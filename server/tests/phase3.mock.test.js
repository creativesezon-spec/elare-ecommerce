import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import {
  applyDiscountToCents,
  calculateOrderTotals,
  centsToFixed,
  centsToNumber,
  parseMoneyNumber,
  toCents,
} from '../utils/money.js';
import {
  deleteImageFromCloudinary,
  extractCloudinaryPublicId,
  uploadImageToCloudinary,
} from '../services/cloudinaryService.js';
import { env } from '../config/env.js';
import { setPool } from '../config/db.js';
import { createApp } from '../app.js';

test('Decimal-safe money utility eliminates float drift (mock/unit)', () => {
  // Classic IEEE-754 traps: 0.1 + 0.2 and 19.99 * 100
  assert.equal(toCents('0.10') + toCents('0.20'), 30);
  assert.equal(centsToFixed(toCents(0.1) + toCents(0.2)), '0.30');
  assert.equal(toCents(19.99), 1999);
  assert.equal(parseMoneyNumber('299.00'), 299);
  assert.equal(parseMoneyNumber('149.95'), 149.95);

  // Percentage & fixed-PHP discounts
  assert.equal(applyDiscountToCents(29900, 'percentage', 15), 25415);
  assert.equal(applyDiscountToCents(19900, 'fixed_php', 50), 14900);
  assert.equal(applyDiscountToCents(14900, 'fixed_php', 200), 100);

  const totals = calculateOrderTotals(
    [
      { baseUnitPrice: '199.00', unitPrice: '179.10', quantity: 2 },
      { baseUnitPrice: '249.00', unitPrice: '249.00', quantity: 1 },
    ],
    '45.00',
    8
  );
  // 2 * 179.10 + 249.00 = 607.20 -> tax 8% = 48.576 -> 48.58 -> total = 607.20 + 45.00 + 48.58 = 700.78
  assert.equal(totals.subtotalFixed, '607.20');
  assert.equal(totals.discountFixed, '39.80');
  assert.equal(totals.shippingFixed, '45.00');
  assert.equal(totals.taxFixed, '48.58');
  assert.equal(totals.totalFixed, '700.78');
  assert.equal(centsToNumber(totals.totalCents), 700.78);
});

test('Cloudinary signed upload and deletion handle URLs cleanly (mocked fetch)', async () => {
  assert.equal(
    extractCloudinaryPublicId(
      'https://res.cloudinary.com/demo/image/upload/v1730000000/elare/uploads/rose-asset-abc.webp'
    ),
    'elare/uploads/rose-asset-abc'
  );
  assert.equal(extractCloudinaryPublicId('/images/products/velvet-rose-lipstick.png'), null);

  const prevCreds = { ...env.cloudinary };
  const prevFetch = globalThis.fetch;
  env.cloudinary.cloudName = 'test-cloud';
  env.cloudinary.apiKey = 'test-key';
  env.cloudinary.apiSecret = 'test-secret';

  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url, method: init?.method });
    if (url.endsWith('/image/upload')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          secure_url: 'https://res.cloudinary.com/test-cloud/image/upload/v1/elare/uploads/lip-1.png',
          public_id: 'elare/uploads/lip-1',
          bytes: 1024,
          format: 'png',
        }),
      };
    }
    if (url.endsWith('/image/destroy')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ result: 'ok' }),
      };
    }
    return prevFetch(url, init);
  };

  try {
    const up = await uploadImageToCloudinary({
      dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      folder: 'uploads',
      publicIdStem: 'lip',
    });
    assert.match(up.url, /^https:\/\/res\.cloudinary\.com\//);
    const del = await deleteImageFromCloudinary(up.url);
    assert.equal(del.result, 'ok');
    assert.equal(calls.length, 2);
  } finally {
    globalThis.fetch = prevFetch;
    Object.assign(env.cloudinary, prevCreds);
  }
});

test('Phase 3 controllers & models: catalog, cart, atomic checkout/rollback, and admin media (mocked PG Pool)', async () => {
  const state = {
    users: [
      {
        id: 1,
        full_name: 'Buyer One',
        email: 'buyer1@elare.test',
        password_hash: await bcrypt.hash('BuyerPass!2026', 4),
        phone: '',
        notify_orders: true,
        notify_promos: true,
        role: 'customer',
        account_status: 'active',
        last_login_at: null,
        created_at: new Date(),
      },
      {
        id: 2,
        full_name: 'Primary Super Admin',
        email: 'admin1@elare.test',
        password_hash: await bcrypt.hash('AdminPass!2026', 4),
        phone: '',
        notify_orders: true,
        notify_promos: true,
        role: 'super_admin',
        account_status: 'active',
        last_login_at: null,
        created_at: new Date(),
      },
    ],
    sessions: [],
    lockouts: new Map(),
    categories: [{ id: 1, slug: 'lip-products', name: 'Lip Products', description: 'Lips', image_url: '/images/products/velvet-rose-lipstick.png', display_order: 1, is_active: true }],
    products: [
      {
        id: 10,
        slug: 'velvet-rose-satin-lipstick',
        sku: 'ELR-LIP-001',
        name: 'Velvet Rose Satin Lipstick',
        brand: 'Elaré',
        product_type: 'Color Cosmetics',
        category_slug: 'lip-products',
        category_name: 'Lip Products',
        short_description: 'Satin lipstick',
        full_description: 'Full description',
        ingredients: 'Shea butter',
        how_to_use: 'Apply cleanly',
        shade_or_size: '#104 Rosewood Whisper',
        variations_json: JSON.stringify(['#104 Rosewood Whisper', '#108 Velvet Berry']),
        price: '199.00',
        original_price: null,
        cost_price: '103.00',
        discount_percent: 0,
        rating: '0.0',
        review_count: 0,
        stock: 6,
        reserved_stock: 0,
        low_stock_threshold: 5,
        status: 'active',
        image_url: '/images/products/velvet-rose-lipstick.png',
        gallery_urls: JSON.stringify(['/images/products/velvet-rose-lipstick.png']),
        swatch_composition_image: '/images/swatches/swatch-comp-lipstick.webp',
        is_featured: true,
        is_bestseller: true,
        is_new_arrival: false,
        created_at: new Date(),
        updated_at: new Date(),
      },
    ],
    productImages: [
      { id: 1, product_id: 10, image_url: '/images/products/velvet-rose-lipstick.png', view_label: 'Front View', sort_order: 0 },
    ],
    variants: [
      {
        id: 101,
        product_id: 10,
        variant_name: '#104 Rosewood Whisper',
        shade_name: 'Rosewood Whisper',
        shade_description: 'Warm dusty rosewood',
        sku: 'ELR-LIP-104',
        swatch_color: '#AE586C',
        finish_type: 'Satin-Matte',
        price: null,
        stock: 5,
        low_stock_threshold: 2,
        is_active: true,
        sort_order: 0,
        product_image_url: '/images/products/velvet-rose-lipstick.png',
        swatch_image_url: '/images/textures/lipstick-rosewood-whisper.webp',
        texture_image_url: '/images/textures/lipstick-rosewood-whisper.webp',
        application_image_url: '',
        swatch_pos_x: 29.2,
        swatch_pos_y: 29.67,
        swatch_angle: -42,
      },
      {
        id: 102,
        product_id: 10,
        variant_name: '#108 Velvet Berry',
        shade_name: 'Velvet Berry',
        shade_description: 'Deep wine berry',
        sku: 'ELR-LIP-108',
        swatch_color: '#762A44',
        finish_type: 'Satin-Matte',
        price: '219.00',
        stock: 1,
        low_stock_threshold: 2,
        is_active: true,
        sort_order: 1,
        product_image_url: '/images/products/velvet-rose-lipstick-back.webp',
        swatch_image_url: '/images/textures/lipstick-velvet-berry.webp',
        texture_image_url: '/images/textures/lipstick-velvet-berry.webp',
        application_image_url: '',
        swatch_pos_x: 72.09,
        swatch_pos_y: 68.79,
        swatch_angle: -42,
      },
    ],
    variantImages: [],
    promotions: [
      { id: 1, name: 'Rose Launch', discount_type: 'percentage', discount_value: '10.00', scope_type: 'all', product_id: null, category_slug: null, is_active: true, starts_at: new Date(Date.now() - 3600_000), ends_at: new Date(Date.now() + 3600_000) },
    ],
    reviews: [],
    cartItems: [],
    orders: [],
    orderItems: [],
    stockMovements: [],
    notifications: [],
    adminNotifications: [],
    auditLogs: [],
    mediaLibrary: [],
    nextId: 500,
    clientCheckouts: 0,
    clientReleases: 0,
  };

  let snapshot = null;
  const clone = (v) => structuredClone(v);

  function createExec(clientId = null) {
    return {
      async query(sql, params = []) {
        const s = sql.trim();
        if (s.startsWith('BEGIN')) {
          snapshot = clone({
            products: state.products,
            variants: state.variants,
            cartItems: state.cartItems,
            orders: state.orders,
            orderItems: state.orderItems,
            stockMovements: state.stockMovements,
            notifications: state.notifications,
            adminNotifications: state.adminNotifications,
            auditLogs: state.auditLogs,
            mediaLibrary: state.mediaLibrary,
          });
          return { rows: [], rowCount: 0 };
        }
        if (s.startsWith('COMMIT')) {
          snapshot = null;
          return { rows: [], rowCount: 0 };
        }
        if (s.startsWith('ROLLBACK')) {
          if (snapshot) {
            Object.assign(state, snapshot);
            snapshot = null;
          }
          return { rows: [], rowCount: 0 };
        }
        if (s.includes('FROM users WHERE LOWER(email)')) {
          const u = state.users.find((x) => x.email.toLowerCase() === String(params[0]).toLowerCase());
          return { rows: u ? [{ ...u }] : [], rowCount: u ? 1 : 0 };
        }
        if (s.includes('FROM auth_lockouts')) return { rows: [], rowCount: 0 };
        if (s.startsWith('DELETE FROM auth_lockouts')) return { rows: [], rowCount: 0 };
        if (s.startsWith('UPDATE users SET last_login_at')) return { rows: [], rowCount: 1 };
        if (s.startsWith('INSERT INTO sessions')) {
          state.sessions.push({ id: state.nextId++, user_id: params[0], token_hash: params[1], session_scope: params[2], remember_me: params[3], expires_at: params[6] });
          return { rows: [], rowCount: 1 };
        }
        if (s.includes('FROM sessions s')) {
          const sess = state.sessions.find((x) => x.token_hash === params[0]);
          if (!sess) return { rows: [], rowCount: 0 };
          const u = state.users.find((x) => x.id === sess.user_id);
          return { rows: u ? [{ session_id: sess.id, expires_at: sess.expires_at, remember_me: sess.remember_me, session_scope: sess.session_scope, ...u }] : [], rowCount: u ? 1 : 0 };
        }
        if (s.includes('FROM promotions')) {
          return { rows: state.promotions.map((p) => ({ ...p })), rowCount: state.promotions.length };
        }
        if (s.includes('FROM products p') && s.includes('JOIN categories c')) {
          return { rows: state.products.map((p) => ({ ...p })), rowCount: state.products.length };
        }
        if (s.includes('FROM products') && s.includes('WHERE id = $1')) {
          const p = state.products.find((x) => x.id === Number(params[0]));
          return { rows: p ? [{ ...p }] : [], rowCount: p ? 1 : 0 };
        }
        if (s.includes('FROM reviews')) {
          return { rows: [], rowCount: 0 };
        }
        if (s.includes('FROM product_images')) {
          return { rows: state.productImages.map((im) => ({ ...im })), rowCount: state.productImages.length };
        }
        if (s.includes('FROM product_variants') && s.includes('WHERE product_id = ANY')) {
          return { rows: state.variants.map((v) => ({ ...v })), rowCount: state.variants.length };
        }
        if (s.includes('FROM product_variants') && s.includes('ORDER BY sort_order ASC, id ASC') && !s.includes('LIMIT 1')) {
          const rows = state.variants.filter((v) => v.product_id === Number(params[0]));
          return { rows, rowCount: rows.length };
        }
        if (s.includes('FROM product_variants WHERE product_id = $1 AND is_active = TRUE LIMIT 1')) {
          const v = state.variants.find((x) => x.product_id === Number(params[0]) && x.is_active);
          return { rows: v ? [{ id: v.id }] : [], rowCount: v ? 1 : 0 };
        }
        if (s.includes('FROM product_variants WHERE id = $1 AND product_id = $2')) {
          const v = state.variants.find((x) => x.id === Number(params[0]) && x.product_id === Number(params[1]));
          return { rows: v ? [{ ...v }] : [], rowCount: v ? 1 : 0 };
        }
        if (s.includes('FROM product_variants WHERE id = $1')) {
          const v = state.variants.find((x) => x.id === Number(params[0]));
          return { rows: v ? [{ ...v }] : [], rowCount: v ? 1 : 0 };
        }
        if (s.includes('FROM product_variant_images')) {
          return { rows: [], rowCount: 0 };
        }
        if (s.includes('FROM cart_items ci')) {
          const rows = state.cartItems
            .filter((ci) => ci.user_id === params[0])
            .map((ci) => {
              const p = state.products.find((pr) => pr.id === ci.product_id);
              const pv = state.variants.find((vr) => vr.id === ci.variant_id);
              return {
                cart_item_id: ci.id,
                product_id: ci.product_id,
                variant_id: ci.variant_id,
                variant_sku: ci.variant_sku,
                selected_variant: ci.selected_variant,
                quantity: ci.quantity,
                slug: p.slug,
                name: p.name,
                category_slug: p.category_slug,
                price: p.price,
                original_price: p.original_price,
                image_url: p.image_url,
                shade_or_size: p.shade_or_size,
                product_sku: p.sku,
                product_stock: p.stock,
                variant_name: pv?.variant_name,
                shade_name: pv?.shade_name,
                pv_sku: pv?.sku,
                swatch_color: pv?.swatch_color,
                finish_type: pv?.finish_type,
                pv_price: pv?.price ?? null,
                pv_stock: pv?.stock ?? 0,
                pv_active: pv?.is_active ?? true,
                pv_image_url: pv?.product_image_url,
              };
            });
          return { rows, rowCount: rows.length };
        }
        if (s.includes('FROM cart_items WHERE user_id = $1 AND product_id = $2')) {
          const found = state.cartItems.find((ci) => ci.user_id === params[0] && ci.product_id === params[1] && ci.selected_variant === params[2]);
          return { rows: found ? [{ ...found }] : [], rowCount: found ? 1 : 0 };
        }
        if (s.startsWith('INSERT INTO cart_items')) {
          const item = { id: state.nextId++, user_id: params[0], product_id: params[1], variant_id: params[2], variant_sku: params[3], selected_variant: params[4], quantity: params[5] };
          state.cartItems.push(item);
          return { rows: [item], rowCount: 1 };
        }
        if (s.startsWith('DELETE FROM cart_items WHERE user_id = $1')) {
          state.cartItems = state.cartItems.filter((ci) => ci.user_id !== params[0]);
          return { rows: [], rowCount: 1 };
        }
        if (s.startsWith('INSERT INTO orders')) {
          const ord = {
            id: state.nextId++,
            order_number: params[0],
            user_id: params[1],
            status: params[2],
            fulfillment_status: params[3],
            payment_status: params[4],
            delivery_method: params[5],
            payment_method: params[6],
            tracking_reference: params[7],
            estimated_delivery: params[8],
            subtotal: params[9],
            discount_amount: params[10],
            shipping_cost: params[11],
            tax_amount: params[12],
            total_amount: params[13],
            shipping_name: params[14],
            shipping_email: params[15],
            contact_phone: params[16],
            shipping_address: params[17],
            shipping_barangay: params[18],
            shipping_city: params[19],
            shipping_province: params[20],
            shipping_postal: params[21],
            shipping_country: params[22],
            payment_mode: params[23],
            created_at: new Date(),
          };
          state.orders.push(ord);
          return { rows: [{ id: ord.id }], rowCount: 1 };
        }
        if (s.startsWith('INSERT INTO order_items')) {
          state.orderItems.push({
            id: state.nextId++,
            order_id: params[0],
            product_id: params[1],
            variant_id: params[2],
            variant_sku: params[3],
            product_name: params[4],
            product_image: params[5],
            selected_variant: params[6],
            shade_name: params[7],
            unit_price: params[8],
            quantity: params[9],
          });
          return { rows: [], rowCount: 1 };
        }
        if (s.includes('FROM stock_movements') && s.includes('WHERE order_id = $1')) {
          const mv = state.stockMovements.find((m) => m.order_id === params[0] && m.product_id === params[1] && (m.variant_id || 0) === params[2]);
          return { rows: mv ? [{ id: mv.id }] : [], rowCount: mv ? 1 : 0 };
        }
        if (s.startsWith('UPDATE product_variants') && s.includes('stock = stock - $1')) {
          const v = state.variants.find((x) => x.id === params[1] && x.stock >= params[0]);
          if (!v) return { rows: [], rowCount: 0 };
          v.stock -= params[0];
          return { rows: [], rowCount: 1 };
        }
        if (s.startsWith('UPDATE products') && s.includes('SET stock = $1')) {
          const p = state.products.find((x) => x.id === params[3]);
          if (p) p.stock = params[0];
          return { rows: [], rowCount: 1 };
        }
        if (s.startsWith('INSERT INTO stock_movements')) {
          state.stockMovements.push({ id: state.nextId++, product_id: params[0], variant_id: params[1], order_id: params[7], clientId });
          return { rows: [], rowCount: 1 };
        }
        if (s.startsWith('INSERT INTO notifications')) {
          state.notifications.push({ user_id: params[0], title: params[2], clientId });
          return { rows: [], rowCount: 1 };
        }
        if (s.startsWith('INSERT INTO admin_notifications')) {
          state.adminNotifications.push({ title: params[2], clientId });
          return { rows: [], rowCount: 1 };
        }
        if (s.startsWith('INSERT INTO audit_logs')) {
          state.auditLogs.push({ action: params[3], clientId });
          return { rows: [], rowCount: 1 };
        }
        if (s.startsWith('SELECT * FROM orders WHERE id = $1 AND user_id = $2')) {
          const o = state.orders.find((x) => x.id === params[0] && x.user_id === params[1]);
          return { rows: o ? [{ ...o }] : [], rowCount: o ? 1 : 0 };
        }
        if (s.startsWith('SELECT * FROM order_items WHERE order_id = $1')) {
          const rows = state.orderItems.filter((i) => i.order_id === params[0]);
          return { rows, rowCount: rows.length };
        }
        if (s.startsWith('INSERT INTO media_library')) {
          const m = { id: state.nextId++, filename: params[0], original_name: params[1], url: params[2], mime_type: params[3], size_bytes: params[4], folder: params[5], alt_text: params[6], created_at: new Date() };
          state.mediaLibrary.push(m);
          return { rows: [{ id: m.id }], rowCount: 1 };
        }
        if (s.startsWith('SELECT * FROM media_library WHERE id = $1')) {
          const m = state.mediaLibrary.find((x) => x.id === Number(params[0]));
          return { rows: m ? [{ ...m }] : [], rowCount: m ? 1 : 0 };
        }
        if (s.startsWith('SELECT * FROM media_library')) {
          return { rows: [...state.mediaLibrary].reverse(), rowCount: state.mediaLibrary.length };
        }
        if (s.startsWith('DELETE FROM media_library WHERE id = $1')) {
          state.mediaLibrary = state.mediaLibrary.filter((x) => x.id !== Number(params[0]));
          return { rows: [], rowCount: 1 };
        }
        throw new Error('Unhandled mock SQL: ' + s);
      },
    };
  }

  const mockPool = {
    ...createExec(null),
    async connect() {
      const cid = ++state.clientCheckouts;
      const exec = createExec(cid);
      return {
        query: exec.query,
        release() {
          state.clientReleases += 1;
        },
      };
    },
    async end() {},
  };

  setPool(mockPool);
  const app = await createApp({ skipDbInit: true, pool: mockPool });
  let server;
  await new Promise((r) => { server = app.listen(0, '127.0.0.1', r); });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const mkClient = () => ({
    cookies: new Map(),
    csrf: null,
    cap(res) {
      for (const raw of res.headers.getSetCookie?.() || []) {
        const pair = raw.split(';')[0];
        const eq = pair.indexOf('=');
        if (eq > 0) this.cookies.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
      }
    },
    async initCsrf() {
      const r = await fetch(`${baseUrl}/api/auth/csrf`);
      this.cap(r);
      this.csrf = (await r.json()).csrfToken;
    },
    async req(method, urlPath, body) {
      const r = await fetch(`${baseUrl}${urlPath}`, {
        method,
        headers: {
          ...(body ? { 'Content-Type': 'application/json' } : {}),
          ...(this.cookies.size ? { Cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ') } : {}),
          ...(this.csrf && method !== 'GET' ? { 'X-CSRF-Token': this.csrf } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      this.cap(r);
      return { status: r.status, data: await r.json().catch(() => ({})) };
    },
  });

  const prevCreds = { ...env.cloudinary };
  const prevFetch = globalThis.fetch;
  env.cloudinary.cloudName = 'mock-cloud';
  env.cloudinary.apiKey = 'mock-key';
  env.cloudinary.apiSecret = 'mock-secret';

  globalThis.fetch = async (url, init) => {
    if (String(url).includes('api.cloudinary.com')) {
      if (String(url).endsWith('/image/upload')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            secure_url: 'https://res.cloudinary.com/mock-cloud/image/upload/v99/elare/uploads/test-img.png',
            public_id: 'elare/uploads/test-img',
            bytes: 420,
            format: 'png',
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({ result: 'ok' }) };
    }
    return prevFetch(url, init);
  };

  try {
    const cust = mkClient();
    await cust.initCsrf();
    assert.equal((await cust.req('POST', '/api/auth/login', { email: 'buyer1@elare.test', password: 'BuyerPass!2026' })).status, 200);

    // 1. Product list applies 10% promotion cleanly in exact centavos
    const prodRes = await cust.req('GET', '/api/products');
    assert.equal(prodRes.status, 200);
    const lip = prodRes.data.products[0];
    assert.equal(lip.price, 179.1);
    assert.equal(lip.variants[1].effectivePrice, 197.1);

    // 2. Cart add + decimal subtotal verification
    const addCart = await cust.req('POST', '/api/cart', {
      productId: 10,
      variantId: 101,
      quantity: 2,
      selectedVariant: '#104 Rosewood Whisper',
    });
    assert.equal(addCart.status, 201);
    assert.equal(addCart.data.subtotal, 358.2);

    // 3. Atomic rollback check: second item requests qty 5 when Velvet Berry has only 1 in stock
    const failOrder = await cust.req('POST', '/api/orders', {
      items: [
        { productId: 10, variantId: 101, quantity: 2, selectedVariant: '#104 Rosewood Whisper' },
        { productId: 10, variantId: 102, quantity: 5, selectedVariant: '#108 Velvet Berry' },
      ],
      shipping: { fullName: 'Buyer One', email: 'buyer1@elare.test', address: '123 Rose St', city: 'Makati', postalCode: '1200', country: 'PH' },
    });
    assert.equal(failOrder.status, 400);
    assert.equal(state.orders.length, 0, 'Rolled back transaction must create 0 orders');
    assert.equal(state.variants[0].stock, 5, 'Rolled back transaction must preserve variant stock');

    // 4. Valid order creation on single PoolClient transaction
    const okOrder = await cust.req('POST', '/api/orders', {
      items: [
        { productId: 10, variantId: 101, quantity: 2, selectedVariant: '#104 Rosewood Whisper' },
        { productId: 10, variantId: 102, quantity: 1, selectedVariant: '#108 Velvet Berry' },
      ],
      deliveryMethod: 'standard',
      paymentMethod: 'cod',
      shipping: { fullName: 'Buyer One', email: 'buyer1@elare.test', address: '123 Rose St', city: 'Makati', postalCode: '1200', country: 'PH' },
    });
    assert.equal(okOrder.status, 201);
    // 2*179.10 + 1*197.10 = 555.30; tax 8% = 44.42; shipping 45.00 => total = 644.72
    assert.equal(okOrder.data.order.subtotal, 555.3);
    assert.equal(okOrder.data.order.taxAmount, 44.42);
    assert.equal(okOrder.data.order.totalAmount, 644.72);
    assert.equal(state.variants[0].stock, 3);
    assert.equal(state.variants[1].stock, 0);
    assert.equal(state.products[0].stock, 3);
    assert.equal(state.cartItems.length, 0);
    // Stock movements + notifications inside same PoolClient
    assert.equal(state.stockMovements[0].clientId, state.notifications[0].clientId);

    // 5. Admin Cloudinary upload + deletion bugfix verification
    const admin = mkClient();
    await admin.initCsrf();
    assert.equal((await admin.req('POST', '/api/admin/auth/login', { email: 'admin1@elare.test', password: 'AdminPass!2026' })).status, 200);
    const up = await admin.req('POST', '/api/admin/media/upload', {
      filename: 'test-swatch.png',
      dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      folder: 'swatches',
    });
    assert.equal(up.status, 200);
    assert.match(up.data.uploadedUrl, /^https:\/\/res\.cloudinary\.com\//);
    const mediaId = up.data.media[0].id;
    const del = await admin.req('DELETE', `/api/admin/media/${mediaId}`);
    assert.equal(del.status, 200);
    assert.equal(del.data.deletedUrl, up.data.uploadedUrl);

    // 6. Missing Cloudinary credentials surface explicit 503 error without mutating media_library
    const up2 = await admin.req('POST', '/api/admin/media/upload', {
      filename: 'second-swatch.png',
      dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      folder: 'swatches',
    });
    assert.equal(up2.status, 200);
    const keepMediaId = up2.data.media[0].id;

    Object.assign(env.cloudinary, { cloudName: '', apiKey: '', apiSecret: '' });
    const mediaStatusRes = await admin.req('GET', '/api/admin/media?folder=all');
    assert.equal(mediaStatusRes.status, 200);
    assert.equal(mediaStatusRes.data.cloudinaryConfigured, false);

    const noCredUpload = await admin.req('POST', '/api/admin/media/upload', {
      filename: 'blocked-swatch.png',
      dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      folder: 'uploads',
    });
    assert.equal(noCredUpload.status, 503);
    assert.equal(noCredUpload.data.code, 'CLOUDINARY_NOT_CONFIGURED');
    assert.match(noCredUpload.data.error, /CLOUDINARY_CLOUD_NAME/);

    const noCredDelete = await admin.req('DELETE', `/api/admin/media/${keepMediaId}`);
    assert.equal(noCredDelete.status, 503);
    assert.equal(noCredDelete.data.code, 'CLOUDINARY_NOT_CONFIGURED');
    assert.equal(state.mediaLibrary.length, 1, 'Failed Cloudinary delete must not remove DB row');

    assert.equal(state.clientCheckouts, state.clientReleases, 'All PoolClients released cleanly');
  } finally {
    globalThis.fetch = prevFetch;
    Object.assign(env.cloudinary, prevCreds);
    await new Promise((r) => server.close(r));
    setPool(null);
  }
});
