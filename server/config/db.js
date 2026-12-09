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
  ensureColumn(db, 'products', 'swatch_composition_image', "TEXT NOT NULL DEFAULT ''");

  ensureColumn(db, 'product_variants', 'swatch_pos_x', 'REAL NULL');
  ensureColumn(db, 'product_variants', 'swatch_pos_y', 'REAL NULL');
  ensureColumn(db, 'product_variants', 'swatch_angle', 'REAL NOT NULL DEFAULT -42');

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
  ensureColumn(db, 'order_items', 'variant_id', 'INTEGER NULL');
  ensureColumn(db, 'order_items', 'variant_sku', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'order_items', 'shade_name', "TEXT NOT NULL DEFAULT ''");

  ensureColumn(db, 'cart_items', 'variant_id', 'INTEGER NULL');
  ensureColumn(db, 'cart_items', 'variant_sku', "TEXT NOT NULL DEFAULT ''");

  ensureColumn(db, 'wishlists', 'variant_id', 'INTEGER NULL');
  ensureColumn(db, 'wishlists', 'selected_variant', "TEXT NOT NULL DEFAULT ''");

  ensureColumn(db, 'stock_movements', 'variant_id', 'INTEGER NULL');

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

  // Always ensure /images/textures and /images/swatches media entries are registered idempotently
  for (const extraDir of ['textures', 'swatches']) {
    const dirPath = path.join(env.rootDir, 'public', 'images', extraDir);
    if (fs.existsSync(dirPath)) {
      const insExtraMedia = db.prepare(
        'INSERT OR IGNORE INTO media_library (filename, original_name, url, mime_type, size_bytes, folder, alt_text) VALUES (?, ?, ?, ?, ?, ?, ?)'
      );
      for (const fn of fs.readdirSync(dirPath)) {
        const stat = fs.statSync(path.join(dirPath, fn));
        if (!stat.isFile()) continue;
        insExtraMedia.run(
          fn,
          fn,
          `/images/${extraDir}/${fn}`,
          'image/webp',
          stat.size,
          extraDir,
          fn.replace(/\.[^.]+$/, '').replace(/[-_]/g, ' ')
        );
      }
    }
  }

  // Seed rich cosmetic Product Variants & Texture references idempotently
  seedProductVariantsIdempotently(db);
  syncSkinSwatchCompositionsIdempotently(db);
}

const SWATCH_COMPOSITION_MAP = {
  'velvet-rose-satin-lipstick': {
    compositionImage: '/images/swatches/swatch-comp-lipstick.webp',
    coordsBySku: {
      'ELR-LIP-104': { x: 29.2, y: 29.67, angle: -42 },
      'ELR-LIP-102': { x: 42.47, y: 43.94, angle: -42 },
      'ELR-LIP-106': { x: 58.82, y: 54.53, angle: -42 },
      'ELR-LIP-108': { x: 72.09, y: 68.79, angle: -42 },
    },
  },
  'petal-gloss-nourishing-lip-elixir': {
    compositionImage: '/images/swatches/swatch-comp-lip-gloss.webp',
    coordsBySku: {
      'ELR-GLS-201': { x: 32.45, y: 32.41, angle: -42 },
      'ELR-GLS-202': { x: 49.87, y: 50.15, angle: -42 },
      'ELR-GLS-203': { x: 70.37, y: 64.22, angle: -42 },
    },
  },
  'velvet-silk-luminous-foundation': {
    compositionImage: '/images/swatches/swatch-comp-foundation.webp',
    coordsBySku: {
      'ELR-FND-002': { x: 29.2, y: 29.67, angle: -42 },
      'ELR-FND-001': { x: 42.47, y: 43.94, angle: -42 },
      'ELR-FND-003': { x: 58.82, y: 54.53, angle: -42 },
      'ELR-FND-004': { x: 72.09, y: 68.79, angle: -42 },
    },
  },
  'lumiere-radiant-touch-concealer': {
    compositionImage: '/images/swatches/swatch-comp-concealer.webp',
    coordsBySku: {
      'ELR-CNC-001': { x: 38.77, y: 37.71, angle: -42 },
      'ELR-CNC-002': { x: 62.51, y: 60.76, angle: -42 },
    },
  },
  'petal-veil-soft-focus-blush': {
    compositionImage: '/images/swatches/swatch-comp-blush.webp',
    coordsBySku: {
      'ELR-BLS-001': { x: 32.45, y: 32.41, angle: -42 },
      'ELR-BLS-002': { x: 49.87, y: 50.15, angle: -42 },
      'ELR-BLS-003': { x: 70.37, y: 64.22, angle: -42 },
    },
  },
  'blush-hour-9-pan-eyeshadow-palette': {
    compositionImage: '/images/swatches/swatch-comp-eyeshadow.webp',
    coordsBySku: {
      'ELR-EYE-001': { x: 32.45, y: 32.41, angle: -42 },
      'ELR-EYE-002': { x: 49.87, y: 50.15, angle: -42 },
      'ELR-EYE-003': { x: 70.37, y: 64.22, angle: -42 },
    },
  },
  'rose-quartz-cellular-glow-serum': {
    compositionImage: '/images/swatches/swatch-comp-serum.webp',
    coordsBySku: {
      'ELR-SKN-001': { x: 51.41, y: 48.31, angle: 0 },
    },
  },
  'cloud-hydra-whipped-creme': {
    compositionImage: '/images/swatches/swatch-comp-creme.webp',
    coordsBySku: {
      'ELR-SKN-002': { x: 51.41, y: 48.31, angle: -42 },
    },
  },
};

function syncSkinSwatchCompositionsIdempotently(db) {
  const prods = db.prepare('SELECT id, slug, swatch_composition_image FROM products').all();
  const updProd = db.prepare("UPDATE products SET swatch_composition_image = ? WHERE id = ? AND swatch_composition_image = ''");
  const updVarCoords = db.prepare(
    'UPDATE product_variants SET swatch_pos_x = ?, swatch_pos_y = ?, swatch_angle = ? WHERE product_id = ? AND sku = ? AND swatch_pos_x IS NULL'
  );

  for (const p of prods) {
    const cfg = SWATCH_COMPOSITION_MAP[p.slug];
    if (!cfg) continue;
    if (!p.swatch_composition_image) {
      updProd.run(cfg.compositionImage, p.id);
    }
    for (const [sku, coords] of Object.entries(cfg.coordsBySku)) {
      updVarCoords.run(coords.x, coords.y, coords.angle, p.id, sku);
    }
  }
}

const PRODUCT_VARIANTS_SEED = {
  'velvet-rose-satin-lipstick': [
    {
      variantName: '#104 Rosewood Whisper',
      shadeName: 'Rosewood Whisper',
      shadeDescription: 'Elaré’s signature dusty rosewood with balanced neutral-warm undertones.',
      sku: 'ELR-LIP-104',
      swatchColor: '#AE586C',
      finishType: 'Satin-Matte',
      stock: 18,
      productImageUrl: '/images/products/velvet-rose-lipstick.png',
      swatchImageUrl: '/images/textures/lipstick-rosewood-whisper.webp',
      textureImageUrl: '/images/textures/lipstick-rosewood-whisper.webp',
      applicationImageUrl: '/images/products/velvet-rose-lipstick-lifestyle.webp',
    },
    {
      variantName: '#102 Soft Peony',
      shadeName: 'Soft Peony',
      shadeDescription: 'Fresh pastel petal pink that brightens fair-to-medium complexions effortlessly.',
      sku: 'ELR-LIP-102',
      swatchColor: '#E88AA0',
      finishType: 'Satin-Matte',
      stock: 15,
      productImageUrl: '/images/products/velvet-rose-lipstick-three-quarter.webp',
      swatchImageUrl: '/images/textures/lipstick-soft-peony.webp',
      textureImageUrl: '/images/textures/lipstick-soft-peony.webp',
      applicationImageUrl: '/images/products/velvet-rose-lipstick-lifestyle.webp',
    },
    {
      variantName: '#106 Vintage Mauve',
      shadeName: 'Vintage Mauve',
      shadeDescription: 'Warm muted mauve rose crafted for soft Parisian everyday elegance.',
      sku: 'ELR-LIP-106',
      swatchColor: '#98586A',
      finishType: 'Satin-Matte',
      stock: 12,
      productImageUrl: '/images/products/velvet-rose-lipstick-closeup.webp',
      swatchImageUrl: '/images/textures/lipstick-vintage-mauve.webp',
      textureImageUrl: '/images/textures/lipstick-vintage-mauve.webp',
      applicationImageUrl: '/images/products/velvet-rose-lipstick-lifestyle.webp',
    },
    {
      variantName: '#108 Velvet Berry',
      shadeName: 'Velvet Berry',
      shadeDescription: 'Rich wine-berry pigment offering plush evening depth without dryness.',
      sku: 'ELR-LIP-108',
      swatchColor: '#762A44',
      finishType: 'Satin-Matte',
      stock: 8,
      productImageUrl: '/images/products/velvet-rose-lipstick-back.webp',
      swatchImageUrl: '/images/textures/lipstick-velvet-berry.webp',
      textureImageUrl: '/images/textures/lipstick-velvet-berry.webp',
      applicationImageUrl: '/images/products/velvet-rose-lipstick-lifestyle.webp',
    },
  ],
  'petal-gloss-nourishing-lip-elixir': [
    {
      variantName: 'Sheer Blush Quartz',
      shadeName: 'Sheer Blush Quartz',
      shadeDescription: 'Cushiony glass-shine sheer pink veil enriched with cold-pressed rosehip oil.',
      sku: 'ELR-GLS-201',
      swatchColor: '#EEA4B8',
      finishType: 'Glossy',
      stock: 22,
      productImageUrl: '/images/products/petal-gloss-elixir.png',
      swatchImageUrl: '/images/textures/gloss-sheer-blush.webp',
      textureImageUrl: '/images/textures/gloss-sheer-blush.webp',
      applicationImageUrl: '/images/products/petal-gloss-elixir-closeup.webp',
    },
    {
      variantName: 'Soft Peach Glaze',
      shadeName: 'Soft Peach Glaze',
      shadeDescription: 'Delicate warm peach botanical nectar for sunlit mirror-like fullness.',
      sku: 'ELR-GLS-202',
      swatchColor: '#F2AE98',
      finishType: 'Glossy',
      stock: 16,
      productImageUrl: '/images/products/petal-gloss-elixir-closeup.webp',
      swatchImageUrl: '/images/textures/gloss-soft-peach.webp',
      textureImageUrl: '/images/textures/gloss-soft-peach.webp',
      applicationImageUrl: '/images/products/petal-gloss-elixir.png',
    },
    {
      variantName: 'Berry Glass Tint',
      shadeName: 'Berry Glass Tint',
      shadeDescription: 'Translucent bitten-berry gloss sheen with non-sticky squalane cushion.',
      sku: 'ELR-GLS-203',
      swatchColor: '#B8486A',
      finishType: 'Glossy',
      stock: 12,
      productImageUrl: '/images/products/petal-gloss-elixir.png',
      swatchImageUrl: '/images/textures/gloss-berry-tint.webp',
      textureImageUrl: '/images/textures/gloss-berry-tint.webp',
      applicationImageUrl: '/images/products/petal-gloss-elixir-closeup.webp',
    },
  ],
  'velvet-silk-luminous-foundation': [
    {
      variantName: '02 Ivory Petal',
      shadeName: 'Ivory Petal',
      shadeDescription: 'Fair-to-light warm-neutral ivory shade with breathable second-skin radiance.',
      sku: 'ELR-FND-002',
      swatchColor: '#ECD0BC',
      finishType: 'Liquid',
      stock: 14,
      productImageUrl: '/images/products/velvet-silk-foundation.png',
      swatchImageUrl: '/images/textures/foundation-ivory-petal.webp',
      textureImageUrl: '/images/textures/foundation-ivory-petal.webp',
      applicationImageUrl: '/images/products/velvet-silk-foundation-lifestyle.webp',
    },
    {
      variantName: '01 Porcelain Silk',
      shadeName: 'Porcelain Silk',
      shadeDescription: 'Ultra-fair porcelain tone balanced with cool-neutral petal undertones.',
      sku: 'ELR-FND-001',
      swatchColor: '#F5E0D2',
      finishType: 'Liquid',
      stock: 10,
      productImageUrl: '/images/products/velvet-silk-foundation-three-quarter.webp',
      swatchImageUrl: '/images/textures/foundation-porcelain.webp',
      textureImageUrl: '/images/textures/foundation-porcelain.webp',
      applicationImageUrl: '/images/products/velvet-silk-foundation-lifestyle.webp',
    },
    {
      variantName: '03 Warm Rose Beige',
      shadeName: 'Warm Rose Beige',
      shadeDescription: 'Light-medium beige with soft rose warmth for natural healthy luminance.',
      sku: 'ELR-FND-003',
      swatchColor: '#D7B19A',
      finishType: 'Liquid',
      stock: 16,
      productImageUrl: '/images/products/velvet-silk-foundation-closeup.webp',
      swatchImageUrl: '/images/textures/foundation-warm-rose-beige.webp',
      textureImageUrl: '/images/textures/foundation-warm-rose-beige.webp',
      applicationImageUrl: '/images/products/velvet-silk-foundation-lifestyle.webp',
    },
    {
      variantName: '04 Golden Honey',
      shadeName: 'Golden Honey',
      shadeDescription: 'Medium-tan golden olive tone that blends seamlessly without oxidizing.',
      sku: 'ELR-FND-004',
      swatchColor: '#BA8C6A',
      finishType: 'Liquid',
      stock: 9,
      productImageUrl: '/images/products/velvet-silk-foundation-back.webp',
      swatchImageUrl: '/images/textures/foundation-golden-honey.webp',
      textureImageUrl: '/images/textures/foundation-golden-honey.webp',
      applicationImageUrl: '/images/products/velvet-silk-foundation-lifestyle.webp',
    },
  ],
  'lumiere-radiant-touch-concealer': [
    {
      variantName: 'Fair Rose',
      shadeName: 'Fair Rose',
      shadeDescription: 'Brightening peach-pink fair concealer formulated to softly lift under-eyes.',
      sku: 'ELR-CNC-001',
      swatchColor: '#F2DACE',
      finishType: 'Cream',
      stock: 24,
      productImageUrl: '/images/products/lumiere-concealer.png',
      swatchImageUrl: '/images/textures/concealer-fair-rose.webp',
      textureImageUrl: '/images/textures/concealer-fair-rose.webp',
      applicationImageUrl: '/images/products/lumiere-concealer-three-quarter.webp',
    },
    {
      variantName: 'Light Neutral',
      shadeName: 'Light Neutral',
      shadeDescription: 'Balanced light-neutral shade for effortless spot concealing and smoothing.',
      sku: 'ELR-CNC-002',
      swatchColor: '#E8CAB2',
      finishType: 'Cream',
      stock: 18,
      productImageUrl: '/images/products/lumiere-concealer-three-quarter.webp',
      swatchImageUrl: '/images/textures/concealer-light-neutral.webp',
      textureImageUrl: '/images/textures/concealer-light-neutral.webp',
      applicationImageUrl: '/images/products/lumiere-concealer-closeup.webp',
    },
  ],
  'petal-veil-soft-focus-blush': [
    {
      variantName: 'Dusty Peony',
      shadeName: 'Dusty Peony',
      shadeDescription: 'Silky talc-free dusty rose powder that blurs pores with a natural flush.',
      sku: 'ELR-BLS-001',
      swatchColor: '#D2768C',
      finishType: 'Powder',
      stock: 16,
      productImageUrl: '/images/products/petal-veil-blush.png',
      swatchImageUrl: '/images/textures/blush-dusty-peony.webp',
      textureImageUrl: '/images/textures/blush-dusty-peony.webp',
      applicationImageUrl: '/images/products/petal-veil-blush-lifestyle.webp',
    },
    {
      variantName: 'Baby Pink Bloom',
      shadeName: 'Baby Pink Bloom',
      shadeDescription: 'Airy pastel petal pink for fresh bright cheek dimension.',
      sku: 'ELR-BLS-002',
      swatchColor: '#F2A8BC',
      finishType: 'Powder',
      stock: 14,
      productImageUrl: '/images/products/petal-veil-blush-open.webp',
      swatchImageUrl: '/images/textures/blush-baby-pink.webp',
      textureImageUrl: '/images/textures/blush-baby-pink.webp',
      applicationImageUrl: '/images/products/petal-veil-blush-lifestyle.webp',
    },
    {
      variantName: 'Warm Coral Veil',
      shadeName: 'Warm Coral Veil',
      shadeDescription: 'Sun-washed soft coral-peach mineral veil for warm golden glow.',
      sku: 'ELR-BLS-003',
      swatchColor: '#EA8E80',
      finishType: 'Powder',
      stock: 11,
      productImageUrl: '/images/products/petal-veil-blush-closeup.webp',
      swatchImageUrl: '/images/textures/blush-warm-coral.webp',
      textureImageUrl: '/images/textures/blush-warm-coral.webp',
      applicationImageUrl: '/images/products/petal-veil-blush-lifestyle.webp',
    },
  ],
  'blush-hour-9-pan-eyeshadow-palette': [
    {
      variantName: 'Champagne Shimmer',
      shadeName: 'Champagne Shimmer',
      shadeDescription: 'Wet-look pearl champagne shimmer topper with luminous dimensional reflection.',
      sku: 'ELR-EYE-001',
      swatchColor: '#EBD6C3',
      finishType: 'Shimmer',
      stock: 12,
      productImageUrl: '/images/products/blush-hour-palette.png',
      swatchImageUrl: '/images/textures/eyeshadow-champagne-shimmer.webp',
      textureImageUrl: '/images/textures/eyeshadow-champagne-shimmer.webp',
      applicationImageUrl: '/images/products/blush-hour-palette-lifestyle.webp',
    },
    {
      variantName: 'Rosewood Matte',
      shadeName: 'Rosewood Matte',
      shadeDescription: 'Ultra-buttery matte dusty rosewood crease and transition pigment.',
      sku: 'ELR-EYE-002',
      swatchColor: '#A66270',
      finishType: 'Matte',
      stock: 10,
      productImageUrl: '/images/products/blush-hour-palette-closeup.webp',
      swatchImageUrl: '/images/textures/eyeshadow-rosewood-matte.webp',
      textureImageUrl: '/images/textures/eyeshadow-rosewood-matte.webp',
      applicationImageUrl: '/images/products/blush-hour-palette-lifestyle.webp',
    },
    {
      variantName: 'Dusty Plum Silk',
      shadeName: 'Dusty Plum Silk',
      shadeDescription: 'Soft-smoke mauve plum for effortless definition and twilight depth.',
      sku: 'ELR-EYE-003',
      swatchColor: '#804C66',
      finishType: 'Satin',
      stock: 9,
      productImageUrl: '/images/products/blush-hour-palette-lifestyle.webp',
      swatchImageUrl: '/images/textures/eyeshadow-dusty-plum.webp',
      textureImageUrl: '/images/textures/eyeshadow-dusty-plum.webp',
      applicationImageUrl: '/images/products/blush-hour-palette.png',
    },
  ],
  'silk-lash-lengthening-mascara': [
    {
      variantName: 'Soft Espresso Black',
      shadeName: 'Soft Espresso Black',
      shadeDescription: 'Rich dark espresso-black tubing gel that lifts without clumping or flaking.',
      sku: 'ELR-MSC-001',
      swatchColor: '#302426',
      finishType: 'Cream',
      stock: 36,
      productImageUrl: '/images/products/silk-lash-mascara.png',
      swatchImageUrl: '/images/textures/mascara-soft-espresso.webp',
      textureImageUrl: '/images/textures/mascara-soft-espresso.webp',
      applicationImageUrl: '/images/products/silk-lash-mascara-closeup.webp',
    },
  ],
  'rose-quartz-cellular-glow-serum': [
    {
      variantName: '30 ml Botanical Rose Drops',
      shadeName: 'Damask Rose Drops',
      shadeDescription: 'Translucent rosy multi-weight hyaluronic serum that absorbs to a dewy glass sheen.',
      sku: 'ELR-SKN-001',
      swatchColor: '#F4C6D4',
      finishType: 'Liquid',
      stock: 19,
      productImageUrl: '/images/products/rose-quartz-serum.png',
      swatchImageUrl: '/images/textures/serum-damask-rose.webp',
      textureImageUrl: '/images/textures/serum-damask-rose.webp',
      applicationImageUrl: '/images/products/rose-quartz-serum-lifestyle.webp',
    },
  ],
  'cloud-hydra-whipped-creme': [
    {
      variantName: '50 ml Whipped Soufflé',
      shadeName: 'Cloud Pink Crème',
      shadeDescription: 'Airy triple-ceramide soufflé cream that cushions dry skin without heaviness.',
      sku: 'ELR-SKN-002',
      swatchColor: '#FCE8EF',
      finishType: 'Cream',
      stock: 27,
      productImageUrl: '/images/products/cloud-hydra-cream.png',
      swatchImageUrl: '/images/textures/cream-whipped-souffle.webp',
      textureImageUrl: '/images/textures/cream-whipped-souffle.webp',
      applicationImageUrl: '/images/products/cloud-hydra-cream-lifestyle.webp',
    },
  ],
  'rosewater-dew-mist-toner': [
    {
      variantName: '100 ml Botanical Mist',
      shadeName: 'Hydrosol Dew Mist',
      shadeDescription: 'Micro-fine organic Damask rosewater cloud for instant hydration and makeup melt.',
      sku: 'ELR-ESS-001',
      swatchColor: '#F8E0E8',
      finishType: 'Liquid',
      stock: 44,
      productImageUrl: '/images/products/rose-mist-toner.png',
      swatchImageUrl: '/images/textures/mist-hydrosol-dew.webp',
      textureImageUrl: '/images/textures/mist-hydrosol-dew.webp',
      applicationImageUrl: '/images/products/rose-mist-toner-closeup.webp',
    },
  ],
};

function seedProductVariantsIdempotently(db) {
  const existingVariantCount = db.prepare('SELECT COUNT(*) AS count FROM product_variants').get().count;
  if (existingVariantCount > 0) return;

  const prods = db.prepare('SELECT id, slug, stock FROM products').all();
  const insVar = db.prepare(`
    INSERT INTO product_variants (
      product_id, variant_name, shade_name, shade_description, sku, swatch_color,
      finish_type, price, stock, low_stock_threshold, is_active, sort_order,
      product_image_url, swatch_image_url, texture_image_url, application_image_url
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)
  `);
  const insVarImg = db.prepare(`
    INSERT INTO product_variant_images (variant_id, image_url, image_type, alt_text, is_primary, sort_order)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const syncProdTotals = db.prepare(
    'UPDATE products SET stock = ?, shade_or_size = ?, variations_json = ? WHERE id = ?'
  );

  for (const p of prods) {
    const entries = PRODUCT_VARIANTS_SEED[p.slug];
    if (!entries || entries.length === 0) continue;

    let totalStock = 0;
    const names = [];
    entries.forEach((v, idx) => {
      totalStock += v.stock;
      names.push(v.variantName);
      const r = insVar.run(
        p.id,
        v.variantName,
        v.shadeName,
        v.shadeDescription,
        v.sku,
        v.swatchColor,
        v.finishType,
        v.price ?? null,
        v.stock,
        8,
        idx,
        v.productImageUrl,
        v.swatchImageUrl,
        v.textureImageUrl,
        v.applicationImageUrl || ''
      );
      const vid = r.lastInsertRowid;
      insVarImg.run(vid, v.productImageUrl, 'product_angle', `${v.shadeName} product angle`, 1, 0);
      if (v.swatchImageUrl) {
        insVarImg.run(vid, v.swatchImageUrl, 'swatch', `${v.shadeName} swatch`, 0, 1);
      }
      if (v.textureImageUrl && v.textureImageUrl !== v.swatchImageUrl) {
        insVarImg.run(vid, v.textureImageUrl, 'texture', `${v.shadeName} texture close-up`, 0, 2);
      }
      if (v.applicationImageUrl) {
        insVarImg.run(vid, v.applicationImageUrl, 'application', `${v.shadeName} application view`, 0, 3);
      }
    });

    syncProdTotals.run(totalStock, names[0], JSON.stringify(names), p.id);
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
