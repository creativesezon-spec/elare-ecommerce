import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { env } from './env.js';

let dbInstance = null;

function ensureColumn(db, tableName, columnName, columnDef) {
  const cols = db.prepare(`PRAGMA table_info(${tableName})`).all();
  const exists = cols.some((c) => c.name === columnName);
  if (!exists) {
    db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${columnDef}`);
  }
}

const PHP_PRODUCT_PRICES = {
  'petal-gloss-nourishing-lip-elixir': { price: 149, original: 179, discount: 17 },
  'lumiere-radiant-touch-concealer': { price: 179, original: null, discount: 0 },
  'velvet-rose-satin-lipstick': { price: 199, original: null, discount: 0 },
  'silk-lash-lengthening-mascara': { price: 219, original: null, discount: 0 },
  'rosewater-dew-mist-toner': { price: 229, original: null, discount: 0 },
  'petal-veil-soft-focus-blush': { price: 249, original: 299, discount: 17 },
  'velvet-silk-luminous-foundation': { price: 299, original: null, discount: 0 },
  'rose-quartz-sculpting-gua-sha-set': { price: 329, original: 389, discount: 15 },
  'cloud-hydra-whipped-creme': { price: 349, original: null, discount: 0 },
  'rose-quartz-cellular-glow-serum': { price: 399, original: 459, discount: 13 },
  'blush-hour-9-pan-eyeshadow-palette': { price: 449, original: null, discount: 0 },
  'cloud-silk-4-piece-brush-collection': { price: 499, original: null, discount: 0 },
};

const PRODUCT_ANGLES_MAP = {
  'velvet-silk-luminous-foundation': [
    { url: '/images/products/velvet-silk-foundation.png', label: 'Front View' },
    { url: '/images/products/velvet-silk-foundation-three-quarter.webp', label: 'Pump & Cap View' },
    { url: '/images/products/velvet-silk-foundation-back.webp', label: 'Back View' },
    { url: '/images/products/velvet-silk-foundation-closeup.webp', label: 'Pump Close-Up' },
    { url: '/images/products/velvet-silk-foundation-lifestyle.webp', label: 'Lifestyle' },
  ],
  'petal-veil-soft-focus-blush': [
    { url: '/images/products/petal-veil-blush.png', label: 'Front View' },
    { url: '/images/products/petal-veil-blush-open.webp', label: 'Open Compact' },
    { url: '/images/products/petal-veil-blush-back.webp', label: 'Back View' },
    { url: '/images/products/petal-veil-blush-closeup.webp', label: 'Powder Close-Up' },
    { url: '/images/products/petal-veil-blush-lifestyle.webp', label: 'Lifestyle' },
  ],
  'lumiere-radiant-touch-concealer': [
    { url: '/images/products/lumiere-concealer.png', label: 'Front View' },
    { url: '/images/products/lumiere-concealer-three-quarter.webp', label: 'Open & Swatch' },
    { url: '/images/products/lumiere-concealer-back.webp', label: 'Back View' },
    { url: '/images/products/lumiere-concealer-closeup.webp', label: 'Applicator Close-Up' },
  ],
  'velvet-rose-satin-lipstick': [
    { url: '/images/products/velvet-rose-lipstick.png', label: 'Front View' },
    { url: '/images/products/velvet-rose-lipstick-three-quarter.webp', label: 'Three-Quarter View' },
    { url: '/images/products/velvet-rose-lipstick-back.webp', label: 'Back View' },
    { url: '/images/products/velvet-rose-lipstick-closeup.webp', label: 'Tip Close-Up' },
    { url: '/images/products/velvet-rose-lipstick-lifestyle.webp', label: 'Lifestyle' },
  ],
  'rose-quartz-cellular-glow-serum': [
    { url: '/images/products/rose-quartz-serum.png', label: 'Front View' },
    { url: '/images/products/rose-quartz-serum-back.webp', label: 'Back View' },
    { url: '/images/products/rose-quartz-serum-closeup.webp', label: 'Dropper Close-Up' },
    { url: '/images/products/rose-quartz-serum-lifestyle.webp', label: 'Lifestyle' },
  ],
  'cloud-hydra-whipped-creme': [
    { url: '/images/products/cloud-hydra-cream.png', label: 'Front View' },
    { url: '/images/products/cloud-hydra-cream-closeup.webp', label: 'Finish Close-Up' },
    { url: '/images/products/cloud-hydra-cream-lifestyle.webp', label: 'Lifestyle' },
  ],
  'blush-hour-9-pan-eyeshadow-palette': [
    { url: '/images/products/blush-hour-palette.png', label: 'Front View' },
    { url: '/images/products/blush-hour-palette-closeup.webp', label: 'Compact Close-Up' },
    { url: '/images/products/blush-hour-palette-lifestyle.webp', label: 'Lifestyle' },
  ],
  'petal-gloss-nourishing-lip-elixir': [
    { url: '/images/products/petal-gloss-elixir.png', label: 'Front View' },
    { url: '/images/products/petal-gloss-elixir-closeup.webp', label: 'Cap & Seal Close-Up' },
  ],
  'silk-lash-lengthening-mascara': [
    { url: '/images/products/silk-lash-mascara.png', label: 'Front View' },
    { url: '/images/products/silk-lash-mascara-closeup.webp', label: 'Metallic Cap Close-Up' },
  ],
  'rosewater-dew-mist-toner': [
    { url: '/images/products/rose-mist-toner.png', label: 'Front View' },
    { url: '/images/products/rose-mist-toner-closeup.webp', label: 'Mist Collar Close-Up' },
  ],
  'rose-quartz-sculpting-gua-sha-set': [
    { url: '/images/products/rose-jade-gua-sha.png', label: 'Front View' },
    { url: '/images/products/rose-jade-gua-sha-closeup.webp', label: 'Stone Finish Close-Up' },
  ],
  'cloud-silk-4-piece-brush-collection': [
    { url: '/images/products/cloud-silk-brush-set.png', label: 'Front View' },
    { url: '/images/products/cloud-silk-brush-set-closeup.webp', label: 'Bristle Close-Up' },
  ],
};

function runIdempotentMigrations(db) {
  ensureColumn(db, 'users', 'phone', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'users', 'notify_orders', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn(db, 'users', 'notify_promos', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn(db, 'users', 'account_status', "TEXT NOT NULL DEFAULT 'active'");
  ensureColumn(db, 'users', 'last_login_at', 'TEXT NULL');

  ensureColumn(db, 'sessions', 'session_scope', "TEXT NOT NULL DEFAULT 'customer'");
  ensureColumn(db, 'categories', 'is_active', 'INTEGER NOT NULL DEFAULT 1');

  ensureColumn(db, 'products', 'sku', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'products', 'brand', "TEXT NOT NULL DEFAULT 'Elaré'");
  ensureColumn(db, 'products', 'product_type', "TEXT NOT NULL DEFAULT 'Cosmetics'");
  ensureColumn(db, 'products', 'variations_json', "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn(db, 'products', 'cost_price', 'REAL NOT NULL DEFAULT 0');
  ensureColumn(db, 'products', 'reserved_stock', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'products', 'low_stock_threshold', 'INTEGER NOT NULL DEFAULT 10');
  ensureColumn(db, 'products', 'status', "TEXT NOT NULL DEFAULT 'active'");
  ensureColumn(db, 'products', 'updated_at', "TEXT NOT NULL DEFAULT ''");

  ensureColumn(db, 'reviews', 'moderation_status', "TEXT NOT NULL DEFAULT 'approved'");

  ensureColumn(db, 'orders', 'fulfillment_status', "TEXT NOT NULL DEFAULT 'Confirmed'");
  ensureColumn(db, 'orders', 'payment_status', "TEXT NOT NULL DEFAULT 'Pending Payment'");
  ensureColumn(db, 'orders', 'delivery_method', "TEXT NOT NULL DEFAULT 'standard'");
  ensureColumn(db, 'orders', 'payment_method', "TEXT NOT NULL DEFAULT 'cod'");
  ensureColumn(db, 'orders', 'tracking_reference', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'orders', 'estimated_delivery', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'orders', 'discount_amount', 'REAL NOT NULL DEFAULT 0');
  ensureColumn(db, 'orders', 'contact_phone', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'orders', 'shipping_barangay', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'orders', 'shipping_province', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'orders', 'transaction_ref', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'orders', 'payment_verified', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'orders', 'paid_at', 'TEXT NULL');
  ensureColumn(db, 'orders', 'updated_by_admin_id', 'INTEGER NULL');
  ensureColumn(db, 'orders', 'updated_at', "TEXT NOT NULL DEFAULT ''");

  ensureColumn(db, 'order_items', 'selected_variant', "TEXT NOT NULL DEFAULT ''");

  ensureColumn(db, 'contact_messages', 'category', "TEXT NOT NULL DEFAULT 'General Inquiry'");
  ensureColumn(db, 'contact_messages', 'ticket_number', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'contact_messages', 'status', "TEXT NOT NULL DEFAULT 'New'");
  ensureColumn(db, 'contact_messages', 'assigned_admin_id', 'INTEGER NULL');
  ensureColumn(db, 'contact_messages', 'admin_reply', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'contact_messages', 'responded_at', 'TEXT NULL');

  // Ensure Makeup Accessories naming matches catalog
  db.prepare(
    "UPDATE categories SET name = 'Makeup Accessories' WHERE slug = 'accessories' AND name = 'Accessories'"
  ).run();

  // Upgrade any USD-denominated product prices (< ₱149) to official PHP catalog pricing (₱149–₱499)
  // Historical completed order records are intentionally left untouched.
  const priceCheckRows = db
    .prepare('SELECT id, slug, price FROM products WHERE price < 149')
    .all();
  if (priceCheckRows.length > 0) {
    const updatePhpPrice = db.prepare(
      'UPDATE products SET price = ?, original_price = ?, discount_percent = ? WHERE id = ?'
    );
    for (const row of priceCheckRows) {
      const cfg = PHP_PRODUCT_PRICES[row.slug];
      if (cfg) {
        updatePhpPrice.run(cfg.price, cfg.original, cfg.discount, row.id);
      }
    }
  }

  // Sync multi-angle product_images idempotently for all catalog products
  const allProducts = db.prepare('SELECT id, slug, image_url FROM products').all();
  const clearImg = db.prepare('DELETE FROM product_images WHERE product_id = ?');
  const insertImg = db.prepare(`
    INSERT INTO product_images (product_id, image_url, view_label, sort_order)
    VALUES (?, ?, ?, ?)
  `);
  const updateGalleryJson = db.prepare(
    'UPDATE products SET gallery_urls = ? WHERE id = ?'
  );

  for (const prod of allProducts) {
    const entries = PRODUCT_ANGLES_MAP[prod.slug] || [
      { url: prod.image_url, label: 'Front View' },
    ];
    const existing = db
      .prepare(
        'SELECT image_url, view_label FROM product_images WHERE product_id = ? ORDER BY sort_order ASC'
      )
      .all(prod.id);

    const needsSync =
      existing.length !== entries.length ||
      existing.some(
        (row, idx) =>
          row.image_url !== entries[idx].url ||
          row.view_label !== entries[idx].label
      );

    if (needsSync) {
      clearImg.run(prod.id);
      entries.forEach((entry, idx) => {
        insertImg.run(prod.id, entry.url, entry.label, idx);
      });
      updateGalleryJson.run(
        JSON.stringify(entries.map((entry) => entry.url)),
        prod.id
      );
    }
  }

  // Backfill product SKU, cost price (~55% of retail), and initial movement log
  const prodMetaRows = db
    .prepare('SELECT id, slug, category_slug, price, sku, cost_price, stock, image_url, shade_or_size FROM products ORDER BY id ASC')
    .all();
  const updateProdMeta = db.prepare(
    "UPDATE products SET sku = ?, cost_price = ?, product_type = ?, variations_json = ?, updated_at = COALESCE(NULLIF(updated_at, ''), datetime('now')) WHERE id = ?"
  );
  for (const p of prodMetaRows) {
    if (!p.sku || Number(p.cost_price) <= 0) {
      const sku = `ELR-${String(p.category_slug || 'COS').slice(0, 3).toUpperCase()}-${String(p.id).padStart(3, '0')}`;
      const costPrice = Math.round(Number(p.price || 199) * 0.52);
      const pType = p.category_slug === 'skincare' ? 'Skincare Treatment' : p.category_slug === 'accessories' ? 'Beauty Tool' : 'Color Cosmetics';
      const varsJson = JSON.stringify([p.shade_or_size]);
      updateProdMeta.run(sku, costPrice, pType, varsJson, p.id);
    }
  }

  // Seed stock_movements baseline if table is empty so Inventory History starts cleanly
  const movCount = db.prepare('SELECT COUNT(*) AS count FROM stock_movements').get().count;
  if (movCount === 0 && prodMetaRows.length > 0) {
    const insMov = db.prepare(`
      INSERT INTO stock_movements (product_id, movement_type, previous_stock, quantity_delta, new_stock, reason, supplier, reference_number, notes, admin_name)
      VALUES (?, 'initial_seed', 0, ?, ?, 'Initial Atelier Stock Intake', 'Elaré Maison Lab', ?, 'Opening catalog stock balance', 'System')
    `);
    for (const p of prodMetaRows) {
      insMov.run(p.id, p.stock, p.stock, `INIT-${String(p.id).padStart(4, '0')}`);
    }
  }

  // Backfill ticket numbers for existing support inquiries
  const blankTickets = db.prepare("SELECT id FROM contact_messages WHERE ticket_number = ''").all();
  if (blankTickets.length > 0) {
    const updTicket = db.prepare('UPDATE contact_messages SET ticket_number = ? WHERE id = ?');
    for (const t of blankTickets) {
      updTicket.run(`TKT-${String(t.id).padStart(5, '0')}`, t.id);
    }
  }

  // Seed default collections if empty
  const colCount = db.prepare('SELECT COUNT(*) AS count FROM collections').get().count;
  if (colCount === 0) {
    const insCol = db.prepare(
      'INSERT INTO collections (slug, title, description, image_url, display_order, is_active) VALUES (?, ?, ?, ?, ?, 1)'
    );
    const defaultCollections = [
      ['rose-collection', 'The Elaré Rose Collection', 'A refined selection of beauty essentials inspired by soft tones and timeless elegance.', '/images/banners/hero-cosmetics.png', 1],
      ['everyday-elegance', 'Everyday Elegance', 'Beauty essentials suitable for everyday makeup routines.', '/images/products/petal-veil-blush.png', 2],
      ['skincare-ritual', 'The Skincare Ritual', 'A collection of skincare products for daily self-care.', '/images/products/rose-quartz-serum.png', 3],
      ['beauty-edit', 'The Beauty Edit', 'A curated collection of selected makeup and beauty products.', '/images/banners/promo-collection.png', 4],
    ];
    for (const c of defaultCollections) {
      insCol.run(...c);
    }
  }

  // Seed default CMS content sections if empty
  const cmsCount = db.prepare('SELECT COUNT(*) AS count FROM cms_content').get().count;
  if (cmsCount === 0) {
    const insCms = db.prepare(
      'INSERT INTO cms_content (section_key, title, subtitle, body, image_url, payload_json, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)'
    );
    insCms.run(
      'hero',
      'Breathe in beauty. Wear Elaré.',
      'Maison Elaré',
      'Thoughtfully crafted skincare, luminous complexion essentials, and velvet rose color designed to celebrate effortless poise in every touch.',
      '/images/banners/hero-cosmetics.png',
      JSON.stringify({ ctaPrimary: 'Shop Now', ctaSecondary: 'Our Philosophy', welcomeCustomerTitle: 'Welcome back', welcomeCustomerSubtitle: 'Your beauty journey continues with Elaré. Discover something beautiful today.' })
    );
    insCms.run(
      'signature_atelier',
      'Signature Atelier',
      'Curated Icons',
      'Refined formulas presented on blush silk and sculpted stone.',
      '/images/products/velvet-silk-foundation.png',
      JSON.stringify({
        slides: [
          {
            id: 'foundation-pump',
            label: 'Skincare Pump Bottle',
            productName: 'Velvet Silk Luminous Foundation',
            description: 'Velvet skincare & soft-focus pigments',
            imageUrl: '/images/products/velvet-silk-foundation.png',
            alternateUrl: '/images/products/velvet-silk-foundation-three-quarter.webp',
            imageAlt: 'Elaré Velvet Silk Luminous Foundation skincare pump bottle',
            slug: 'velvet-silk-luminous-foundation',
          },
          {
            id: 'glow-serum',
            label: 'Dropper Serum Bottle',
            productName: 'Rose Quartz Cellular Glow Serum',
            description: 'Luminous botanical drops for dewy, cushioned radiance',
            imageUrl: '/images/products/rose-quartz-serum.png',
            alternateUrl: '/images/products/rose-quartz-serum-closeup.webp',
            imageAlt: 'Elaré Rose Quartz Cellular Glow Serum dropper bottle',
            slug: 'rose-quartz-cellular-glow-serum',
          },
          {
            id: 'velvet-lipstick',
            label: 'Cosmetic Lipstick',
            productName: 'Velvet Rose Satin Lipstick',
            description: 'Petal-soft dusty rose pigment with cashmere comfort',
            imageUrl: '/images/products/velvet-rose-lipstick.png',
            alternateUrl: '/images/products/velvet-rose-lipstick-three-quarter.webp',
            imageAlt: 'Elaré Velvet Rose Satin Lipstick tube',
            slug: 'velvet-rose-satin-lipstick',
          },
        ],
      })
    );
    insCms.run(
      'philosophy',
      'Our Philosophy',
      'Maison Elaré',
      'At Elaré, we believe that beauty is more than appearance. It is an expression of confidence, individuality, and self-love. Our philosophy is rooted in the idea that every person deserves to feel beautiful, comfortable, and confident in their own skin.',
      '/images/banners/promo-collection.png',
      JSON.stringify({
        secondaryBody: 'We believe that beauty should feel effortless and empowering. That is why Elaré celebrates the little moments of self-care, the confidence of a favorite makeup look, and the elegance found in everyday routines.',
        pillars: [
          { number: '01', title: 'Beauty in Individuality', description: 'We celebrate every expression of beauty—encouraging you to embrace your natural features, personal preferences, and unique style with quiet confidence.' },
          { number: '02', title: 'Elegance in Simplicity', description: 'True elegance lives in thoughtful details, timeless aesthetics, and effortless formulas designed to elevate your daily routine without complication.' },
          { number: '03', title: 'Confidence in Every Touch', description: 'Small beauty rituals and serene self-care moments nurture comfort, poise, and authentic self-expression from morning preparation to evening grace.' },
        ],
      })
    );
    insCms.run(
      'contact_info',
      'Get in Touch',
      'Elaré Concierge',
      'Questions about shade matching, skincare layering, or an order? Our beauty specialists are delighted to assist.',
      '',
      JSON.stringify({
        email: 'pamela@elarebeauty.com',
        supportEmail: 'concierge@elarebeauty.com',
        hours: 'Mon – Fri, 9:00 AM – 6:00 PM PHT',
        address: 'Cabuyao City, Laguna, Philippines',
      })
    );
  }

  // Seed default system_settings if empty
  const settingsCount = db.prepare('SELECT COUNT(*) AS count FROM system_settings').get().count;
  if (settingsCount === 0) {
    const insSet = db.prepare('INSERT INTO system_settings (setting_key, setting_json) VALUES (?, ?)');
    insSet.run('store', JSON.stringify({
      storeName: 'Elaré',
      tagline: 'Breathe in beauty. Wear Elaré.',
      logoUrl: '/images/logo/elare-logo.svg',
      contactEmail: 'pamela@elarebeauty.com',
      supportEmail: 'concierge@elarebeauty.com',
      storeAddress: 'Cabuyao City, Laguna, Philippines',
    }));
    insSet.run('currency', JSON.stringify({
      code: 'PHP',
      symbol: '₱',
      locale: 'en-PH',
      minProductPrice: 149,
      maxProductPrice: 499,
    }));
    insSet.run('inventory', JSON.stringify({
      defaultLowStockThreshold: 10,
      reservationPolicy: 'deduct_on_order_restore_on_cancel',
      lowStockAlertsEnabled: true,
    }));
    insSet.run('orders', JSON.stringify({
      standardShippingFee: 45,
      expressShippingFee: 95,
      taxRatePercent: 8,
      allowCustomerCancelStatuses: ['Pending', 'Confirmed'],
    }));
    insSet.run('website', JSON.stringify({
      showTestimonials: true,
      showNewsletter: true,
      showSignatureAtelier: true,
      footerAbout: 'Thoughtfully crafted skincare, luminous pigments, and everyday beauty rituals designed to celebrate your individuality.',
    }));
  }

  // Register existing static product & banner media entries cleanly if media_library is empty
  const mediaCount = db.prepare('SELECT COUNT(*) AS count FROM media_library').get().count;
  if (mediaCount === 0) {
    const insMedia = db.prepare(
      'INSERT OR IGNORE INTO media_library (filename, original_name, url, mime_type, size_bytes, folder, alt_text) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    const seedDirs = [
      { sub: 'banners', folder: 'banners' },
      { sub: 'products', folder: 'products' },
      { sub: 'logo', folder: 'brand' },
    ];
    for (const d of seedDirs) {
      const fullDir = path.join(env.rootDir, 'public', 'images', d.sub);
      if (fs.existsSync(fullDir)) {
        for (const fn of fs.readdirSync(fullDir)) {
          const stat = fs.statSync(path.join(fullDir, fn));
          if (!stat.isFile()) continue;
          const ext = path.extname(fn).toLowerCase();
          const mime = ext === '.svg' ? 'image/svg+xml' : ext === '.webp' ? 'image/webp' : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 'image/png';
          insMedia.run(fn, fn, `/images/${d.sub}/${fn}`, mime, stat.size, d.folder, fn.replace(/\.[^.]+$/, '').replace(/[-_]/g, ' '));
        }
      }
    }
  }
}

/**
 * Returns the singleton SQLite database connection and ensures the schema is applied.
 */
export function getDb(customPath) {
  if (dbInstance && !customPath) {
    return dbInstance;
  }

  const targetPath = customPath || env.dbPath;
  const dir = path.dirname(targetPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new DatabaseSync(targetPath);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');

  const schemaPath = path.join(env.rootDir, 'database', 'schema.sql');
  const schemaSql = fs.readFileSync(schemaPath, 'utf-8');
  db.exec(schemaSql);
  runIdempotentMigrations(db);

  if (!customPath) {
    dbInstance = db;
  }
  return db;
}

export function closeDb() {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}
