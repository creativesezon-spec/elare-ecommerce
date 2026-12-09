import fs from 'node:fs';
import path from 'node:path';
import { getDb } from '../config/db.js';
import { env } from '../config/env.js';
import { hasPermission } from '../config/roles.js';
import { createAdminNotification, recordAuditLog } from '../models/auditModel.js';
import {
  attachImagesToProducts,
  findProductBySlugOrId,
  formatProductRow,
  listCategories,
  listProducts,
  recalculateProductRating,
  syncProductAggregateStock,
} from '../models/productModel.js';
import { sanitizeText } from '../middleware/validation.js';

function slugify(str) {
  return String(str || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

/* ===========================
   PRODUCT MANAGEMENT CRUD
   =========================== */
export function getAdminProducts(req, res) {
  const db = getDb();
  const { category, search, status, stockStatus, sort } = req.query;
  let products = listProducts(db, {
    category: category || undefined,
    search: search || undefined,
    sort: sort || undefined,
    includeUnpublished: true,
  });

  if (status && status !== 'all') {
    products = products.filter((p) => p.status === status);
  } else {
    products = products.filter((p) => p.status !== 'archived');
  }

  if (stockStatus === 'low_stock') {
    products = products.filter((p) => p.stock > 0 && p.stock <= p.lowStockThreshold);
  } else if (stockStatus === 'out_of_stock') {
    products = products.filter((p) => p.stock <= 0);
  } else if (stockStatus === 'in_stock') {
    products = products.filter((p) => p.stock > p.lowStockThreshold);
  }

  // Restrict costPrice visibility to authorized inventory/super roles
  const canSeeCost = hasPermission(req.adminUser.role, 'inventory.read');
  if (!canSeeCost) {
    products = products.map(({ costPrice, ...rest }) => rest);
  }

  return res.json({ products });
}

export function getAdminProductDetail(req, res) {
  const db = getDb();
  const product = findProductBySlugOrId(db, req.params.id, { includeUnpublished: true });
  if (!product) {
    return res.status(404).json({ error: 'Product not found.' });
  }
  return res.json({ product });
}

function validateVariantPayload(v, productStatus = 'active', existingVariantId = null, db = null, productId = null) {
  const variantName = sanitizeText(v?.variantName || v?.shadeName || '', 100);
  const shadeName = sanitizeText(v?.shadeName || variantName, 80);
  const shadeDescription = sanitizeText(v?.shadeDescription || '', 300);
  const sku = sanitizeText(v?.sku || '', 50);
  const swatchColor = /^#[0-9a-fA-F]{3,8}$/.test(String(v?.swatchColor || '').trim())
    ? String(v.swatchColor).trim()
    : '#B65D78';
  const finishType = sanitizeText(v?.finishType || '', 40);
  const hasCustomPrice = v?.price !== null && v?.price !== undefined && v?.price !== '';
  const price = hasCustomPrice ? Number(v.price) : null;
  const stock = Math.max(0, Number.parseInt(v?.stock ?? 0, 10) || 0);
  const lowStockThreshold = Math.max(1, Number.parseInt(v?.lowStockThreshold ?? 8, 10) || 8);
  const isActive = v?.isActive !== undefined ? Boolean(v.isActive) : true;
  const productImageUrl = String(v?.productImageUrl || '').trim();
  const swatchImageUrl = String(v?.swatchImageUrl || '').trim();
  const textureImageUrl = String(v?.textureImageUrl || '').trim();
  const applicationImageUrl = String(v?.applicationImageUrl || '').trim();

  if (!variantName || variantName.length < 2) {
    return { error: 'Each product variant requires a valid variant and shade name.' };
  }
  if (price !== null && (!Number.isFinite(price) || price < 149 || price > 499)) {
    return { error: `Variant "${variantName}" price must be between ₱149 and ₱499.` };
  }
  if (isActive && productStatus === 'active' && !productImageUrl && !textureImageUrl) {
    return { error: `Active variant "${variantName}" requires at least a variant image or texture preview before publishing.` };
  }
  if (db && sku) {
    const dup = db
      .prepare(
        existingVariantId
          ? 'SELECT id FROM product_variants WHERE LOWER(sku) = LOWER(?) AND id != ?'
          : productId
          ? 'SELECT id FROM product_variants WHERE LOWER(sku) = LOWER(?) AND product_id != ?'
          : 'SELECT id FROM product_variants WHERE LOWER(sku) = LOWER(?)'
      )
      .get(...(existingVariantId ? [sku, existingVariantId] : productId ? [sku, productId] : [sku]));
    if (dup) {
      return { error: `SKU "${sku}" is already assigned to another variant.` };
    }
  }

  const swatchPosX =
    v?.swatchPosX !== null && v?.swatchPosX !== undefined && v?.swatchPosX !== ''
      ? Math.min(98, Math.max(2, Number(v.swatchPosX)))
      : null;
  const swatchPosY =
    v?.swatchPosY !== null && v?.swatchPosY !== undefined && v?.swatchPosY !== ''
      ? Math.min(98, Math.max(2, Number(v.swatchPosY)))
      : null;
  const swatchAngle =
    v?.swatchAngle !== null && v?.swatchAngle !== undefined && v?.swatchAngle !== ''
      ? Number(v.swatchAngle)
      : -42;

  return {
    data: {
      variantName,
      shadeName,
      shadeDescription,
      sku,
      swatchColor,
      finishType,
      price,
      stock,
      lowStockThreshold,
      isActive: isActive ? 1 : 0,
      productImageUrl,
      swatchImageUrl,
      textureImageUrl,
      applicationImageUrl,
      swatchPosX: Number.isFinite(swatchPosX) ? swatchPosX : null,
      swatchPosY: Number.isFinite(swatchPosY) ? swatchPosY : null,
      swatchAngle: Number.isFinite(swatchAngle) ? swatchAngle : -42,
    },
  };
}

function saveVariantImages(db, variantId, v) {
  db.prepare('DELETE FROM product_variant_images WHERE variant_id = ?').run(variantId);
  const ins = db.prepare(`
    INSERT INTO product_variant_images (variant_id, image_url, image_type, alt_text, is_primary, sort_order)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  let order = 0;
  if (v.productImageUrl) {
    ins.run(variantId, v.productImageUrl, 'product_angle', `${v.shadeName} product angle`, 1, order++);
  }
  if (v.swatchImageUrl) {
    ins.run(variantId, v.swatchImageUrl, 'swatch', `${v.shadeName} swatch`, v.productImageUrl ? 0 : 1, order++);
  }
  if (v.textureImageUrl && v.textureImageUrl !== v.swatchImageUrl) {
    ins.run(variantId, v.textureImageUrl, 'texture', `${v.shadeName} texture close-up`, 0, order++);
  }
  if (v.applicationImageUrl) {
    ins.run(variantId, v.applicationImageUrl, 'application', `${v.shadeName} application view`, 0, order++);
  }
}

function syncProductVariantsList(db, productId, rawVariants, productStatus, defaultImgUrl) {
  if (!Array.isArray(rawVariants)) return null;

  const validated = [];
  const seenSkus = new Set();
  for (const item of rawVariants) {
    const candidate = {
      ...item,
      productImageUrl:
        item?.productImageUrl !== undefined ? item.productImageUrl : defaultImgUrl,
    };
    const res = validateVariantPayload(candidate, productStatus, item?.id || null, db, productId);
    if (res.error) return { error: res.error };
    if (res.data.sku) {
      const lower = res.data.sku.toLowerCase();
      if (seenSkus.has(lower)) {
        return { error: `Duplicate variant SKU "${res.data.sku}" within product.` };
      }
      seenSkus.add(lower);
    }
    validated.push({ id: item?.id ? Number(item.id) : null, data: res.data });
  }

  const existingIds = db
    .prepare('SELECT id FROM product_variants WHERE product_id = ?')
    .all(productId)
    .map((r) => r.id);
  const keepIds = new Set(validated.filter((v) => v.id).map((v) => v.id));

  for (const eid of existingIds) {
    if (!keepIds.has(eid)) {
      db.prepare('DELETE FROM product_variants WHERE id = ? AND product_id = ?').run(eid, productId);
    }
  }

  const updVar = db.prepare(`
    UPDATE product_variants
    SET variant_name = ?, shade_name = ?, shade_description = ?, sku = ?, swatch_color = ?,
        finish_type = ?, price = ?, stock = ?, low_stock_threshold = ?, is_active = ?,
        sort_order = ?, product_image_url = ?, swatch_image_url = ?, texture_image_url = ?,
        application_image_url = ?, swatch_pos_x = ?, swatch_pos_y = ?, swatch_angle = ?,
        updated_at = datetime('now')
    WHERE id = ? AND product_id = ?
  `);
  const insVar = db.prepare(`
    INSERT INTO product_variants (
      product_id, variant_name, shade_name, shade_description, sku, swatch_color,
      finish_type, price, stock, low_stock_threshold, is_active, sort_order,
      product_image_url, swatch_image_url, texture_image_url, application_image_url,
      swatch_pos_x, swatch_pos_y, swatch_angle
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  validated.forEach((entry, idx) => {
    const d = entry.data;
    let vid = entry.id;
    if (vid && existingIds.includes(vid)) {
      updVar.run(
        d.variantName,
        d.shadeName,
        d.shadeDescription,
        d.sku,
        d.swatchColor,
        d.finishType,
        d.price,
        d.stock,
        d.lowStockThreshold,
        d.isActive,
        idx,
        d.productImageUrl,
        d.swatchImageUrl,
        d.textureImageUrl,
        d.applicationImageUrl,
        d.swatchPosX,
        d.swatchPosY,
        d.swatchAngle,
        vid,
        productId
      );
    } else {
      const ins = insVar.run(
        productId,
        d.variantName,
        d.shadeName,
        d.shadeDescription,
        d.sku,
        d.swatchColor,
        d.finishType,
        d.price,
        d.stock,
        d.lowStockThreshold,
        d.isActive,
        idx,
        d.productImageUrl,
        d.swatchImageUrl,
        d.textureImageUrl,
        d.applicationImageUrl,
        d.swatchPosX,
        d.swatchPosY,
        d.swatchAngle
      );
      vid = ins.lastInsertRowid;
    }
    saveVariantImages(db, vid, d);
  });

  syncProductAggregateStock(db, productId);
  return { ok: true };
}

function validateAndNormalizeImages(imagesInput, fallbackUrl) {
  if (!Array.isArray(imagesInput) || imagesInput.length === 0) {
    return [{ url: fallbackUrl, viewLabel: 'Front View' }];
  }
  return imagesInput
    .map((item, idx) => ({
      url: String(item?.url || fallbackUrl).trim(),
      viewLabel: sanitizeText(item?.viewLabel || (idx === 0 ? 'Front View' : `View ${idx + 1}`), 48),
    }))
    .filter((i) => i.url);
}

export function createAdminProduct(req, res) {
  const db = getDb();
  const body = req.body || {};
  const name = sanitizeText(body.name, 140);
  const categorySlug = sanitizeText(body.categorySlug, 80);
  const shortDescription = sanitizeText(body.shortDescription, 280);
  const fullDescription = sanitizeText(body.fullDescription || shortDescription, 2000);
  const ingredients = sanitizeText(body.ingredients || 'Botanical Rose Essence, Squalane', 1000);
  const howToUse = sanitizeText(body.howToUse || 'Apply cleanly as part of your daily ritual.', 1000);
  const shadeOrSize = sanitizeText(body.shadeOrSize || 'Standard Edition', 100);
  const sku = sanitizeText(body.sku, 40) || `ELR-${Date.now().toString(36).toUpperCase()}`;
  const brand = sanitizeText(body.brand || 'Elaré', 60);
  const productType = sanitizeText(body.productType || 'Cosmetics', 60);
  const status = ['active', 'draft', 'inactive', 'out_of_stock'].includes(body.status)
    ? body.status
    : 'active';

  const price = Number(body.price);
  const originalPrice = body.originalPrice ? Number(body.originalPrice) : null;
  const costPrice = body.costPrice !== undefined ? Number(body.costPrice) : Math.round(price * 0.52);
  const stock = Math.max(0, Number.parseInt(body.stock ?? 20, 10) || 0);
  const lowStockThreshold = Math.max(1, Number.parseInt(body.lowStockThreshold ?? 10, 10) || 10);

  if (name.length < 3 || shortDescription.length < 5) {
    return res.status(400).json({ error: 'Product name and short description are required.' });
  }
  if (!Number.isFinite(price) || price < 149 || price > 499) {
    return res.status(400).json({
      error: 'Product selling price must be between ₱149 and ₱499.',
    });
  }
  if (originalPrice !== null && (!Number.isFinite(originalPrice) || originalPrice <= price)) {
    return res.status(400).json({
      error: 'Original/compare-at price must be greater than the selling price.',
    });
  }

  const catExists = db.prepare('SELECT slug FROM categories WHERE slug = ?').get(categorySlug);
  if (!catExists) {
    return res.status(400).json({ error: 'Please choose a valid category.' });
  }

  let slug = slugify(body.slug || name);
  const dupSlug = db.prepare('SELECT id FROM products WHERE slug = ?').get(slug);
  if (dupSlug) slug = `${slug}-${Date.now().toString(36)}`;

  const imageUrl = String(body.imageUrl || '/images/products/velvet-silk-foundation.png').trim();
  const images = validateAndNormalizeImages(body.images, imageUrl);
  const primaryUrl = images[0].url;
  const discountPercent =
    originalPrice && originalPrice > price
      ? Math.round(((originalPrice - price) / originalPrice) * 100)
      : Number.parseInt(body.discountPercent || 0, 10) || 0;
  const variations = Array.isArray(body.variations) && body.variations.length > 0
    ? body.variations.map((v) => sanitizeText(v, 80)).filter(Boolean)
    : [shadeOrSize];

  const swatchCompositionImage = String(body.swatchCompositionImage || '').trim();
  const effectiveStatus = stock <= 0 && status === 'active' ? 'out_of_stock' : status;

  const ins = db
    .prepare(`
      INSERT INTO products (
        slug, sku, name, brand, product_type, category_slug, short_description,
        full_description, ingredients, how_to_use, shade_or_size, variations_json,
        price, original_price, cost_price, discount_percent, stock,
        low_stock_threshold, status, image_url, swatch_composition_image, gallery_urls,
        is_featured, is_bestseller, is_new_arrival
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      slug,
      sku,
      name,
      brand,
      productType,
      categorySlug,
      shortDescription,
      fullDescription,
      ingredients,
      howToUse,
      shadeOrSize,
      JSON.stringify(variations),
      price,
      originalPrice,
      costPrice,
      discountPercent,
      stock,
      lowStockThreshold,
      effectiveStatus,
      primaryUrl,
      swatchCompositionImage,
      JSON.stringify(images.map((i) => i.url)),
      body.isFeatured ? 1 : 0,
      body.isBestseller ? 1 : 0,
      body.isNewArrival ? 1 : 0
    );

  const productId = ins.lastInsertRowid;
  const insImg = db.prepare(
    'INSERT INTO product_images (product_id, image_url, view_label, sort_order) VALUES (?, ?, ?, ?)'
  );
  images.forEach((img, idx) => insImg.run(productId, img.url, img.viewLabel, idx));

  if (Array.isArray(body.variants) && body.variants.length > 0) {
    const varSync = syncProductVariantsList(db, productId, body.variants, effectiveStatus, primaryUrl);
    if (varSync?.error) {
      db.prepare('DELETE FROM products WHERE id = ?').run(productId);
      return res.status(400).json({ error: varSync.error });
    }
  }

  const finalProdRow = db.prepare('SELECT stock, status FROM products WHERE id = ?').get(productId);
  const finalStock = finalProdRow ? finalProdRow.stock : stock;

  if (finalStock > 0) {
    db.prepare(`
      INSERT INTO stock_movements (
        product_id, movement_type, previous_stock, quantity_delta, new_stock,
        reason, admin_id, admin_name
      ) VALUES (?, 'initial_intake', 0, ?, ?, 'New Product Initial Stock', ?, ?)
    `).run(productId, finalStock, finalStock, req.adminUser.id, req.adminUser.fullName);
  }

  recordAuditLog(db, {
    admin: req.adminUser,
    action: 'PRODUCT_CREATED',
    entityType: 'product',
    entityId: productId,
    newValue: { name, sku, price, stock: finalStock, status: finalProdRow?.status || effectiveStatus },
    reference: sku,
    ipAddress: req.ip,
  });

  const created = findProductBySlugOrId(db, productId, { includeUnpublished: true });
  return res.status(201).json({ message: `${name} created successfully.`, product: created });
}

export function updateAdminProduct(req, res) {
  const db = getDb();
  const id = Number.parseInt(req.params.id, 10);
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ error: 'Product not found.' });
  }

  const body = req.body || {};
  const name = body.name !== undefined ? sanitizeText(body.name, 140) : existing.name;
  const sku = body.sku !== undefined ? sanitizeText(body.sku, 40) : existing.sku;
  const brand = body.brand !== undefined ? sanitizeText(body.brand, 60) : existing.brand;
  const productType = body.productType !== undefined ? sanitizeText(body.productType, 60) : existing.product_type;
  const categorySlug = body.categorySlug !== undefined ? sanitizeText(body.categorySlug, 80) : existing.category_slug;
  const shortDescription = body.shortDescription !== undefined ? sanitizeText(body.shortDescription, 280) : existing.short_description;
  const fullDescription = body.fullDescription !== undefined ? sanitizeText(body.fullDescription, 2000) : existing.full_description;
  const ingredients = body.ingredients !== undefined ? sanitizeText(body.ingredients, 1000) : existing.ingredients;
  const howToUse = body.howToUse !== undefined ? sanitizeText(body.howToUse, 1000) : existing.how_to_use;
  const shadeOrSize = body.shadeOrSize !== undefined ? sanitizeText(body.shadeOrSize, 100) : existing.shade_or_size;

  const price = body.price !== undefined ? Number(body.price) : existing.price;
  if (!Number.isFinite(price) || price < 149 || price > 499) {
    return res.status(400).json({ error: 'Product price must be between ₱149 and ₱499.' });
  }

  const originalPrice =
    body.originalPrice === null || body.originalPrice === ''
      ? null
      : body.originalPrice !== undefined
      ? Number(body.originalPrice)
      : existing.original_price;
  if (originalPrice !== null && (!Number.isFinite(originalPrice) || originalPrice <= price)) {
    return res.status(400).json({ error: 'Original price must exceed the selling price.' });
  }

  const costPrice = body.costPrice !== undefined ? Number(body.costPrice) : existing.cost_price;
  const lowStockThreshold =
    body.lowStockThreshold !== undefined
      ? Math.max(1, Number.parseInt(body.lowStockThreshold, 10) || 10)
      : existing.low_stock_threshold;
  const status = ['active', 'draft', 'inactive', 'out_of_stock', 'archived'].includes(body.status)
    ? body.status
    : existing.status;

  const discountPercent =
    originalPrice && originalPrice > price
      ? Math.round(((originalPrice - price) / originalPrice) * 100)
      : 0;

  const variations = Array.isArray(body.variations)
    ? JSON.stringify(body.variations.map((v) => sanitizeText(v, 80)).filter(Boolean))
    : existing.variations_json;

  let primaryUrl = body.imageUrl ? String(body.imageUrl).trim() : existing.image_url;
  let galleryUrlsJson = existing.gallery_urls;

  if (Array.isArray(body.images) && body.images.length > 0) {
    const cleanImgs = validateAndNormalizeImages(body.images, primaryUrl);
    primaryUrl = cleanImgs[0].url;
    galleryUrlsJson = JSON.stringify(cleanImgs.map((i) => i.url));
    db.prepare('DELETE FROM product_images WHERE product_id = ?').run(id);
    const insImg = db.prepare(
      'INSERT INTO product_images (product_id, image_url, view_label, sort_order) VALUES (?, ?, ?, ?)'
    );
    cleanImgs.forEach((img, idx) => insImg.run(id, img.url, img.viewLabel, idx));
  }

  const swatchCompositionImage =
    body.swatchCompositionImage !== undefined
      ? String(body.swatchCompositionImage || '').trim()
      : existing.swatch_composition_image || '';

  db.prepare(`
    UPDATE products
    SET sku = ?, name = ?, brand = ?, product_type = ?, category_slug = ?,
        short_description = ?, full_description = ?, ingredients = ?, how_to_use = ?,
        shade_or_size = ?, variations_json = ?, price = ?, original_price = ?,
        cost_price = ?, discount_percent = ?, low_stock_threshold = ?, status = ?,
        image_url = ?, swatch_composition_image = ?, gallery_urls = ?,
        is_featured = ?, is_bestseller = ?, is_new_arrival = ?,
        updated_at = datetime('now')
    WHERE id = ?
  `).run(
    sku,
    name,
    brand,
    productType,
    categorySlug,
    shortDescription,
    fullDescription,
    ingredients,
    howToUse,
    shadeOrSize,
    variations,
    price,
    originalPrice,
    costPrice,
    discountPercent,
    lowStockThreshold,
    status,
    primaryUrl,
    swatchCompositionImage,
    galleryUrlsJson,
    body.isFeatured !== undefined ? (body.isFeatured ? 1 : 0) : existing.is_featured,
    body.isBestseller !== undefined ? (body.isBestseller ? 1 : 0) : existing.is_bestseller,
    body.isNewArrival !== undefined ? (body.isNewArrival ? 1 : 0) : existing.is_new_arrival,
    id
  );

  if (Array.isArray(body.variants)) {
    const varSync = syncProductVariantsList(db, id, body.variants, status, primaryUrl);
    if (varSync?.error) {
      return res.status(400).json({ error: varSync.error });
    }
  }

  recordAuditLog(db, {
    admin: req.adminUser,
    action: existing.price !== price ? 'PRODUCT_PRICE_CHANGED' : 'PRODUCT_UPDATED',
    entityType: 'product',
    entityId: id,
    previousValue: { name: existing.name, price: existing.price, status: existing.status },
    newValue: { name, price, status },
    reference: sku,
    ipAddress: req.ip,
  });

  const updated = findProductBySlugOrId(db, id, { includeUnpublished: true });
  return res.json({ message: `${name} updated.`, product: updated });
}

export function createProductVariant(req, res) {
  const db = getDb();
  const productId = Number.parseInt(req.params.id, 10);
  const prod = db.prepare('SELECT id, name, image_url, status FROM products WHERE id = ?').get(productId);
  if (!prod) return res.status(404).json({ error: 'Product not found.' });

  const parsed = validateVariantPayload(
    {
      ...req.body,
      productImageUrl:
        req.body?.productImageUrl !== undefined ? req.body.productImageUrl : prod.image_url,
    },
    prod.status,
    null,
    db
  );
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  const d = parsed.data;
  const sortOrder = db
    .prepare('SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM product_variants WHERE product_id = ?')
    .get(productId).next;

  const ins = db
    .prepare(`
      INSERT INTO product_variants (
        product_id, variant_name, shade_name, shade_description, sku, swatch_color,
        finish_type, price, stock, low_stock_threshold, is_active, sort_order,
        product_image_url, swatch_image_url, texture_image_url, application_image_url,
        swatch_pos_x, swatch_pos_y, swatch_angle
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      productId,
      d.variantName,
      d.shadeName,
      d.shadeDescription,
      d.sku,
      d.swatchColor,
      d.finishType,
      d.price,
      d.stock,
      d.lowStockThreshold,
      d.isActive,
      sortOrder,
      d.productImageUrl,
      d.swatchImageUrl,
      d.textureImageUrl,
      d.applicationImageUrl,
      d.swatchPosX,
      d.swatchPosY,
      d.swatchAngle
    );
  saveVariantImages(db, ins.lastInsertRowid, d);
  syncProductAggregateStock(db, productId);

  recordAuditLog(db, {
    admin: req.adminUser,
    action: 'VARIANT_CREATED',
    entityType: 'product_variant',
    entityId: ins.lastInsertRowid,
    newValue: { productId, variantName: d.variantName, sku: d.sku, stock: d.stock },
    reference: d.sku,
    ipAddress: req.ip,
  });

  const updated = findProductBySlugOrId(db, productId, { includeUnpublished: true });
  return res.status(201).json({ message: `Variant "${d.variantName}" added.`, product: updated });
}

export function updateProductVariant(req, res) {
  const db = getDb();
  const variantId = Number.parseInt(req.params.variantId, 10);
  const existing = db.prepare('SELECT * FROM product_variants WHERE id = ?').get(variantId);
  if (!existing) return res.status(404).json({ error: 'Variant not found.' });

  const prod = db.prepare('SELECT id, status, image_url FROM products WHERE id = ?').get(existing.product_id);
  const parsed = validateVariantPayload(
    {
      variantName: req.body?.variantName ?? existing.variant_name,
      shadeName: req.body?.shadeName ?? existing.shade_name,
      shadeDescription: req.body?.shadeDescription ?? existing.shade_description,
      sku: req.body?.sku ?? existing.sku,
      swatchColor: req.body?.swatchColor ?? existing.swatch_color,
      finishType: req.body?.finishType ?? existing.finish_type,
      price: req.body?.price !== undefined ? req.body.price : existing.price,
      stock: req.body?.stock ?? existing.stock,
      lowStockThreshold: req.body?.lowStockThreshold ?? existing.low_stock_threshold,
      isActive: req.body?.isActive ?? existing.is_active === 1,
      productImageUrl: req.body?.productImageUrl ?? (existing.product_image_url || prod?.image_url || ''),
      swatchImageUrl: req.body?.swatchImageUrl ?? existing.swatch_image_url,
      textureImageUrl: req.body?.textureImageUrl ?? existing.texture_image_url,
      applicationImageUrl: req.body?.applicationImageUrl ?? existing.application_image_url,
      swatchPosX: req.body?.swatchPosX !== undefined ? req.body.swatchPosX : existing.swatch_pos_x,
      swatchPosY: req.body?.swatchPosY !== undefined ? req.body.swatchPosY : existing.swatch_pos_y,
      swatchAngle: req.body?.swatchAngle !== undefined ? req.body.swatchAngle : existing.swatch_angle,
    },
    prod?.status || 'active',
    variantId,
    db
  );
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  const d = parsed.data;

  db.prepare(`
    UPDATE product_variants
    SET variant_name = ?, shade_name = ?, shade_description = ?, sku = ?, swatch_color = ?,
        finish_type = ?, price = ?, stock = ?, low_stock_threshold = ?, is_active = ?,
        product_image_url = ?, swatch_image_url = ?, texture_image_url = ?,
        application_image_url = ?, swatch_pos_x = ?, swatch_pos_y = ?, swatch_angle = ?,
        updated_at = datetime('now')
    WHERE id = ?
  `).run(
    d.variantName,
    d.shadeName,
    d.shadeDescription,
    d.sku,
    d.swatchColor,
    d.finishType,
    d.price,
    d.stock,
    d.lowStockThreshold,
    d.isActive,
    d.productImageUrl,
    d.swatchImageUrl,
    d.textureImageUrl,
    d.applicationImageUrl,
    d.swatchPosX,
    d.swatchPosY,
    d.swatchAngle,
    variantId
  );
  saveVariantImages(db, variantId, d);
  syncProductAggregateStock(db, existing.product_id);

  recordAuditLog(db, {
    admin: req.adminUser,
    action: 'VARIANT_UPDATED',
    entityType: 'product_variant',
    entityId: variantId,
    previousValue: { variantName: existing.variant_name, stock: existing.stock },
    newValue: { variantName: d.variantName, stock: d.stock, isActive: Boolean(d.isActive) },
    reference: d.sku,
    ipAddress: req.ip,
  });

  const updated = findProductBySlugOrId(db, existing.product_id, { includeUnpublished: true });
  return res.json({ message: `Variant "${d.variantName}" updated.`, product: updated });
}

export function deleteProductVariant(req, res) {
  const db = getDb();
  const variantId = Number.parseInt(req.params.variantId, 10);
  const existing = db.prepare('SELECT * FROM product_variants WHERE id = ?').get(variantId);
  if (!existing) return res.status(404).json({ error: 'Variant not found.' });

  db.prepare('DELETE FROM product_variants WHERE id = ?').run(variantId);
  syncProductAggregateStock(db, existing.product_id);

  recordAuditLog(db, {
    admin: req.adminUser,
    action: 'VARIANT_DELETED',
    entityType: 'product_variant',
    entityId: variantId,
    previousValue: { variantName: existing.variant_name, sku: existing.sku },
    ipAddress: req.ip,
  });

  const updated = findProductBySlugOrId(db, existing.product_id, { includeUnpublished: true });
  return res.json({ message: `Variant "${existing.variant_name}" deleted.`, product: updated });
}

export function deleteAdminProduct(req, res) {
  const db = getDb();
  const id = Number.parseInt(req.params.id, 10);
  const existing = db.prepare('SELECT id, name, sku, status FROM products WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ error: 'Product not found.' });
  }

  const orderRefs = db.prepare('SELECT COUNT(*) AS count FROM order_items WHERE product_id = ?').get(id).count;

  if (orderRefs > 0) {
    // Preserve historical order references via archival soft deletion
    db.prepare("UPDATE products SET status = 'archived', updated_at = datetime('now') WHERE id = ?").run(id);
    recordAuditLog(db, {
      admin: req.adminUser,
      action: 'PRODUCT_ARCHIVED',
      entityType: 'product',
      entityId: id,
      previousValue: { status: existing.status },
      newValue: { status: 'archived' },
      reference: existing.sku,
      ipAddress: req.ip,
    });
    return res.json({
      archived: true,
      message: `${existing.name} has ${orderRefs} historical order reference(s) and has been safely archived.`,
    });
  }

  db.prepare('DELETE FROM products WHERE id = ?').run(id);
  recordAuditLog(db, {
    admin: req.adminUser,
    action: 'PRODUCT_DELETED',
    entityType: 'product',
    entityId: id,
    previousValue: existing,
    reference: existing.sku,
    ipAddress: req.ip,
  });
  return res.json({ archived: false, message: `${existing.name} removed from catalog.` });
}

/* ===========================
   INVENTORY & STOCK MOVEMENTS
   =========================== */
export function getAdminInventory(req, res) {
  const db = getDb();
  const statusFilter = req.query.stockStatus || 'all';
  const search = String(req.query.search || '').trim().toLowerCase();

  let products = db
    .prepare(
      `SELECT p.*, c.name AS category_name
       FROM products p
       JOIN categories c ON c.slug = p.category_slug
       WHERE p.status != 'archived'
       ORDER BY p.stock ASC, p.id ASC`
    )
    .all()
    .map(formatProductRow);

  products = attachImagesToProducts(db, products, { includeInactiveVariants: true });

  if (search) {
    products = products.filter(
      (p) =>
        p.name.toLowerCase().includes(search) ||
        p.sku.toLowerCase().includes(search) ||
        p.categoryName.toLowerCase().includes(search) ||
        (p.variants || []).some(
          (v) =>
            v.variantName.toLowerCase().includes(search) ||
            v.sku.toLowerCase().includes(search)
        )
    );
  }

  const enriched = products.map((p) => {
    const availableStock = Math.max(0, p.stock - p.reservedStock);
    let inventoryStatus = 'In Stock';
    if (availableStock <= 0) inventoryStatus = 'Out of Stock';
    else if (availableStock <= p.lowStockThreshold) inventoryStatus = 'Low Stock';
    return {
      ...p,
      availableStock,
      inventoryStatus,
    };
  });

  const filtered =
    statusFilter === 'low_stock'
      ? enriched.filter((p) => p.inventoryStatus === 'Low Stock')
      : statusFilter === 'out_of_stock'
      ? enriched.filter((p) => p.inventoryStatus === 'Out of Stock')
      : statusFilter === 'in_stock'
      ? enriched.filter((p) => p.inventoryStatus === 'In Stock')
      : enriched;

  return res.json({ inventory: filtered });
}

export function restockProduct(req, res) {
  const db = getDb();
  const productId = Number.parseInt(req.body?.productId, 10);
  const variantId = req.body?.variantId ? Number.parseInt(req.body.variantId, 10) : null;
  const quantityAdded = Number.parseInt(req.body?.quantity, 10);
  const supplier = sanitizeText(req.body?.supplier || '', 120);
  const referenceNumber = sanitizeText(req.body?.referenceNumber || '', 80);
  const notes = sanitizeText(req.body?.notes || '', 300);

  if (!Number.isFinite(productId) || !Number.isFinite(quantityAdded) || quantityAdded <= 0 || quantityAdded > 10000) {
    return res.status(400).json({ error: 'Valid product and positive incoming quantity are required.' });
  }

  const prod = db.prepare('SELECT id, name, sku, stock, status FROM products WHERE id = ?').get(productId);
  if (!prod) return res.status(404).json({ error: 'Product not found.' });

  const variant = variantId
    ? db.prepare('SELECT * FROM product_variants WHERE id = ? AND product_id = ?').get(variantId, prod.id)
    : null;
  if (variantId && !variant) {
    return res.status(404).json({ error: 'Selected variant not found for this product.' });
  }

  const previousStock = variant ? variant.stock : prod.stock;
  const newStock = previousStock + quantityAdded;
  const nextStatus = prod.status === 'out_of_stock' ? 'active' : prod.status;

  db.exec('BEGIN IMMEDIATE');
  try {
    if (variant) {
      db.prepare("UPDATE product_variants SET stock = ?, updated_at = datetime('now') WHERE id = ?").run(
        newStock,
        variant.id
      );
      syncProductAggregateStock(db, prod.id);
    } else {
      db.prepare(
        "UPDATE products SET stock = ?, status = ?, updated_at = datetime('now') WHERE id = ?"
      ).run(newStock, nextStatus, prod.id);
    }

    db.prepare(`
      INSERT INTO stock_movements (
        product_id, variant_id, movement_type, previous_stock, quantity_delta, new_stock,
        reason, supplier, reference_number, notes, admin_id, admin_name
      ) VALUES (?, ?, 'restock', ?, ?, ?, 'Supplier Stock Replenishment', ?, ?, ?, ?, ?)
    `).run(
      prod.id,
      variant?.id || null,
      previousStock,
      quantityAdded,
      newStock,
      supplier,
      referenceNumber,
      variant ? `${variant.variant_name}${notes ? ` — ${notes}` : ''}` : notes,
      req.adminUser.id,
      req.adminUser.fullName
    );

    recordAuditLog(db, {
      admin: req.adminUser,
      action: 'INVENTORY_REPLENISHED',
      entityType: 'inventory',
      entityId: prod.id,
      previousValue: { stock: previousStock, variantId: variant?.id || null },
      newValue: { stock: newStock, added: quantityAdded, variantId: variant?.id || null },
      reference: referenceNumber || variant?.sku || prod.sku,
      ipAddress: req.ip,
    });

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    return res.status(500).json({ error: 'Failed to update stock.' });
  }

  const targetName = variant ? `${prod.name} (${variant.variant_name})` : prod.name;
  return res.json({
    message: `Added ${quantityAdded} units to ${targetName}. Updated stock: ${newStock}.`,
    previousStock,
    newStock,
  });
}

export function adjustStock(req, res) {
  const db = getDb();
  const productId = Number.parseInt(req.body?.productId, 10);
  const variantId = req.body?.variantId ? Number.parseInt(req.body.variantId, 10) : null;
  const delta = Number.parseInt(req.body?.delta, 10);
  const reason = sanitizeText(req.body?.reason, 120);
  const notes = sanitizeText(req.body?.notes || '', 300);

  if (!Number.isFinite(productId) || !Number.isFinite(delta) || delta === 0) {
    return res.status(400).json({ error: 'Valid product ID and non-zero quantity adjustment are required.' });
  }
  if (!reason || reason.length < 3) {
    return res.status(400).json({ error: 'An adjustment reason is mandatory.' });
  }

  const prod = db
    .prepare('SELECT id, name, sku, stock, low_stock_threshold, status FROM products WHERE id = ?')
    .get(productId);
  if (!prod) return res.status(404).json({ error: 'Product not found.' });

  const variant = variantId
    ? db.prepare('SELECT * FROM product_variants WHERE id = ? AND product_id = ?').get(variantId, prod.id)
    : null;
  if (variantId && !variant) {
    return res.status(404).json({ error: 'Selected variant not found for this product.' });
  }

  const previousStock = variant ? variant.stock : prod.stock;
  const newStock = previousStock + delta;
  if (newStock < 0) {
    return res.status(400).json({ error: 'Adjustment cannot reduce stock below 0.' });
  }

  const nextStatus =
    newStock === 0
      ? 'out_of_stock'
      : prod.status === 'out_of_stock' && newStock > 0
      ? 'active'
      : prod.status;

  db.exec('BEGIN IMMEDIATE');
  try {
    if (variant) {
      db.prepare("UPDATE product_variants SET stock = ?, updated_at = datetime('now') WHERE id = ?").run(
        newStock,
        variant.id
      );
      syncProductAggregateStock(db, prod.id);
    } else {
      db.prepare(
        "UPDATE products SET stock = ?, status = ?, updated_at = datetime('now') WHERE id = ?"
      ).run(newStock, nextStatus, prod.id);
    }

    db.prepare(`
      INSERT INTO stock_movements (
        product_id, variant_id, movement_type, previous_stock, quantity_delta, new_stock,
        reason, notes, admin_id, admin_name
      ) VALUES (?, ?, 'manual_adjustment', ?, ?, ?, ?, ?, ?, ?)
    `).run(
      prod.id,
      variant?.id || null,
      previousStock,
      delta,
      newStock,
      reason,
      variant ? `${variant.variant_name}${notes ? ` — ${notes}` : ''}` : notes,
      req.adminUser.id,
      req.adminUser.fullName
    );

    const threshold = variant ? variant.low_stock_threshold : prod.low_stock_threshold;
    const label = variant ? `${prod.name} (${variant.variant_name})` : prod.name;
    if (newStock <= 0) {
      createAdminNotification(db, {
        category: 'inventory',
        severity: 'danger',
        title: `Out of Stock: ${label}`,
        message: `${label} stock adjusted to 0 (${reason}).`,
        linkUrl: '/admin/inventory',
        targetRole: 'inventory_manager',
      });
    } else if (newStock <= threshold) {
      createAdminNotification(db, {
        category: 'inventory',
        severity: 'warning',
        title: `Low Stock Alert: ${label}`,
        message: `Low Stock Alert: ${label} has only ${newStock} unit(s) remaining.`,
        linkUrl: '/admin/inventory',
        targetRole: 'inventory_manager',
      });
    }

    recordAuditLog(db, {
      admin: req.adminUser,
      action: delta > 0 ? 'INVENTORY_ADJUSTED_UP' : 'INVENTORY_REDUCED',
      entityType: 'inventory',
      entityId: prod.id,
      previousValue: { stock: previousStock, variantId: variant?.id || null },
      newValue: { stock: newStock, delta, reason, variantId: variant?.id || null },
      reference: variant?.sku || prod.sku,
      ipAddress: req.ip,
    });

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    return res.status(500).json({ error: 'Failed to record stock adjustment.' });
  }

  const label = variant ? `${prod.name} (${variant.variant_name})` : prod.name;
  return res.json({
    message: `Adjusted ${label} stock from ${previousStock} to ${newStock} (${reason}).`,
    previousStock,
    newStock,
  });
}

export function getStockMovements(req, res) {
  const db = getDb();
  const productId = req.query.productId ? Number.parseInt(req.query.productId, 10) : null;
  const type = String(req.query.type || '').trim();
  const clauses = [];
  const params = [];

  if (productId) {
    clauses.push('sm.product_id = ?');
    params.push(productId);
  }
  if (type && type !== 'all') {
    clauses.push('sm.movement_type = ?');
    params.push(type);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db
    .prepare(`
      SELECT sm.*, p.name AS product_name, p.sku AS product_sku
      FROM stock_movements sm
      JOIN products p ON p.id = sm.product_id
      ${where}
      ORDER BY sm.id DESC
      LIMIT 200
    `)
    .all(...params);

  return res.json({
    movements: rows.map((r) => ({
      id: r.id,
      productId: r.product_id,
      productName: r.product_name,
      productSku: r.product_sku,
      movementType: r.movement_type,
      previousStock: r.previous_stock,
      quantityDelta: r.quantity_delta,
      newStock: r.new_stock,
      reason: r.reason,
      supplier: r.supplier,
      referenceNumber: r.reference_number,
      notes: r.notes,
      adminName: r.admin_name,
      orderId: r.order_id,
      createdAt: r.created_at,
    })),
  });
}

/* ===========================
   CATEGORIES, COLLECTIONS & CMS
   =========================== */
export function getAdminCategories(req, res) {
  const db = getDb();
  return res.json({ categories: listCategories(db, { includeInactive: true }) });
}

export function saveAdminCategory(req, res) {
  const db = getDb();
  const id = req.params.id ? Number.parseInt(req.params.id, 10) : null;
  const name = sanitizeText(req.body?.name, 80);
  const description = sanitizeText(req.body?.description, 320);
  const imageUrl = String(req.body?.imageUrl || '/images/products/petal-veil-blush.png').trim();
  const displayOrder = Number.parseInt(req.body?.displayOrder ?? 10, 10) || 0;
  const isActive = req.body?.isActive !== undefined ? (req.body.isActive ? 1 : 0) : 1;

  if (name.length < 2) {
    return res.status(400).json({ error: 'Category name is required.' });
  }

  if (id) {
    const existing = db.prepare('SELECT * FROM categories WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Category not found.' });
    db.prepare(
      'UPDATE categories SET name = ?, description = ?, image_url = ?, display_order = ?, is_active = ? WHERE id = ?'
    ).run(name, description, imageUrl, displayOrder, isActive, id);
    recordAuditLog(db, {
      admin: req.adminUser,
      action: 'CATEGORY_UPDATED',
      entityType: 'category',
      entityId: id,
      previousValue: { name: existing.name, isActive: existing.is_active },
      newValue: { name, isActive },
      ipAddress: req.ip,
    });
  } else {
    const slug = slugify(req.body?.slug || name);
    const ins = db
      .prepare(
        'INSERT INTO categories (slug, name, description, image_url, display_order, is_active) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(slug, name, description, imageUrl, displayOrder, isActive);
    recordAuditLog(db, {
      admin: req.adminUser,
      action: 'CATEGORY_CREATED',
      entityType: 'category',
      entityId: ins.lastInsertRowid,
      newValue: { slug, name },
      ipAddress: req.ip,
    });
  }
  return res.json({ categories: listCategories(db, { includeInactive: true }) });
}

export function getAdminCollections(req, res) {
  const db = getDb();
  const cols = db.prepare('SELECT * FROM collections ORDER BY display_order ASC, id ASC').all();
  const cpRows = db.prepare('SELECT collection_id, product_id FROM collection_products ORDER BY sort_order ASC').all();
  const map = new Map();
  for (const r of cpRows) {
    if (!map.has(r.collection_id)) map.set(r.collection_id, []);
    map.get(r.collection_id).push(r.product_id);
  }
  return res.json({
    collections: cols.map((c) => ({
      id: c.id,
      slug: c.slug,
      title: c.title,
      description: c.description,
      imageUrl: c.image_url,
      displayOrder: c.display_order,
      isActive: Boolean(c.is_active),
      productIds: map.get(c.id) || [],
    })),
  });
}

export function saveAdminCollection(req, res) {
  const db = getDb();
  const id = req.params.id ? Number.parseInt(req.params.id, 10) : null;
  const title = sanitizeText(req.body?.title, 100);
  const description = sanitizeText(req.body?.description, 360);
  const imageUrl = String(req.body?.imageUrl || '/images/banners/promo-collection.png').trim();
  const displayOrder = Number.parseInt(req.body?.displayOrder ?? 1, 10) || 1;
  const isActive = req.body?.isActive !== undefined ? (req.body.isActive ? 1 : 0) : 1;
  const productIds = Array.isArray(req.body?.productIds)
    ? req.body.productIds.map((pid) => Number.parseInt(pid, 10)).filter(Boolean)
    : null;

  if (title.length < 2) {
    return res.status(400).json({ error: 'Collection title is required.' });
  }

  let colId = id;
  if (id) {
    db.prepare(
      'UPDATE collections SET title = ?, description = ?, image_url = ?, display_order = ?, is_active = ? WHERE id = ?'
    ).run(title, description, imageUrl, displayOrder, isActive, id);
  } else {
    const slug = slugify(req.body?.slug || title);
    const ins = db
      .prepare(
        'INSERT INTO collections (slug, title, description, image_url, display_order, is_active) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(slug, title, description, imageUrl, displayOrder, isActive);
    colId = ins.lastInsertRowid;
  }

  if (productIds) {
    db.prepare('DELETE FROM collection_products WHERE collection_id = ?').run(colId);
    const insCp = db.prepare(
      'INSERT OR IGNORE INTO collection_products (collection_id, product_id, sort_order) VALUES (?, ?, ?)'
    );
    productIds.forEach((pid, idx) => insCp.run(colId, pid, idx));
  }

  recordAuditLog(db, {
    admin: req.adminUser,
    action: id ? 'COLLECTION_UPDATED' : 'COLLECTION_CREATED',
    entityType: 'collection',
    entityId: colId,
    newValue: { title, isActive, productCount: productIds?.length },
    ipAddress: req.ip,
  });

  return getAdminCollections(req, res);
}

export function getAdminCms(req, res) {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM cms_content').all();
  const sections = {};
  for (const r of rows) {
    let payload = {};
    try {
      payload = JSON.parse(r.payload_json || '{}');
    } catch {
      payload = {};
    }
    sections[r.section_key] = {
      sectionKey: r.section_key,
      title: r.title,
      subtitle: r.subtitle,
      body: r.body,
      imageUrl: r.image_url,
      payload,
      isActive: Boolean(r.is_active),
      updatedAt: r.updated_at,
    };
  }
  return res.json({ sections });
}

export function updateAdminCmsSection(req, res) {
  const db = getDb();
  const sectionKey = sanitizeText(req.params.sectionKey, 60);
  const allowed = ['hero', 'signature_atelier', 'philosophy', 'contact_info'];
  if (!allowed.includes(sectionKey)) {
    return res.status(400).json({ error: 'Unknown CMS section key.' });
  }

  const title = sanitizeText(req.body?.title || '', 160);
  const subtitle = sanitizeText(req.body?.subtitle || '', 160);
  const body = sanitizeText(req.body?.body || '', 2400);
  const imageUrl = String(req.body?.imageUrl || '').trim();
  const isActive = req.body?.isActive !== undefined ? (req.body.isActive ? 1 : 0) : 1;
  const payloadJson = JSON.stringify(req.body?.payload || {});

  db.prepare(`
    INSERT INTO cms_content (section_key, title, subtitle, body, image_url, payload_json, is_active, updated_by, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(section_key) DO UPDATE SET
      title = excluded.title,
      subtitle = excluded.subtitle,
      body = excluded.body,
      image_url = excluded.image_url,
      payload_json = excluded.payload_json,
      is_active = excluded.is_active,
      updated_by = excluded.updated_by,
      updated_at = datetime('now')
  `).run(sectionKey, title, subtitle, body, imageUrl, payloadJson, isActive, req.adminUser.id);

  recordAuditLog(db, {
    admin: req.adminUser,
    action: 'CMS_CONTENT_MODIFIED',
    entityType: 'cms',
    entityId: sectionKey,
    newValue: { title, isActive },
    ipAddress: req.ip,
  });

  return getAdminCms(req, res);
}

/* ===========================
   PROMOTIONS, MEDIA & REVIEWS
   =========================== */
export function getAdminPromotions(req, res) {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM promotions ORDER BY id DESC').all();
  return res.json({
    promotions: rows.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      discountType: r.discount_type,
      discountValue: r.discount_value,
      scopeType: r.scope_type,
      productId: r.product_id,
      categorySlug: r.category_slug,
      startsAt: r.starts_at,
      endsAt: r.ends_at,
      isActive: Boolean(r.is_active),
      createdAt: r.created_at,
    })),
  });
}

export function createAdminPromotion(req, res) {
  const db = getDb();
  const body = req.body || {};
  const name = sanitizeText(body.name, 100);
  const description = sanitizeText(body.description || '', 300);
  const discountType = body.discountType === 'fixed_php' ? 'fixed_php' : 'percentage';
  const discountValue = Number(body.discountValue);
  const scopeType = ['product', 'category', 'all'].includes(body.scopeType) ? body.scopeType : 'all';
  const productId = scopeType === 'product' ? Number.parseInt(body.productId, 10) || null : null;
  const categorySlug = scopeType === 'category' ? sanitizeText(body.categorySlug, 80) : null;
  const startsAt = body.startsAt || new Date().toISOString();
  const endsAt = body.endsAt || new Date(Date.now() + 14 * 86400000).toISOString();

  if (name.length < 3 || !Number.isFinite(discountValue) || discountValue <= 0) {
    return res.status(400).json({ error: 'Promotion name and positive discount value are required.' });
  }
  if (discountType === 'percentage' && discountValue > 75) {
    return res.status(400).json({ error: 'Percentage discount cannot exceed 75%.' });
  }
  if (discountType === 'fixed_php' && discountValue > 250) {
    return res.status(400).json({ error: 'Fixed PHP discount cannot exceed ₱250.' });
  }

  const ins = db
    .prepare(`
      INSERT INTO promotions (
        name, description, discount_type, discount_value, scope_type,
        product_id, category_slug, starts_at, ends_at, is_active, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `)
    .run(name, description, discountType, discountValue, scopeType, productId, categorySlug, startsAt, endsAt, req.adminUser.id);

  recordAuditLog(db, {
    admin: req.adminUser,
    action: 'PROMOTION_CREATED',
    entityType: 'promotion',
    entityId: ins.lastInsertRowid,
    newValue: { name, discountType, discountValue, scopeType },
    ipAddress: req.ip,
  });

  return getAdminPromotions(req, res);
}

export function toggleAdminPromotion(req, res) {
  const db = getDb();
  const id = Number.parseInt(req.params.id, 10);
  const promo = db.prepare('SELECT * FROM promotions WHERE id = ?').get(id);
  if (!promo) return res.status(404).json({ error: 'Promotion not found.' });
  const nextActive = promo.is_active ? 0 : 1;
  db.prepare('UPDATE promotions SET is_active = ? WHERE id = ?').run(nextActive, id);
  recordAuditLog(db, {
    admin: req.adminUser,
    action: 'PROMOTION_TOGGLED',
    entityType: 'promotion',
    entityId: id,
    newValue: { isActive: Boolean(nextActive) },
    ipAddress: req.ip,
  });
  return getAdminPromotions(req, res);
}

export function deleteAdminPromotion(req, res) {
  const db = getDb();
  const id = Number.parseInt(req.params.id, 10);
  db.prepare('DELETE FROM promotions WHERE id = ?').run(id);
  recordAuditLog(db, {
    admin: req.adminUser,
    action: 'PROMOTION_DELETED',
    entityType: 'promotion',
    entityId: id,
    ipAddress: req.ip,
  });
  return getAdminPromotions(req, res);
}

export function getAdminMedia(req, res) {
  const db = getDb();
  const folder = req.query.folder || 'all';
  const where = folder !== 'all' ? 'WHERE folder = ?' : '';
  const params = folder !== 'all' ? [folder] : [];
  const rows = db.prepare(`SELECT * FROM media_library ${where} ORDER BY id DESC`).all(...params);
  return res.json({
    media: rows.map((m) => ({
      id: m.id,
      filename: m.filename,
      originalName: m.original_name,
      url: m.url,
      mimeType: m.mime_type,
      sizeBytes: m.size_bytes,
      folder: m.folder,
      altText: m.alt_text,
      createdAt: m.created_at,
    })),
  });
}

export function uploadAdminMedia(req, res) {
  const db = getDb();
  const dataUrl = String(req.body?.dataUrl || '');
  const originalName = sanitizeText(req.body?.filename || 'upload.png', 120);
  const folder = ['products', 'banners', 'brand', 'textures', 'swatches', 'uploads'].includes(req.body?.folder)
    ? req.body.folder
    : 'uploads';
  const altText = sanitizeText(req.body?.altText || originalName, 140);

  const match = /^data:(image\/(png|jpeg|jpg|webp|svg\+xml));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) {
    return res.status(400).json({ error: 'Invalid image format. Allowed: PNG, JPEG, WebP, SVG.' });
  }

  const mimeType = match[1];
  const ext = match[2] === 'jpeg' ? 'jpg' : match[2] === 'svg+xml' ? 'svg' : match[2];
  const buf = Buffer.from(match[3], 'base64');
  if (buf.length === 0 || buf.length > 3 * 1024 * 1024) {
    return res.status(400).json({ error: 'Uploaded image must be under 3 MB.' });
  }

  const safeStem = slugify(originalName.replace(/\.[^.]+$/, '')) || 'asset';
  const filename = `${safeStem}-${Date.now().toString(36)}.${ext}`;
  const uploadDir = path.join(env.rootDir, 'public', 'images', 'uploads');
  if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
  }
  fs.writeFileSync(path.join(uploadDir, filename), buf);

  const url = `/images/uploads/${filename}`;
  const ins = db
    .prepare(
      'INSERT INTO media_library (filename, original_name, url, mime_type, size_bytes, folder, alt_text, uploaded_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .run(filename, originalName, url, mimeType, buf.length, folder, altText, req.adminUser.id);

  recordAuditLog(db, {
    admin: req.adminUser,
    action: 'MEDIA_UPLOADED',
    entityType: 'media',
    entityId: ins.lastInsertRowid,
    newValue: { url, mimeType, sizeBytes: buf.length },
    ipAddress: req.ip,
  });

  const rows = db.prepare('SELECT * FROM media_library ORDER BY id DESC').all();
  return res.json({
    uploadedUrl: url,
    media: rows.map((m) => ({
      id: m.id,
      filename: m.filename,
      originalName: m.original_name,
      url: m.url,
      mimeType: m.mime_type,
      sizeBytes: m.size_bytes,
      folder: m.folder,
      altText: m.alt_text,
      createdAt: m.created_at,
    })),
  });
}

export function deleteAdminMedia(req, res) {
  const db = getDb();
  const id = Number.parseInt(req.params.id, 10);
  const item = db.prepare('SELECT * FROM media_library WHERE id = ?').get(id);
  if (!item) return res.status(404).json({ error: 'Media item not found.' });

  if (item.url.startsWith('/images/uploads/')) {
    const filePath = path.join(env.rootDir, 'public', item.url.replace(/^\//, ''));
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  }
  db.prepare('DELETE FROM media_library WHERE id = ?').run(id);
  recordAuditLog(db, {
    admin: req.adminUser,
    action: 'MEDIA_DELETED',
    entityType: 'media',
    entityId: id,
    previousValue: { url: item.url },
    ipAddress: req.ip,
  });
  const rows = db.prepare('SELECT * FROM media_library ORDER BY id DESC').all();
  return res.json({
    uploadedUrl: url,
    media: rows.map((m) => ({
      id: m.id,
      filename: m.filename,
      originalName: m.original_name,
      url: m.url,
      mimeType: m.mime_type,
      sizeBytes: m.size_bytes,
      folder: m.folder,
      altText: m.alt_text,
      createdAt: m.created_at,
    })),
  });
}

export function getAdminReviews(req, res) {
  const db = getDb();
  const statusFilter = req.query.status || 'all';
  const where = statusFilter !== 'all' ? 'WHERE r.moderation_status = ?' : '';
  const params = statusFilter !== 'all' ? [statusFilter] : [];

  const rows = db
    .prepare(`
      SELECT r.*, p.name AS product_name, p.slug AS product_slug, p.image_url AS product_image
      FROM reviews r
      JOIN products p ON p.id = r.product_id
      ${where}
      ORDER BY r.id DESC
    `)
    .all(...params);

  return res.json({
    reviews: rows.map((r) => ({
      id: r.id,
      productId: r.product_id,
      productName: r.product_name,
      productSlug: r.product_slug,
      productImage: r.product_image,
      authorName: r.author_name,
      rating: r.rating,
      title: r.title,
      comment: r.comment,
      verifiedPurchase: Boolean(r.verified_purchase),
      moderationStatus: r.moderation_status || 'approved',
      createdAt: r.created_at,
    })),
  });
}

export function moderateAdminReview(req, res) {
  const db = getDb();
  const id = Number.parseInt(req.params.id, 10);
  const status = ['approved', 'hidden', 'flagged'].includes(req.body?.moderationStatus)
    ? req.body.moderationStatus
    : null;
  if (!status) {
    return res.status(400).json({ error: 'Invalid moderation status.' });
  }
  const existing = db.prepare('SELECT * FROM reviews WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Review not found.' });

  db.prepare('UPDATE reviews SET moderation_status = ? WHERE id = ?').run(status, id);
  recalculateProductRating(db, existing.product_id);

  recordAuditLog(db, {
    admin: req.adminUser,
    action: 'REVIEW_MODERATED',
    entityType: 'review',
    entityId: id,
    previousValue: { moderationStatus: existing.moderation_status },
    newValue: { moderationStatus: status },
    ipAddress: req.ip,
  });

  return getAdminReviews(req, res);
}
