import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import pg from 'pg';
import { env } from '../config/env.js';
import {
  assertPreviewDatabaseUrl,
  resolvePreviewPgSslConfig,
} from '../config/previewGuard.js';
import { centsToFixed, toCents } from '../utils/money.js';

const { Pool } = pg;

export const ALLOWED_MIGRATION_TABLES = [
  'categories',
  'products',
  'product_images',
  'product_variants',
  'product_variant_images',
  'collections',
  'collection_products',
  'promotions',
  'cms_content',
  'media_library',
  'system_settings',
  'stock_movements',
];

export const EXCLUDED_MIGRATION_TABLES = [
  'users',
  'sessions',
  'auth_lockouts',
  'password_resets',
  'cart_items',
  'wishlists',
  'addresses',
  'recently_viewed',
  'orders',
  'order_items',
  'notifications',
  'reviews',
  'admin_notifications',
  'audit_logs',
  'contact_messages',
  'newsletter_subscribers',
];

const IDENTITY_TABLES = [
  'categories',
  'products',
  'product_images',
  'product_variants',
  'product_variant_images',
  'collections',
  'promotions',
  'media_library',
  'stock_movements',
];

const ALLOWED_NON_ORDER_MOVEMENT_TYPES = new Set([
  'initial_seed',
  'initial_intake',
  'restock',
  'manual_adjustment',
]);

/**
 * Normalizes SQLite UTC datetime strings ("YYYY-MM-DD HH:MM:SS" or ISO-8601)
 * cleanly to JS Date objects in UTC for PostgreSQL TIMESTAMPTZ parameters.
 */
export function parseSqliteTimestamp(value, fallback = null) {
  if (value === null || value === undefined || value === '') {
    return fallback;
  }
  const raw = String(value).trim();
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(raw)
    ? `${raw.replace(' ', 'T')}Z`
    : raw;
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Invalid timestamp value encountered in SQLite: "${raw}"`);
  }
  return parsed;
}

export function parseRedactedPgTarget(databaseUrl) {
  if (!databaseUrl) return null;
  let parsed;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    throw new Error('DATABASE_URL is not a valid connection URL.');
  }
  if (!['postgres:', 'postgresql:'].includes(parsed.protocol)) {
    throw new Error('DATABASE_URL must use postgresql:// or postgres:// scheme.');
  }
  const dbName = parsed.pathname.replace(/^\//, '').trim();
  if (!dbName) {
    throw new Error('DATABASE_URL must explicitly specify a target database name in its path.');
  }
  return {
    host: parsed.hostname || 'unknown',
    port: parsed.port || '5432',
    database: dbName,
    user: parsed.username || 'unknown',
    redactedUri: `${parsed.protocol}//${parsed.username ? `${parsed.username}@` : ''}${parsed.hostname}${parsed.port ? `:${parsed.port}` : ''}/${dbName}`,
  };
}

export function extractSourceAndValidate(sqliteDb) {
  const sourceTables = sqliteDb
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
    )
    .all()
    .map((r) => r.name);

  const allowSet = new Set(ALLOWED_MIGRATION_TABLES);
  const excludeSet = new Set(EXCLUDED_MIGRATION_TABLES);
  const unclassified = sourceTables.filter((t) => !allowSet.has(t) && !excludeSet.has(t));
  if (unclassified.length > 0) {
    throw new Error(
      `Unclassified SQLite table(s) detected: ${unclassified.join(', ')}. Add to allowlist or exclusion list before migrating.`
    );
  }

  const preCounts = {};
  for (const t of sourceTables) {
    preCounts[t] = sqliteDb.prepare(`SELECT COUNT(*) AS cnt FROM "${t}"`).get().cnt;
  }

  const discrepancies = [];

  // Read allowlisted rows strictly read-only
  const categories = sqliteDb.prepare('SELECT * FROM categories ORDER BY id ASC').all();
  const products = sqliteDb.prepare('SELECT * FROM products ORDER BY id ASC').all();
  const productImages = sqliteDb.prepare('SELECT * FROM product_images ORDER BY id ASC').all();
  const productVariants = sqliteDb.prepare('SELECT * FROM product_variants ORDER BY id ASC').all();
  const productVariantImages = sqliteDb
    .prepare('SELECT * FROM product_variant_images ORDER BY id ASC')
    .all();
  const collections = sqliteDb.prepare('SELECT * FROM collections ORDER BY id ASC').all();
  const collectionProducts = sqliteDb
    .prepare('SELECT * FROM collection_products ORDER BY collection_id ASC, product_id ASC')
    .all();
  const promotions = sqliteDb.prepare('SELECT * FROM promotions ORDER BY id ASC').all();
  const cmsContent = sqliteDb.prepare('SELECT * FROM cms_content ORDER BY section_key ASC').all();
  const mediaLibrary = sqliteDb.prepare('SELECT * FROM media_library ORDER BY id ASC').all();
  const systemSettings = sqliteDb
    .prepare('SELECT * FROM system_settings ORDER BY setting_key ASC')
    .all();

  const allMovements = sqliteDb.prepare('SELECT * FROM stock_movements ORDER BY id ASC').all();
  const excludedMovements = allMovements.filter(
    (m) => m.order_id !== null || !ALLOWED_NON_ORDER_MOVEMENT_TYPES.has(m.movement_type)
  );
  const stockMovements = allMovements.filter(
    (m) => m.order_id === null && ALLOWED_NON_ORDER_MOVEMENT_TYPES.has(m.movement_type)
  );

  // Verify foreign-key integrity and inventory consistency (report discrepancies, never silently fix)
  const catSlugs = new Set(categories.map((c) => c.slug));
  const prodIds = new Set(products.map((p) => p.id));
  const varMap = new Map(productVariants.map((v) => [v.id, v]));
  const colIds = new Set(collections.map((c) => c.id));

  for (const p of products) {
    if (!catSlugs.has(p.category_slug)) {
      discrepancies.push(`Product #${p.id} (${p.slug}) references missing category_slug "${p.category_slug}".`);
    }
    const prodVars = productVariants.filter((v) => v.product_id === p.id);
    if (prodVars.length > 0) {
      const activeSum = prodVars
        .filter((v) => Number(v.is_active) === 1)
        .reduce((sum, v) => sum + Number(v.stock || 0), 0);
      if (activeSum !== Number(p.stock || 0)) {
        discrepancies.push(
          `Inventory mismatch on product #${p.id} (${p.slug}): products.stock=${p.stock}, active variants sum=${activeSum}.`
        );
      }
    }
  }

  for (const img of productImages) {
    if (!prodIds.has(img.product_id)) {
      discrepancies.push(`product_images #${img.id} references missing product_id=${img.product_id}.`);
    }
  }
  for (const v of productVariants) {
    if (!prodIds.has(v.product_id)) {
      discrepancies.push(`product_variants #${v.id} references missing product_id=${v.product_id}.`);
    }
  }
  for (const vi of productVariantImages) {
    if (!varMap.has(vi.variant_id)) {
      discrepancies.push(`product_variant_images #${vi.id} references missing variant_id=${vi.variant_id}.`);
    }
  }
  for (const cp of collectionProducts) {
    if (!colIds.has(cp.collection_id) || !prodIds.has(cp.product_id)) {
      discrepancies.push(
        `collection_products (${cp.collection_id}, ${cp.product_id}) has missing collection or product.`
      );
    }
  }
  for (const pr of promotions) {
    if (pr.product_id !== null && !prodIds.has(pr.product_id)) {
      discrepancies.push(`promotions #${pr.id} references missing product_id=${pr.product_id}.`);
    }
    if (pr.category_slug && !catSlugs.has(pr.category_slug)) {
      discrepancies.push(`promotions #${pr.id} references missing category_slug="${pr.category_slug}".`);
    }
  }
  for (const sm of stockMovements) {
    if (!prodIds.has(sm.product_id)) {
      discrepancies.push(`stock_movements #${sm.id} references missing product_id=${sm.product_id}.`);
    }
    if (sm.variant_id !== null && !varMap.has(sm.variant_id)) {
      discrepancies.push(`stock_movements #${sm.id} references missing variant_id=${sm.variant_id}.`);
    }
    if (sm.order_id !== null) {
      discrepancies.push(`stock_movements #${sm.id} unexpectedly retains order_id=${sm.order_id}.`);
    }
  }

  for (const s of systemSettings) {
    try {
      JSON.parse(s.setting_json || '{}');
    } catch {
      discrepancies.push(`system_settings "${s.setting_key}" contains invalid JSON.`);
    }
  }

  // Verify stock movements won't cause duplicate initial seeding or alter product stocks
  const totalProductStock = products.reduce((sum, p) => sum + Number(p.stock || 0), 0);
  const totalVariantStock = productVariants.reduce((sum, v) => sum + Number(v.stock || 0), 0);

  return {
    sourceTables,
    preCounts,
    discrepancies,
    inventoryAudit: {
      productCount: products.length,
      variantCount: productVariants.length,
      totalProductStock,
      totalVariantStock,
      nonOrderMovementsIncluded: stockMovements.length,
      orderMovementsExcluded: excludedMovements.length,
    },
    records: {
      categories,
      products,
      product_images: productImages,
      product_variants: productVariants,
      product_variant_images: productVariantImages,
      collections,
      collection_products: collectionProducts,
      promotions,
      cms_content: cmsContent,
      media_library: mediaLibrary,
      system_settings: systemSettings,
      stock_movements: stockMovements,
    },
  };
}

export async function runSqliteToPostgresMigration({
  sqlitePath = env.dbPath,
  databaseUrl = '',
  execute = false,
  targetDb = '',
  preview = false,
  previewDatabaseUrl = env.previewDatabaseUrl,
  prodDatabaseUrl = process.env.DATABASE_URL || '',
  testDatabaseUrl = process.env.TEST_DATABASE_URL || '',
  poolOverride = null,
} = {}) {
  let effectiveDatabaseUrl = String(databaseUrl || '').trim();
  let effectiveSsl = env.pgSsl;

  if (preview) {
    const previewMeta = assertPreviewDatabaseUrl(previewDatabaseUrl, {
      prodDatabaseUrl,
      testDatabaseUrl,
      requireExactTargetName: 'elare_preview',
    });
    if (execute && targetDb !== 'elare_preview') {
      throw new Error(
        `Execution aborted: --preview mode requires --target-db=elare_preview (got "${targetDb || 'none'}").`
      );
    }
    if (targetDb && targetDb !== 'elare_preview') {
      throw new Error(
        `Preview mode requires target database "elare_preview", got "${targetDb}".`
      );
    }
    if (execute) {
      effectiveDatabaseUrl = previewMeta.databaseUrl;
      effectiveSsl = resolvePreviewPgSslConfig(previewMeta);
    }
  }

  if (!fs.existsSync(sqlitePath)) {
    throw new Error(`Source SQLite database not found at: ${sqlitePath}`);
  }

  const sqliteDb = new DatabaseSync(sqlitePath, { readOnly: true });
  let extracted;
  try {
    extracted = extractSourceAndValidate(sqliteDb);
  } finally {
    sqliteDb.close();
  }

  const expectedMigratedCounts = Object.fromEntries(
    ALLOWED_MIGRATION_TABLES.map((t) => [t, extracted.records[t].length])
  );
  const excludedCounts = Object.fromEntries(
    EXCLUDED_MIGRATION_TABLES.map((t) => [t, extracted.preCounts[t] ?? 0])
  );

  if (extracted.discrepancies.length > 0) {
    return {
      ok: false,
      mode: execute ? 'execute' : 'dry-run',
      discrepancies: extracted.discrepancies,
      preCounts: extracted.preCounts,
      expectedMigratedCounts,
      excludedCounts,
      inventoryAudit: extracted.inventoryAudit,
      postCounts: null,
    };
  }

  if (!execute) {
    return {
      ok: true,
      mode: 'dry-run',
      discrepancies: [],
      preCounts: extracted.preCounts,
      expectedMigratedCounts,
      excludedCounts,
      inventoryAudit: extracted.inventoryAudit,
      postCounts: null,
    };
  }

  // Explicit safety gates for --execute mode
  if (!effectiveDatabaseUrl) {
    throw new Error(
      'Execution aborted: DATABASE_URL must be explicitly provided for --execute mode (no default credentials allowed).'
    );
  }
  const pgTarget = parseRedactedPgTarget(effectiveDatabaseUrl);
  if (!targetDb || targetDb !== pgTarget.database) {
    throw new Error(
      `Execution aborted: destination database not clearly confirmed. Pass --target-db=${pgTarget.database} to match DATABASE_URL target "${pgTarget.database}".`
    );
  }
  if (preview && pgTarget.database !== 'elare_preview') {
    throw new Error(
      `Execution aborted: preview migration may only target "elare_preview", got "${pgTarget.database}".`
    );
  }

  const schemaSqlPath = path.join(env.rootDir, 'database', 'schema-pg.sql');
  const schemaSql = fs.readFileSync(schemaSqlPath, 'utf-8');

  const pool =
    poolOverride ||
    new Pool({
      connectionString: effectiveDatabaseUrl,
      max: 2,
      ssl: effectiveSsl,
    });

  const client = await pool.connect();
  const postCounts = {};

  try {
    await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
    await client.query('SELECT pg_advisory_xact_lock(74820191)');
    await client.query(schemaSql);

    // Prevent duplicating or partially overwriting data: verify ALL 12 allowlisted
    // and all 16 excluded destination PostgreSQL tables are completely empty before import.
    const nonEmptyTables = [];
    for (const guardTbl of [...ALLOWED_MIGRATION_TABLES, ...EXCLUDED_MIGRATION_TABLES]) {
      const checkRes = await client.query(`SELECT COUNT(*)::int AS cnt FROM "${guardTbl}"`);
      if (checkRes.rows[0].cnt > 0) {
        nonEmptyTables.push(`${guardTbl} (${checkRes.rows[0].cnt} rows)`);
      }
    }
    if (nonEmptyTables.length > 0) {
      throw new Error(
        `Destination database is not empty. Non-empty tables: ${nonEmptyTables.join(', ')}. Refusing to overwrite or duplicate PostgreSQL data.`
      );
    }

    const r = extracted.records;

    // 1. categories
    for (const c of r.categories) {
      await client.query(
        `INSERT INTO categories (id, slug, name, description, image_url, display_order, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [c.id, c.slug, c.name, c.description, c.image_url, c.display_order, Boolean(c.is_active)]
      );
    }

    // 2. products (resetting rating = 0, review_count = 0 because old reviews are excluded)
    for (const p of r.products) {
      await client.query(
        `INSERT INTO products (
          id, slug, sku, name, brand, product_type, category_slug, short_description,
          full_description, ingredients, how_to_use, shade_or_size, variations_json,
          price, original_price, cost_price, discount_percent, rating, review_count,
          stock, reserved_stock, low_stock_threshold, status, image_url, gallery_urls,
          swatch_composition_image, is_featured, is_bestseller, is_new_arrival,
          created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27, $28, $29, $30, $31)`,
        [
          p.id,
          p.slug,
          p.sku || '',
          p.name,
          p.brand || 'Elaré',
          p.product_type || 'Cosmetics',
          p.category_slug,
          p.short_description,
          p.full_description,
          p.ingredients,
          p.how_to_use,
          p.shade_or_size,
          p.variations_json || '[]',
          centsToFixed(toCents(p.price)),
          p.original_price !== null ? centsToFixed(toCents(p.original_price)) : null,
          centsToFixed(toCents(p.cost_price ?? 0)),
          p.discount_percent || 0,
          '0.0',
          0,
          p.stock,
          p.reserved_stock ?? 0,
          p.low_stock_threshold ?? 10,
          p.status || 'active',
          p.image_url,
          p.gallery_urls || '[]',
          p.swatch_composition_image || '',
          Boolean(p.is_featured),
          Boolean(p.is_bestseller),
          Boolean(p.is_new_arrival),
          parseSqliteTimestamp(p.created_at, new Date()),
          parseSqliteTimestamp(p.updated_at || p.created_at, new Date()),
        ]
      );
    }

    // 3. product_images
    for (const img of r.product_images) {
      await client.query(
        `INSERT INTO product_images (id, product_id, image_url, view_label, sort_order)
         VALUES ($1, $2, $3, $4, $5)`,
        [img.id, img.product_id, img.image_url, img.view_label, img.sort_order]
      );
    }

    // 4. product_variants
    for (const v of r.product_variants) {
      await client.query(
        `INSERT INTO product_variants (
          id, product_id, variant_name, shade_name, shade_description, sku, swatch_color,
          finish_type, price, stock, low_stock_threshold, is_active, sort_order,
          product_image_url, swatch_image_url, texture_image_url, application_image_url,
          swatch_pos_x, swatch_pos_y, swatch_angle, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22)`,
        [
          v.id,
          v.product_id,
          v.variant_name,
          v.shade_name,
          v.shade_description || '',
          v.sku || '',
          v.swatch_color || '#B65D78',
          v.finish_type || '',
          v.price !== null && v.price !== undefined ? centsToFixed(toCents(v.price)) : null,
          v.stock,
          v.low_stock_threshold ?? 10,
          Boolean(v.is_active),
          v.sort_order ?? 0,
          v.product_image_url || '',
          v.swatch_image_url || '',
          v.texture_image_url || '',
          v.application_image_url || '',
          v.swatch_pos_x ?? null,
          v.swatch_pos_y ?? null,
          v.swatch_angle ?? -42,
          parseSqliteTimestamp(v.created_at, new Date()),
          parseSqliteTimestamp(v.updated_at || v.created_at, new Date()),
        ]
      );
    }

    // 5. product_variant_images
    for (const vi of r.product_variant_images) {
      await client.query(
        `INSERT INTO product_variant_images (
          id, variant_id, image_url, image_type, alt_text, is_primary, sort_order
        ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          vi.id,
          vi.variant_id,
          vi.image_url,
          vi.image_type || 'product_angle',
          vi.alt_text || '',
          Boolean(vi.is_primary),
          vi.sort_order ?? 0,
        ]
      );
    }

    // 6. collections & collection_products
    for (const col of r.collections) {
      await client.query(
        `INSERT INTO collections (id, slug, title, description, image_url, display_order, is_active, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          col.id,
          col.slug,
          col.title,
          col.description,
          col.image_url,
          col.display_order ?? 0,
          Boolean(col.is_active),
          parseSqliteTimestamp(col.created_at, new Date()),
        ]
      );
    }
    for (const cp of r.collection_products) {
      await client.query(
        `INSERT INTO collection_products (collection_id, product_id, sort_order)
         VALUES ($1, $2, $3)`,
        [cp.collection_id, cp.product_id, cp.sort_order ?? 0]
      );
    }

    // 7. promotions (old admin created_by scrubbed to NULL)
    for (const pr of r.promotions) {
      await client.query(
        `INSERT INTO promotions (
          id, name, description, discount_type, discount_value, scope_type,
          product_id, category_slug, starts_at, ends_at, is_active, created_by, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NULL, $12)`,
        [
          pr.id,
          pr.name,
          pr.description || '',
          pr.discount_type,
          centsToFixed(toCents(pr.discount_value)),
          pr.scope_type,
          pr.product_id ?? null,
          pr.category_slug ?? null,
          parseSqliteTimestamp(pr.starts_at),
          parseSqliteTimestamp(pr.ends_at),
          Boolean(pr.is_active),
          parseSqliteTimestamp(pr.created_at, new Date()),
        ]
      );
    }

    // 8. cms_content (updated_by scrubbed to NULL)
    for (const cms of r.cms_content) {
      await client.query(
        `INSERT INTO cms_content (
          section_key, title, subtitle, body, image_url, payload_json, is_active, updated_by, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, NULL, $8)`,
        [
          cms.section_key,
          cms.title || '',
          cms.subtitle || '',
          cms.body || '',
          cms.image_url || '',
          cms.payload_json || '{}',
          Boolean(cms.is_active),
          parseSqliteTimestamp(cms.updated_at, new Date()),
        ]
      );
    }

    // 9. media_library (uploaded_by scrubbed to NULL)
    for (const m of r.media_library) {
      await client.query(
        `INSERT INTO media_library (
          id, filename, original_name, url, mime_type, size_bytes, folder, alt_text, uploaded_by, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NULL, $9)`,
        [
          m.id,
          m.filename,
          m.original_name,
          m.url,
          m.mime_type || 'image/png',
          m.size_bytes ?? 0,
          m.folder || 'general',
          m.alt_text || '',
          parseSqliteTimestamp(m.created_at, new Date()),
        ]
      );
    }

    // 10. system_settings (updated_by scrubbed to NULL)
    for (const st of r.system_settings) {
      await client.query(
        `INSERT INTO system_settings (setting_key, setting_json, updated_by, updated_at)
         VALUES ($1, $2, NULL, $3)`,
        [
          st.setting_key,
          st.setting_json || '{}',
          parseSqliteTimestamp(st.updated_at, new Date()),
        ]
      );
    }

    // 11. non-order stock_movements (admin_id & order_id scrubbed to NULL; preserves ledger without deleted-admin labels)
    for (const sm of r.stock_movements) {
      const sanitizedAdminName = sm.admin_id !== null ? 'System (Legacy Pre-Cutover)' : sm.admin_name || 'System';
      await client.query(
        `INSERT INTO stock_movements (
          id, product_id, variant_id, movement_type, previous_stock, quantity_delta,
          new_stock, reason, supplier, reference_number, notes, admin_id, admin_name, order_id, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NULL, $12, NULL, $13)`,
        [
          sm.id,
          sm.product_id,
          sm.variant_id ?? null,
          sm.movement_type,
          sm.previous_stock,
          sm.quantity_delta,
          sm.new_stock,
          sm.reason,
          sm.supplier || '',
          sm.reference_number || '',
          sm.notes || '',
          sanitizedAdminName,
          parseSqliteTimestamp(sm.created_at, new Date()),
        ]
      );
    }

    // 12. Reset PostgreSQL identity sequences cleanly after explicit ID inserts
    for (const tbl of IDENTITY_TABLES) {
      await client.query(
        `SELECT setval(
           pg_get_serial_sequence($1, 'id'),
           GREATEST(COALESCE((SELECT MAX(id) FROM "${tbl}"), 1), 1),
           (SELECT EXISTS(SELECT 1 FROM "${tbl}"))
         )`,
        [tbl]
      );
    }

    // 13. Post-migration verification inside the same transaction prior to COMMIT
    for (const tbl of [...ALLOWED_MIGRATION_TABLES, ...EXCLUDED_MIGRATION_TABLES]) {
      const cntRes = await client.query(`SELECT COUNT(*)::int AS cnt FROM "${tbl}"`);
      postCounts[tbl] = cntRes.rows[0].cnt;
    }

    for (const tbl of ALLOWED_MIGRATION_TABLES) {
      if (postCounts[tbl] !== expectedMigratedCounts[tbl]) {
        throw new Error(
          `Post-migration parity mismatch on "${tbl}": expected ${expectedMigratedCounts[tbl]}, got ${postCounts[tbl]}.`
        );
      }
    }
    for (const tbl of EXCLUDED_MIGRATION_TABLES) {
      if (postCounts[tbl] !== 0) {
        throw new Error(`Excluded table "${tbl}" unexpectedly contains ${postCounts[tbl]} row(s).`);
      }
    }

    await client.query('COMMIT');
    return {
      ok: true,
      mode: 'execute',
      target: pgTarget.redactedUri,
      discrepancies: [],
      preCounts: extracted.preCounts,
      expectedMigratedCounts,
      excludedCounts,
      inventoryAudit: extracted.inventoryAudit,
      postCounts,
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
    if (!poolOverride) {
      await pool.end();
    }
  }
}

function parseCliArgs(argv) {
  const execute = argv.includes('--execute');
  const dryRun = argv.includes('--dry-run') || !execute;
  const preview = argv.includes('--preview') || env.isPreviewMode;
  const targetDbArg = argv.find((a) => a.startsWith('--target-db=')) || '';
  const targetDb = targetDbArg ? targetDbArg.slice('--target-db='.length).trim() : '';
  return { execute: execute && !argv.includes('--dry-run'), dryRun, preview, targetDb };
}

async function main() {
  const args = parseCliArgs(process.argv.slice(2));
  const report = await runSqliteToPostgresMigration({
    sqlitePath: env.dbPath,
    databaseUrl: args.execute
      ? args.preview
        ? env.previewDatabaseUrl
        : String(process.env.DATABASE_URL || '').trim()
      : '',
    execute: args.execute,
    preview: args.preview,
    targetDb: args.targetDb,
  });

  console.log('\n=== ELARE SQLITE -> POSTGRESQL MIGRATION REPORT ===');
  console.log(`Mode: ${report.mode.toUpperCase()}`);
  console.log(`Source SQLite (read-only): ${env.dbPath}`);
  if (report.target) {
    console.log(`Target PostgreSQL: ${report.target}`);
  } else {
    console.log('Target PostgreSQL: NONE (dry-run — zero PostgreSQL writes)');
  }
  console.log(`Discrepancies: ${report.discrepancies.length}`);
  if (report.discrepancies.length > 0) {
    for (const d of report.discrepancies) {
      console.error(`  [ERROR] ${d}`);
    }
    process.exitCode = 1;
    return;
  }
  console.log('\nInventory Verification:', JSON.stringify(report.inventoryAudit, null, 2));
  console.log('\nAllowlisted Tables (Expected -> Migrated):');
  for (const tbl of ALLOWED_MIGRATION_TABLES) {
    const post = report.postCounts ? report.postCounts[tbl] : '(dry-run skipped)';
    console.log(`  - ${tbl}: source=${report.preCounts[tbl]} | planned=${report.expectedMigratedCounts[tbl]} | postgres=${post}`);
  }
  console.log('\nExcluded Tables (Source -> Migrated):');
  for (const tbl of EXCLUDED_MIGRATION_TABLES) {
    const post = report.postCounts ? report.postCounts[tbl] : 0;
    console.log(`  - ${tbl}: source=${report.excludedCounts[tbl]} | postgres=${post} (EXCLUDED)`);
  }
}

const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  main().catch((err) => {
    console.error('[Elaré Migration Error]', err.message);
    process.exitCode = 1;
  });
}
