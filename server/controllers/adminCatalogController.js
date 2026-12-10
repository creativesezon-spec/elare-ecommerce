import fs from 'node:fs';
import path from 'node:path';
import { getPool, query, queryAll, queryOne, withTransaction } from '../config/db.js';
import { env } from '../config/env.js';
import { hasPermission } from '../config/roles.js';
import { createAdminNotification, recordAuditLog } from '../models/auditModel.js';
import {
  findProductBySlugOrId,
  listCategories,
  listProducts,
  recalculateProductRating,
  syncProductAggregateStock,
} from '../models/productModel.js';
import { sanitizeText } from '../middleware/validation.js';
import {
  deleteImageFromCloudinary,
  extractCloudinaryPublicId,
  isCloudinaryConfigured,
  uploadImageToCloudinary,
} from '../services/cloudinaryService.js';
import { toIsoStringOrNull } from '../services/securityService.js';
import {
  centsToFixed,
  computeDiscountPercent,
  parseMoneyNumber,
  parseRatingNumber,
  toCents,
} from '../utils/money.js';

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
export async function getAdminProducts(req, res) {
  const pool = getPool();
  const { category, search, status, stockStatus, sort } = req.query;
  let products = await listProducts(pool, {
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

  const canSeeCost = hasPermission(req.adminUser.role, 'inventory.read');
  if (!canSeeCost) {
    products = products.map(({ costPrice, ...rest }) => rest);
  }

  return res.json({ products });
}

export async function getAdminProductDetail(req, res) {
  const pool = getPool();
  const product = await findProductBySlugOrId(pool, req.params.id, {
    includeUnpublished: true,
  });
  if (!product) {
    return res.status(404).json({ error: 'Product not found.' });
  }
  return res.json({ product });
}

async function validateVariantPayload(
  v,
  productStatus = 'active',
  existingVariantId = null,
  db = null,
  productId = null
) {
  const variantName = sanitizeText(v?.variantName || v?.shadeName || '', 100);
  const shadeName = sanitizeText(v?.shadeName || variantName, 80);
  const shadeDescription = sanitizeText(v?.shadeDescription || '', 300);
  const sku = sanitizeText(v?.sku || '', 50);
  const swatchColor = /^#[0-9a-fA-F]{3,8}$/.test(String(v?.swatchColor || '').trim())
    ? String(v.swatchColor).trim()
    : '#B65D78';
  const finishType = sanitizeText(v?.finishType || '', 40);
  const hasCustomPrice = v?.price !== null && v?.price !== undefined && v?.price !== '';
  const priceCents = hasCustomPrice ? toCents(v.price) : null;
  const priceNum = hasCustomPrice ? Number(v.price) : null;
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
  if (hasCustomPrice && (!Number.isFinite(priceNum) || priceCents < 14900 || priceCents > 49900)) {
    return { error: `Variant "${variantName}" price must be between ₱149 and ₱499.` };
  }
  if (isActive && productStatus === 'active' && !productImageUrl && !textureImageUrl) {
    return {
      error: `Active variant "${variantName}" requires at least a variant image or texture preview before publishing.`,
    };
  }
  if (db && sku) {
    const dup = existingVariantId
      ? await queryOne(
          'SELECT id FROM product_variants WHERE LOWER(sku) = LOWER($1) AND id != $2',
          [sku, existingVariantId],
          db
        )
      : productId
      ? await queryOne(
          'SELECT id FROM product_variants WHERE LOWER(sku) = LOWER($1) AND product_id != $2',
          [sku, productId],
          db
        )
      : await queryOne(
          'SELECT id FROM product_variants WHERE LOWER(sku) = LOWER($1)',
          [sku],
          db
        );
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
      price: priceCents !== null ? centsToFixed(priceCents) : null,
      stock,
      lowStockThreshold,
      isActive,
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

async function saveVariantImages(client, variantId, v) {
  await query('DELETE FROM product_variant_images WHERE variant_id = $1', [variantId], client);
  const insSql = `
    INSERT INTO product_variant_images (variant_id, image_url, image_type, alt_text, is_primary, sort_order)
    VALUES ($1, $2, $3, $4, $5, $6)
  `;
  let order = 0;
  if (v.productImageUrl) {
    await query(
      insSql,
      [variantId, v.productImageUrl, 'product_angle', `${v.shadeName} product angle`, true, order++],
      client
    );
  }
  if (v.swatchImageUrl) {
    await query(
      insSql,
      [variantId, v.swatchImageUrl, 'swatch', `${v.shadeName} swatch`, !v.productImageUrl, order++],
      client
    );
  }
  if (v.textureImageUrl && v.textureImageUrl !== v.swatchImageUrl) {
    await query(
      insSql,
      [variantId, v.textureImageUrl, 'texture', `${v.shadeName} texture close-up`, false, order++],
      client
    );
  }
  if (v.applicationImageUrl) {
    await query(
      insSql,
      [variantId, v.applicationImageUrl, 'application', `${v.shadeName} application view`, false, order++],
      client
    );
  }
}

async function syncProductVariantsList(client, productId, rawVariants, productStatus, defaultImgUrl) {
  if (!Array.isArray(rawVariants)) return null;

  const validated = [];
  const seenSkus = new Set();
  for (const item of rawVariants) {
    const candidate = {
      ...item,
      productImageUrl:
        item?.productImageUrl !== undefined ? item.productImageUrl : defaultImgUrl,
    };
    const res = await validateVariantPayload(
      candidate,
      productStatus,
      item?.id || null,
      client,
      productId
    );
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

  const existingIds = (
    await queryAll(
      'SELECT id FROM product_variants WHERE product_id = $1',
      [productId],
      client
    )
  ).map((r) => r.id);
  const keepIds = new Set(validated.filter((v) => v.id).map((v) => v.id));

  for (const eid of existingIds) {
    if (!keepIds.has(eid)) {
      await query(
        'DELETE FROM product_variants WHERE id = $1 AND product_id = $2',
        [eid, productId],
        client
      );
    }
  }

  for (let idx = 0; idx < validated.length; idx += 1) {
    const entry = validated[idx];
    const d = entry.data;
    let vid = entry.id;
    if (vid && existingIds.includes(vid)) {
      await query(
        `UPDATE product_variants
         SET variant_name = $1, shade_name = $2, shade_description = $3, sku = $4, swatch_color = $5,
             finish_type = $6, price = $7, stock = $8, low_stock_threshold = $9, is_active = $10,
             sort_order = $11, product_image_url = $12, swatch_image_url = $13, texture_image_url = $14,
             application_image_url = $15, swatch_pos_x = $16, swatch_pos_y = $17, swatch_angle = $18,
             updated_at = NOW()
         WHERE id = $19 AND product_id = $20`,
        [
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
          productId,
        ],
        client
      );
    } else {
      const ins = await queryOne(
        `INSERT INTO product_variants (
          product_id, variant_name, shade_name, shade_description, sku, swatch_color,
          finish_type, price, stock, low_stock_threshold, is_active, sort_order,
          product_image_url, swatch_image_url, texture_image_url, application_image_url,
          swatch_pos_x, swatch_pos_y, swatch_angle
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
        RETURNING id`,
        [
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
          d.swatchAngle,
        ],
        client
      );
      vid = ins.id;
    }
    await saveVariantImages(client, vid, d);
  }

  await syncProductAggregateStock(client, productId);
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

export async function createAdminProduct(req, res) {
  const pool = getPool();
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

  const priceNum = Number(body.price);
  const priceCents = toCents(body.price);
  const hasOriginalPrice = Boolean(body.originalPrice);
  const originalNum = hasOriginalPrice ? Number(body.originalPrice) : null;
  const originalCents = hasOriginalPrice ? toCents(body.originalPrice) : null;
  const costCents =
    body.costPrice !== undefined ? toCents(body.costPrice) : Math.round(priceCents * 0.52);
  const stock = Math.max(0, Number.parseInt(body.stock ?? 20, 10) || 0);
  const lowStockThreshold = Math.max(1, Number.parseInt(body.lowStockThreshold ?? 10, 10) || 10);

  if (name.length < 3 || shortDescription.length < 5) {
    return res.status(400).json({ error: 'Product name and short description are required.' });
  }
  if (!Number.isFinite(priceNum) || priceCents < 14900 || priceCents > 49900) {
    return res.status(400).json({
      error: 'Product selling price must be between ₱149 and ₱499.',
    });
  }
  if (hasOriginalPrice && (!Number.isFinite(originalNum) || originalCents <= priceCents)) {
    return res.status(400).json({
      error: 'Original/compare-at price must be greater than the selling price.',
    });
  }

  const imageUrl = String(body.imageUrl || '/images/products/velvet-silk-foundation.png').trim();
  const images = validateAndNormalizeImages(body.images, imageUrl);
  const primaryUrl = images[0].url;
  const discountPercent =
    originalCents && originalCents > priceCents
      ? computeDiscountPercent(originalCents, priceCents)
      : Number.parseInt(body.discountPercent || 0, 10) || 0;
  const variations =
    Array.isArray(body.variations) && body.variations.length > 0
      ? body.variations.map((v) => sanitizeText(v, 80)).filter(Boolean)
      : [shadeOrSize];

  const swatchCompositionImage = String(body.swatchCompositionImage || '').trim();
  const effectiveStatus = stock <= 0 && status === 'active' ? 'out_of_stock' : status;

  const outcome = await withTransaction(
    async (client) => {
      const catExists = await queryOne(
        'SELECT slug FROM categories WHERE slug = $1',
        [categorySlug],
        client
      );
      if (!catExists) {
        return { error: 'Please choose a valid category.', status: 400 };
      }

      let slug = slugify(body.slug || name);
      const dupSlug = await queryOne(
        'SELECT id FROM products WHERE slug = $1',
        [slug],
        client
      );
      if (dupSlug) slug = `${slug}-${Date.now().toString(36)}`;

      const ins = await queryOne(
        `INSERT INTO products (
          slug, sku, name, brand, product_type, category_slug, short_description,
          full_description, ingredients, how_to_use, shade_or_size, variations_json,
          price, original_price, cost_price, discount_percent, rating, review_count, stock,
          low_stock_threshold, status, image_url, swatch_composition_image, gallery_urls,
          is_featured, is_bestseller, is_new_arrival
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, 0, 0, $17, $18, $19, $20, $21, $22, $23, $24, $25)
        RETURNING id`,
        [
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
          centsToFixed(priceCents),
          originalCents !== null ? centsToFixed(originalCents) : null,
          centsToFixed(costCents),
          discountPercent,
          stock,
          lowStockThreshold,
          effectiveStatus,
          primaryUrl,
          swatchCompositionImage,
          JSON.stringify(images.map((i) => i.url)),
          Boolean(body.isFeatured),
          Boolean(body.isBestseller),
          Boolean(body.isNewArrival),
        ],
        client
      );

      const productId = ins.id;
      for (let idx = 0; idx < images.length; idx += 1) {
        await query(
          'INSERT INTO product_images (product_id, image_url, view_label, sort_order) VALUES ($1, $2, $3, $4)',
          [productId, images[idx].url, images[idx].viewLabel, idx],
          client
        );
      }

      if (Array.isArray(body.variants) && body.variants.length > 0) {
        const varSync = await syncProductVariantsList(
          client,
          productId,
          body.variants,
          effectiveStatus,
          primaryUrl
        );
        if (varSync?.error) {
          const err = new Error(varSync.error);
          err.statusCode = 400;
          throw err;
        }
      }

      const finalProdRow = await queryOne(
        'SELECT stock, status FROM products WHERE id = $1',
        [productId],
        client
      );
      const finalStock = finalProdRow ? Number(finalProdRow.stock) : stock;

      if (finalStock > 0) {
        await query(
          `INSERT INTO stock_movements (
            product_id, movement_type, previous_stock, quantity_delta, new_stock,
            reason, admin_id, admin_name
          ) VALUES ($1, 'initial_intake', 0, $2, $3, 'New Product Initial Stock', $4, $5)`,
          [productId, finalStock, finalStock, req.adminUser.id, req.adminUser.fullName],
          client
        );
      }

      await recordAuditLog(client, {
        admin: req.adminUser,
        action: 'PRODUCT_CREATED',
        entityType: 'product',
        entityId: productId,
        newValue: {
          name,
          sku,
          price: centsToFixed(priceCents),
          stock: finalStock,
          status: finalProdRow?.status || effectiveStatus,
        },
        reference: sku,
        ipAddress: req.ip,
      });

      return { productId };
    },
    { executor: pool }
  ).catch((err) => {
    if (err.statusCode === 400) {
      return { error: err.message, status: 400 };
    }
    throw err;
  });

  if (outcome.error) {
    return res.status(outcome.status).json({ error: outcome.error });
  }

  const created = await findProductBySlugOrId(pool, outcome.productId, {
    includeUnpublished: true,
  });
  return res.status(201).json({ message: `${name} created successfully.`, product: created });
}

export async function updateAdminProduct(req, res) {
  const pool = getPool();
  const id = Number.parseInt(req.params.id, 10);
  const body = req.body || {};

  const outcome = await withTransaction(
    async (client) => {
      const existing = await queryOne(
        'SELECT * FROM products WHERE id = $1 FOR UPDATE',
        [id],
        client
      );
      if (!existing) {
        return { error: 'Product not found.', status: 404 };
      }

      const name = body.name !== undefined ? sanitizeText(body.name, 140) : existing.name;
      const sku = body.sku !== undefined ? sanitizeText(body.sku, 40) : existing.sku;
      const brand = body.brand !== undefined ? sanitizeText(body.brand, 60) : existing.brand;
      const productType =
        body.productType !== undefined ? sanitizeText(body.productType, 60) : existing.product_type;
      const categorySlug =
        body.categorySlug !== undefined ? sanitizeText(body.categorySlug, 80) : existing.category_slug;
      const shortDescription =
        body.shortDescription !== undefined
          ? sanitizeText(body.shortDescription, 280)
          : existing.short_description;
      const fullDescription =
        body.fullDescription !== undefined
          ? sanitizeText(body.fullDescription, 2000)
          : existing.full_description;
      const ingredients =
        body.ingredients !== undefined ? sanitizeText(body.ingredients, 1000) : existing.ingredients;
      const howToUse =
        body.howToUse !== undefined ? sanitizeText(body.howToUse, 1000) : existing.how_to_use;
      const shadeOrSize =
        body.shadeOrSize !== undefined ? sanitizeText(body.shadeOrSize, 100) : existing.shade_or_size;

      const priceInput = body.price !== undefined ? body.price : existing.price;
      const priceNum = Number(priceInput);
      const priceCents = toCents(priceInput);
      if (!Number.isFinite(priceNum) || priceCents < 14900 || priceCents > 49900) {
        return { error: 'Product price must be between ₱149 and ₱499.', status: 400 };
      }

      const clearingOriginal = body.originalPrice === null || body.originalPrice === '';
      const originalSource = clearingOriginal
        ? null
        : body.originalPrice !== undefined
        ? body.originalPrice
        : existing.original_price;
      const originalNum = originalSource !== null ? Number(originalSource) : null;
      const originalCents = originalSource !== null ? toCents(originalSource) : null;
      if (originalSource !== null && (!Number.isFinite(originalNum) || originalCents <= priceCents)) {
        return { error: 'Original price must exceed the selling price.', status: 400 };
      }

      const costCents =
        body.costPrice !== undefined ? toCents(body.costPrice) : toCents(existing.cost_price);
      const lowStockThreshold =
        body.lowStockThreshold !== undefined
          ? Math.max(1, Number.parseInt(body.lowStockThreshold, 10) || 10)
          : existing.low_stock_threshold;
      const status = ['active', 'draft', 'inactive', 'out_of_stock', 'archived'].includes(
        body.status
      )
        ? body.status
        : existing.status;

      const discountPercent =
        originalCents && originalCents > priceCents
          ? computeDiscountPercent(originalCents, priceCents)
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
        await query('DELETE FROM product_images WHERE product_id = $1', [id], client);
        for (let idx = 0; idx < cleanImgs.length; idx += 1) {
          await query(
            'INSERT INTO product_images (product_id, image_url, view_label, sort_order) VALUES ($1, $2, $3, $4)',
            [id, cleanImgs[idx].url, cleanImgs[idx].viewLabel, idx],
            client
          );
        }
      }

      const swatchCompositionImage =
        body.swatchCompositionImage !== undefined
          ? String(body.swatchCompositionImage || '').trim()
          : existing.swatch_composition_image || '';

      await query(
        `UPDATE products
         SET sku = $1, name = $2, brand = $3, product_type = $4, category_slug = $5,
             short_description = $6, full_description = $7, ingredients = $8, how_to_use = $9,
             shade_or_size = $10, variations_json = $11, price = $12, original_price = $13,
             cost_price = $14, discount_percent = $15, low_stock_threshold = $16, status = $17,
             image_url = $18, swatch_composition_image = $19, gallery_urls = $20,
             is_featured = $21, is_bestseller = $22, is_new_arrival = $23,
             updated_at = NOW()
         WHERE id = $24`,
        [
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
          centsToFixed(priceCents),
          originalCents !== null ? centsToFixed(originalCents) : null,
          centsToFixed(costCents),
          discountPercent,
          lowStockThreshold,
          status,
          primaryUrl,
          swatchCompositionImage,
          galleryUrlsJson,
          body.isFeatured !== undefined ? Boolean(body.isFeatured) : Boolean(existing.is_featured),
          body.isBestseller !== undefined ? Boolean(body.isBestseller) : Boolean(existing.is_bestseller),
          body.isNewArrival !== undefined ? Boolean(body.isNewArrival) : Boolean(existing.is_new_arrival),
          id,
        ],
        client
      );

      if (Array.isArray(body.variants)) {
        const varSync = await syncProductVariantsList(
          client,
          id,
          body.variants,
          status,
          primaryUrl
        );
        if (varSync?.error) {
          const err = new Error(varSync.error);
          err.statusCode = 400;
          throw err;
        }
      }

      const prevPriceCents = toCents(existing.price);
      await recordAuditLog(client, {
        admin: req.adminUser,
        action: prevPriceCents !== priceCents ? 'PRODUCT_PRICE_CHANGED' : 'PRODUCT_UPDATED',
        entityType: 'product',
        entityId: id,
        previousValue: {
          name: existing.name,
          price: parseMoneyNumber(existing.price),
          status: existing.status,
        },
        newValue: {
          name,
          price: parseMoneyNumber(centsToFixed(priceCents)),
          status,
        },
        reference: sku,
        ipAddress: req.ip,
      });

      return { name };
    },
    { executor: pool }
  ).catch((err) => {
    if (err.statusCode === 400) {
      return { error: err.message, status: 400 };
    }
    throw err;
  });

  if (outcome.error) {
    return res.status(outcome.status).json({ error: outcome.error });
  }

  const updated = await findProductBySlugOrId(pool, id, { includeUnpublished: true });
  return res.json({ message: `${outcome.name} updated.`, product: updated });
}

export async function createProductVariant(req, res) {
  const pool = getPool();
  const productId = Number.parseInt(req.params.id, 10);

  const outcome = await withTransaction(
    async (client) => {
      const prod = await queryOne(
        'SELECT id, name, image_url, status FROM products WHERE id = $1 FOR UPDATE',
        [productId],
        client
      );
      if (!prod) return { error: 'Product not found.', status: 404 };

      const parsed = await validateVariantPayload(
        {
          ...req.body,
          productImageUrl:
            req.body?.productImageUrl !== undefined
              ? req.body.productImageUrl
              : prod.image_url,
        },
        prod.status,
        null,
        client,
        productId
      );
      if (parsed.error) return { error: parsed.error, status: 400 };
      const d = parsed.data;

      const sortRow = await queryOne(
        'SELECT COALESCE(MAX(sort_order), -1) + 1 AS next_order FROM product_variants WHERE product_id = $1',
        [productId],
        client
      );

      const ins = await queryOne(
        `INSERT INTO product_variants (
          product_id, variant_name, shade_name, shade_description, sku, swatch_color,
          finish_type, price, stock, low_stock_threshold, is_active, sort_order,
          product_image_url, swatch_image_url, texture_image_url, application_image_url,
          swatch_pos_x, swatch_pos_y, swatch_angle
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
        RETURNING id`,
        [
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
          sortRow?.next_order || 0,
          d.productImageUrl,
          d.swatchImageUrl,
          d.textureImageUrl,
          d.applicationImageUrl,
          d.swatchPosX,
          d.swatchPosY,
          d.swatchAngle,
        ],
        client
      );

      await saveVariantImages(client, ins.id, d);
      await syncProductAggregateStock(client, productId);

      await recordAuditLog(client, {
        admin: req.adminUser,
        action: 'VARIANT_CREATED',
        entityType: 'product_variant',
        entityId: ins.id,
        newValue: { productId, variantName: d.variantName, sku: d.sku, stock: d.stock },
        reference: d.sku,
        ipAddress: req.ip,
      });

      return { variantName: d.variantName };
    },
    { executor: pool }
  );

  if (outcome.error) {
    return res.status(outcome.status).json({ error: outcome.error });
  }

  const updated = await findProductBySlugOrId(pool, productId, {
    includeUnpublished: true,
  });
  return res.status(201).json({
    message: `Variant "${outcome.variantName}" added.`,
    product: updated,
  });
}

export async function updateProductVariant(req, res) {
  const pool = getPool();
  const variantId = Number.parseInt(req.params.variantId, 10);

  const outcome = await withTransaction(
    async (client) => {
      const existing = await queryOne(
        'SELECT * FROM product_variants WHERE id = $1 FOR UPDATE',
        [variantId],
        client
      );
      if (!existing) return { error: 'Variant not found.', status: 404 };

      const prod = await queryOne(
        'SELECT id, status, image_url FROM products WHERE id = $1',
        [existing.product_id],
        client
      );
      const parsed = await validateVariantPayload(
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
          isActive: req.body?.isActive ?? Boolean(existing.is_active),
          productImageUrl:
            req.body?.productImageUrl ?? (existing.product_image_url || prod?.image_url || ''),
          swatchImageUrl: req.body?.swatchImageUrl ?? existing.swatch_image_url,
          textureImageUrl: req.body?.textureImageUrl ?? existing.texture_image_url,
          applicationImageUrl: req.body?.applicationImageUrl ?? existing.application_image_url,
          swatchPosX:
            req.body?.swatchPosX !== undefined ? req.body.swatchPosX : existing.swatch_pos_x,
          swatchPosY:
            req.body?.swatchPosY !== undefined ? req.body.swatchPosY : existing.swatch_pos_y,
          swatchAngle:
            req.body?.swatchAngle !== undefined ? req.body.swatchAngle : existing.swatch_angle,
        },
        prod?.status || 'active',
        variantId,
        client
      );
      if (parsed.error) return { error: parsed.error, status: 400 };
      const d = parsed.data;

      await query(
        `UPDATE product_variants
         SET variant_name = $1, shade_name = $2, shade_description = $3, sku = $4, swatch_color = $5,
             finish_type = $6, price = $7, stock = $8, low_stock_threshold = $9, is_active = $10,
             product_image_url = $11, swatch_image_url = $12, texture_image_url = $13,
             application_image_url = $14, swatch_pos_x = $15, swatch_pos_y = $16, swatch_angle = $17,
             updated_at = NOW()
         WHERE id = $18`,
        [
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
          variantId,
        ],
        client
      );

      await saveVariantImages(client, variantId, d);
      await syncProductAggregateStock(client, existing.product_id);

      await recordAuditLog(client, {
        admin: req.adminUser,
        action: 'VARIANT_UPDATED',
        entityType: 'product_variant',
        entityId: variantId,
        previousValue: {
          variantName: existing.variant_name,
          stock: existing.stock,
          isActive: Boolean(existing.is_active),
        },
        newValue: {
          variantName: d.variantName,
          stock: d.stock,
          isActive: d.isActive,
        },
        reference: d.sku,
        ipAddress: req.ip,
      });

      return { productId: existing.product_id, variantName: d.variantName };
    },
    { executor: pool }
  );

  if (outcome.error) {
    return res.status(outcome.status).json({ error: outcome.error });
  }

  const updated = await findProductBySlugOrId(pool, outcome.productId, {
    includeUnpublished: true,
  });
  return res.json({
    message: `Variant "${outcome.variantName}" updated.`,
    product: updated,
  });
}

export async function deleteProductVariant(req, res) {
  const pool = getPool();
  const variantId = Number.parseInt(req.params.variantId, 10);

  const outcome = await withTransaction(
    async (client) => {
      const existing = await queryOne(
        'SELECT * FROM product_variants WHERE id = $1 FOR UPDATE',
        [variantId],
        client
      );
      if (!existing) return { error: 'Variant not found.', status: 404 };

      const refRow = await queryOne(
        'SELECT COUNT(*)::int AS count FROM order_items WHERE variant_id = $1',
        [variantId],
        client
      );
      const orderRefs = refRow?.count || 0;

      if (orderRefs > 0) {
        await query(
          'UPDATE product_variants SET is_active = FALSE, updated_at = NOW() WHERE id = $1',
          [variantId],
          client
        );
      } else {
        await query('DELETE FROM product_variants WHERE id = $1', [variantId], client);
      }
      await syncProductAggregateStock(client, existing.product_id);

      await recordAuditLog(client, {
        admin: req.adminUser,
        action: orderRefs > 0 ? 'VARIANT_DEACTIVATED' : 'VARIANT_DELETED',
        entityType: 'product_variant',
        entityId: variantId,
        reference: existing.sku || existing.variant_name,
        ipAddress: req.ip,
      });

      return { productId: existing.product_id, orderRefs, variantName: existing.variant_name };
    },
    { executor: pool }
  );

  if (outcome.error) {
    return res.status(outcome.status).json({ error: outcome.error });
  }

  const updated = await findProductBySlugOrId(pool, outcome.productId, {
    includeUnpublished: true,
  });
  return res.json({
    message:
      outcome.orderRefs > 0
        ? `Variant "${outcome.variantName}" archived to preserve historical orders.`
        : `Variant "${outcome.variantName}" deleted.`,
    product: updated,
  });
}

export async function deleteAdminProduct(req, res) {
  const pool = getPool();
  const id = Number.parseInt(req.params.id, 10);

  const outcome = await withTransaction(
    async (client) => {
      const existing = await queryOne(
        'SELECT id, name, sku, status FROM products WHERE id = $1 FOR UPDATE',
        [id],
        client
      );
      if (!existing) {
        return { error: 'Product not found.', status: 404 };
      }

      const refRow = await queryOne(
        'SELECT COUNT(*)::int AS count FROM order_items WHERE product_id = $1',
        [id],
        client
      );
      const orderRefs = refRow?.count || 0;

      if (orderRefs > 0) {
        await query(
          "UPDATE products SET status = 'archived', updated_at = NOW() WHERE id = $1",
          [id],
          client
        );
        await recordAuditLog(client, {
          admin: req.adminUser,
          action: 'PRODUCT_ARCHIVED',
          entityType: 'product',
          entityId: id,
          previousValue: { status: existing.status },
          newValue: { status: 'archived' },
          reference: existing.sku,
          ipAddress: req.ip,
        });
        return {
          archived: true,
          message: `${existing.name} has ${orderRefs} historical order reference(s) and has been safely archived.`,
        };
      }

      await query('DELETE FROM products WHERE id = $1', [id], client);
      await recordAuditLog(client, {
        admin: req.adminUser,
        action: 'PRODUCT_DELETED',
        entityType: 'product',
        entityId: id,
        previousValue: existing,
        reference: existing.sku,
        ipAddress: req.ip,
      });
      return { archived: false, message: `${existing.name} removed from catalog.` };
    },
    { executor: pool }
  );

  if (outcome.error) {
    return res.status(outcome.status).json({ error: outcome.error });
  }
  return res.json({ archived: outcome.archived, message: outcome.message });
}

/* ===========================
   INVENTORY & STOCK MOVEMENTS
   =========================== */
export async function getAdminInventory(req, res) {
  const pool = getPool();
  const statusFilter = req.query.stockStatus || 'all';
  const search = String(req.query.search || '').trim().toLowerCase();

  let products = await listProducts(pool, { includeUnpublished: true });
  products = products
    .filter((p) => p.status !== 'archived')
    .sort((a, b) => a.stock - b.stock || a.id - b.id);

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

export async function restockProduct(req, res) {
  const pool = getPool();
  const productId = Number.parseInt(req.body?.productId, 10);
  const variantId = req.body?.variantId ? Number.parseInt(req.body.variantId, 10) : null;
  const quantityAdded = Number.parseInt(req.body?.quantity, 10);
  const supplier = sanitizeText(req.body?.supplier || '', 120);
  const referenceNumber = sanitizeText(req.body?.referenceNumber || '', 80);
  const notes = sanitizeText(req.body?.notes || '', 300);

  if (
    !Number.isFinite(productId) ||
    !Number.isFinite(quantityAdded) ||
    quantityAdded <= 0 ||
    quantityAdded > 10000
  ) {
    return res
      .status(400)
      .json({ error: 'Valid product and positive incoming quantity are required.' });
  }

  const outcome = await withTransaction(
    async (client) => {
      const prod = await queryOne(
        'SELECT id, name, sku, stock, status FROM products WHERE id = $1 FOR UPDATE',
        [productId],
        client
      );
      if (!prod) return { error: 'Product not found.', status: 404 };

      const variant = variantId
        ? await queryOne(
            'SELECT * FROM product_variants WHERE id = $1 AND product_id = $2 FOR UPDATE',
            [variantId, prod.id],
            client
          )
        : null;
      if (variantId && !variant) {
        return { error: 'Selected variant not found for this product.', status: 404 };
      }

      const previousStock = variant ? Number(variant.stock) : Number(prod.stock);
      const newStock = previousStock + quantityAdded;
      const nextStatus = prod.status === 'out_of_stock' ? 'active' : prod.status;

      if (variant) {
        await query(
          'UPDATE product_variants SET stock = $1, updated_at = NOW() WHERE id = $2',
          [newStock, variant.id],
          client
        );
        await syncProductAggregateStock(client, prod.id);
      } else {
        await query(
          'UPDATE products SET stock = $1, status = $2, updated_at = NOW() WHERE id = $3',
          [newStock, nextStatus, prod.id],
          client
        );
      }

      await query(
        `INSERT INTO stock_movements (
          product_id, variant_id, movement_type, previous_stock, quantity_delta, new_stock,
          reason, supplier, reference_number, notes, admin_id, admin_name
        ) VALUES ($1, $2, 'restock', $3, $4, $5, 'Supplier Stock Replenishment', $6, $7, $8, $9, $10)`,
        [
          prod.id,
          variant?.id || null,
          previousStock,
          quantityAdded,
          newStock,
          supplier,
          referenceNumber,
          variant ? `${variant.variant_name}${notes ? ` — ${notes}` : ''}` : notes,
          req.adminUser.id,
          req.adminUser.fullName,
        ],
        client
      );

      await recordAuditLog(client, {
        admin: req.adminUser,
        action: 'INVENTORY_REPLENISHED',
        entityType: 'inventory',
        entityId: prod.id,
        previousValue: { stock: previousStock, variantId: variant?.id || null },
        newValue: { stock: newStock, added: quantityAdded, variantId: variant?.id || null },
        reference: referenceNumber || variant?.sku || prod.sku,
        ipAddress: req.ip,
      });

      const targetName = variant ? `${prod.name} (${variant.variant_name})` : prod.name;
      return {
        message: `Added ${quantityAdded} units to ${targetName}. Updated stock: ${newStock}.`,
        previousStock,
        newStock,
      };
    },
    { executor: pool }
  );

  if (outcome.error) {
    return res.status(outcome.status).json({ error: outcome.error });
  }
  return res.json(outcome);
}

export async function adjustStock(req, res) {
  const pool = getPool();
  const productId = Number.parseInt(req.body?.productId, 10);
  const variantId = req.body?.variantId ? Number.parseInt(req.body.variantId, 10) : null;
  const delta = Number.parseInt(req.body?.delta, 10);
  const reason = sanitizeText(req.body?.reason, 120);
  const notes = sanitizeText(req.body?.notes || '', 300);

  if (!Number.isFinite(productId) || !Number.isFinite(delta) || delta === 0) {
    return res
      .status(400)
      .json({ error: 'Valid product ID and non-zero quantity adjustment are required.' });
  }
  if (!reason || reason.length < 3) {
    return res.status(400).json({ error: 'An adjustment reason is mandatory.' });
  }

  const outcome = await withTransaction(
    async (client) => {
      const prod = await queryOne(
        'SELECT id, name, sku, stock, low_stock_threshold, status FROM products WHERE id = $1 FOR UPDATE',
        [productId],
        client
      );
      if (!prod) return { error: 'Product not found.', status: 404 };

      const variant = variantId
        ? await queryOne(
            'SELECT * FROM product_variants WHERE id = $1 AND product_id = $2 FOR UPDATE',
            [variantId, prod.id],
            client
          )
        : null;
      if (variantId && !variant) {
        return { error: 'Selected variant not found for this product.', status: 404 };
      }

      const previousStock = variant ? Number(variant.stock) : Number(prod.stock);
      const newStock = previousStock + delta;
      if (newStock < 0) {
        return { error: 'Adjustment cannot reduce stock below 0.', status: 400 };
      }

      const nextStatus =
        newStock === 0
          ? 'out_of_stock'
          : prod.status === 'out_of_stock' && newStock > 0
          ? 'active'
          : prod.status;

      if (variant) {
        await query(
          'UPDATE product_variants SET stock = $1, updated_at = NOW() WHERE id = $2',
          [newStock, variant.id],
          client
        );
        await syncProductAggregateStock(client, prod.id);
      } else {
        await query(
          'UPDATE products SET stock = $1, status = $2, updated_at = NOW() WHERE id = $3',
          [newStock, nextStatus, prod.id],
          client
        );
      }

      await query(
        `INSERT INTO stock_movements (
          product_id, variant_id, movement_type, previous_stock, quantity_delta, new_stock,
          reason, notes, admin_id, admin_name
        ) VALUES ($1, $2, 'manual_adjustment', $3, $4, $5, $6, $7, $8, $9)`,
        [
          prod.id,
          variant?.id || null,
          previousStock,
          delta,
          newStock,
          reason,
          variant ? `${variant.variant_name}${notes ? ` — ${notes}` : ''}` : notes,
          req.adminUser.id,
          req.adminUser.fullName,
        ],
        client
      );

      const threshold = variant ? variant.low_stock_threshold : prod.low_stock_threshold;
      const label = variant ? `${prod.name} (${variant.variant_name})` : prod.name;
      if (newStock <= 0) {
        await createAdminNotification(client, {
          category: 'inventory',
          severity: 'danger',
          title: `Out of Stock: ${label}`,
          message: `${label} stock adjusted to 0 (${reason}).`,
          linkUrl: '/admin/inventory',
          targetRole: 'inventory_manager',
        });
      } else if (newStock <= threshold) {
        await createAdminNotification(client, {
          category: 'inventory',
          severity: 'warning',
          title: `Low Stock Alert: ${label}`,
          message: `Low Stock Alert: ${label} has only ${newStock} unit(s) remaining.`,
          linkUrl: '/admin/inventory',
          targetRole: 'inventory_manager',
        });
      }

      await recordAuditLog(client, {
        admin: req.adminUser,
        action: delta > 0 ? 'INVENTORY_ADJUSTED_UP' : 'INVENTORY_REDUCED',
        entityType: 'inventory',
        entityId: prod.id,
        previousValue: { stock: previousStock, variantId: variant?.id || null },
        newValue: { stock: newStock, delta, reason, variantId: variant?.id || null },
        reference: variant?.sku || prod.sku,
        ipAddress: req.ip,
      });

      return {
        message: `Adjusted ${label} stock from ${previousStock} to ${newStock} (${reason}).`,
        previousStock,
        newStock,
      };
    },
    { executor: pool }
  );

  if (outcome.error) {
    return res.status(outcome.status).json({ error: outcome.error });
  }
  return res.json(outcome);
}

export async function getStockMovements(req, res) {
  const pool = getPool();
  const productId = req.query.productId ? Number.parseInt(req.query.productId, 10) : null;
  const type = String(req.query.type || '').trim();
  const clauses = [];
  const params = [];

  if (productId) {
    params.push(productId);
    clauses.push(`sm.product_id = $${params.length}`);
  }
  if (type && type !== 'all') {
    params.push(type);
    clauses.push(`sm.movement_type = $${params.length}`);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = await queryAll(
    `SELECT sm.*, p.name AS product_name, p.sku AS product_sku
     FROM stock_movements sm
     JOIN products p ON p.id = sm.product_id
     ${where}
     ORDER BY sm.id DESC
     LIMIT 200`,
    params,
    pool
  );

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
      createdAt: toIsoStringOrNull(r.created_at),
    })),
  });
}

/* ===========================
   CATEGORIES, COLLECTIONS & CMS
   =========================== */
export async function getAdminCategories(req, res) {
  const pool = getPool();
  return res.json({ categories: await listCategories(pool, { includeInactive: true }) });
}

export async function saveAdminCategory(req, res) {
  const pool = getPool();
  const id = req.params.id ? Number.parseInt(req.params.id, 10) : null;
  const name = sanitizeText(req.body?.name, 80);
  const description = sanitizeText(req.body?.description, 320);
  const imageUrl = String(req.body?.imageUrl || '/images/products/petal-veil-blush.png').trim();
  const displayOrder = Number.parseInt(req.body?.displayOrder ?? 10, 10) || 0;
  const isActive = req.body?.isActive !== undefined ? Boolean(req.body.isActive) : true;

  if (name.length < 2) {
    return res.status(400).json({ error: 'Category name is required.' });
  }

  const outcome = await withTransaction(
    async (client) => {
      if (id) {
        const existing = await queryOne(
          'SELECT * FROM categories WHERE id = $1 FOR UPDATE',
          [id],
          client
        );
        if (!existing) return { error: 'Category not found.', status: 404 };
        await query(
          'UPDATE categories SET name = $1, description = $2, image_url = $3, display_order = $4, is_active = $5 WHERE id = $6',
          [name, description, imageUrl, displayOrder, isActive, id],
          client
        );
        await recordAuditLog(client, {
          admin: req.adminUser,
          action: 'CATEGORY_UPDATED',
          entityType: 'category',
          entityId: id,
          previousValue: { name: existing.name, isActive: Boolean(existing.is_active) },
          newValue: { name, isActive },
          ipAddress: req.ip,
        });
      } else {
        const slug = slugify(req.body?.slug || name);
        const ins = await queryOne(
          'INSERT INTO categories (slug, name, description, image_url, display_order, is_active) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
          [slug, name, description, imageUrl, displayOrder, isActive],
          client
        );
        await recordAuditLog(client, {
          admin: req.adminUser,
          action: 'CATEGORY_CREATED',
          entityType: 'category',
          entityId: ins.id,
          newValue: { slug, name },
          ipAddress: req.ip,
        });
      }
      return { ok: true };
    },
    { executor: pool }
  );

  if (outcome.error) {
    return res.status(outcome.status).json({ error: outcome.error });
  }
  return res.json({ categories: await listCategories(pool, { includeInactive: true }) });
}

export async function getAdminCollections(req, res) {
  const pool = getPool();
  const cols = await queryAll(
    'SELECT * FROM collections ORDER BY display_order ASC, id ASC',
    [],
    pool
  );
  const cpRows = await queryAll(
    'SELECT collection_id, product_id FROM collection_products ORDER BY sort_order ASC',
    [],
    pool
  );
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

export async function saveAdminCollection(req, res) {
  const pool = getPool();
  const id = req.params.id ? Number.parseInt(req.params.id, 10) : null;
  const title = sanitizeText(req.body?.title, 100);
  const description = sanitizeText(req.body?.description, 360);
  const imageUrl = String(req.body?.imageUrl || '/images/banners/promo-collection.png').trim();
  const displayOrder = Number.parseInt(req.body?.displayOrder ?? 1, 10) || 1;
  const isActive = req.body?.isActive !== undefined ? Boolean(req.body.isActive) : true;
  const productIds = Array.isArray(req.body?.productIds)
    ? req.body.productIds.map((pid) => Number.parseInt(pid, 10)).filter(Boolean)
    : null;

  if (title.length < 2) {
    return res.status(400).json({ error: 'Collection title is required.' });
  }

  await withTransaction(
    async (client) => {
      let colId = id;
      if (id) {
        await query(
          'UPDATE collections SET title = $1, description = $2, image_url = $3, display_order = $4, is_active = $5 WHERE id = $6',
          [title, description, imageUrl, displayOrder, isActive, id],
          client
        );
      } else {
        const slug = slugify(req.body?.slug || title);
        const ins = await queryOne(
          'INSERT INTO collections (slug, title, description, image_url, display_order, is_active) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
          [slug, title, description, imageUrl, displayOrder, isActive],
          client
        );
        colId = ins.id;
      }

      if (productIds) {
        await query('DELETE FROM collection_products WHERE collection_id = $1', [colId], client);
        for (let idx = 0; idx < productIds.length; idx += 1) {
          await query(
            'INSERT INTO collection_products (collection_id, product_id, sort_order) VALUES ($1, $2, $3) ON CONFLICT (collection_id, product_id) DO NOTHING',
            [colId, productIds[idx], idx],
            client
          );
        }
      }

      await recordAuditLog(client, {
        admin: req.adminUser,
        action: id ? 'COLLECTION_UPDATED' : 'COLLECTION_CREATED',
        entityType: 'collection',
        entityId: colId,
        newValue: { title, isActive, productCount: productIds?.length },
        ipAddress: req.ip,
      });
    },
    { executor: pool }
  );

  return getAdminCollections(req, res);
}

export async function getAdminCms(req, res) {
  const pool = getPool();
  const rows = await queryAll('SELECT * FROM cms_content', [], pool);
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
      updatedAt: toIsoStringOrNull(r.updated_at),
    };
  }
  return res.json({ sections });
}

export async function updateAdminCmsSection(req, res) {
  const pool = getPool();
  const sectionKey = sanitizeText(req.params.sectionKey, 60);
  const allowed = ['hero', 'signature_atelier', 'philosophy', 'contact_info'];
  if (!allowed.includes(sectionKey)) {
    return res.status(400).json({ error: 'Unknown CMS section key.' });
  }

  const title = sanitizeText(req.body?.title || '', 160);
  const subtitle = sanitizeText(req.body?.subtitle || '', 160);
  const body = sanitizeText(req.body?.body || '', 2400);
  const imageUrl = String(req.body?.imageUrl || '').trim();
  const isActive = req.body?.isActive !== undefined ? Boolean(req.body.isActive) : true;
  const payloadJson = JSON.stringify(req.body?.payload || {});

  await withTransaction(
    async (client) => {
      await query(
        `INSERT INTO cms_content (section_key, title, subtitle, body, image_url, payload_json, is_active, updated_by, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
         ON CONFLICT (section_key) DO UPDATE SET
           title = EXCLUDED.title,
           subtitle = EXCLUDED.subtitle,
           body = EXCLUDED.body,
           image_url = EXCLUDED.image_url,
           payload_json = EXCLUDED.payload_json,
           is_active = EXCLUDED.is_active,
           updated_by = EXCLUDED.updated_by,
           updated_at = NOW()`,
        [sectionKey, title, subtitle, body, imageUrl, payloadJson, isActive, req.adminUser.id],
        client
      );

      await recordAuditLog(client, {
        admin: req.adminUser,
        action: 'CMS_CONTENT_MODIFIED',
        entityType: 'cms',
        entityId: sectionKey,
        newValue: { title, isActive },
        ipAddress: req.ip,
      });
    },
    { executor: pool }
  );

  return getAdminCms(req, res);
}

/* ===========================
   PROMOTIONS, MEDIA & REVIEWS
   =========================== */
export async function getAdminPromotions(req, res) {
  const pool = getPool();
  const rows = await queryAll('SELECT * FROM promotions ORDER BY id DESC', [], pool);
  return res.json({
    promotions: rows.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      discountType: r.discount_type,
      discountValue: parseMoneyNumber(r.discount_value),
      scopeType: r.scope_type,
      productId: r.product_id,
      categorySlug: r.category_slug,
      startsAt: toIsoStringOrNull(r.starts_at),
      endsAt: toIsoStringOrNull(r.ends_at),
      isActive: Boolean(r.is_active),
      createdAt: toIsoStringOrNull(r.created_at),
    })),
  });
}

export async function createAdminPromotion(req, res) {
  const pool = getPool();
  const body = req.body || {};
  const name = sanitizeText(body.name, 100);
  const description = sanitizeText(body.description || '', 300);
  const discountType = body.discountType === 'fixed_php' ? 'fixed_php' : 'percentage';
  const discountValue = Number(body.discountValue);
  const discountCents = toCents(body.discountValue);
  const scopeType = ['product', 'category', 'all'].includes(body.scopeType)
    ? body.scopeType
    : 'all';
  const productId = scopeType === 'product' ? Number.parseInt(body.productId, 10) || null : null;
  const categorySlug = scopeType === 'category' ? sanitizeText(body.categorySlug, 80) : null;
  const startsAt = body.startsAt ? new Date(body.startsAt) : new Date();
  const endsAt = body.endsAt ? new Date(body.endsAt) : new Date(Date.now() + 14 * 86400000);

  if (name.length < 3 || !Number.isFinite(discountValue) || discountValue <= 0) {
    return res
      .status(400)
      .json({ error: 'Promotion name and positive discount value are required.' });
  }
  if (discountType === 'percentage' && discountValue > 75) {
    return res.status(400).json({ error: 'Percentage discount cannot exceed 75%.' });
  }
  if (discountType === 'fixed_php' && discountCents > 25000) {
    return res.status(400).json({ error: 'Fixed PHP discount cannot exceed ₱250.' });
  }

  await withTransaction(
    async (client) => {
      const ins = await queryOne(
        `INSERT INTO promotions (
          name, description, discount_type, discount_value, scope_type,
          product_id, category_slug, starts_at, ends_at, is_active, created_by
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, TRUE, $10)
        RETURNING id`,
        [
          name,
          description,
          discountType,
          centsToFixed(discountCents),
          scopeType,
          productId,
          categorySlug,
          startsAt,
          endsAt,
          req.adminUser.id,
        ],
        client
      );

      await recordAuditLog(client, {
        admin: req.adminUser,
        action: 'PROMOTION_CREATED',
        entityType: 'promotion',
        entityId: ins.id,
        newValue: {
          name,
          discountType,
          discountValue: parseMoneyNumber(centsToFixed(discountCents)),
          scopeType,
        },
        ipAddress: req.ip,
      });
    },
    { executor: pool }
  );

  return getAdminPromotions(req, res);
}

export async function toggleAdminPromotion(req, res) {
  const pool = getPool();
  const id = Number.parseInt(req.params.id, 10);

  const outcome = await withTransaction(
    async (client) => {
      const promo = await queryOne(
        'SELECT * FROM promotions WHERE id = $1 FOR UPDATE',
        [id],
        client
      );
      if (!promo) return { error: 'Promotion not found.', status: 404 };
      const nextActive = !Boolean(promo.is_active);
      await query(
        'UPDATE promotions SET is_active = $1 WHERE id = $2',
        [nextActive, id],
        client
      );
      await recordAuditLog(client, {
        admin: req.adminUser,
        action: 'PROMOTION_TOGGLED',
        entityType: 'promotion',
        entityId: id,
        newValue: { isActive: nextActive },
        ipAddress: req.ip,
      });
      return { ok: true };
    },
    { executor: pool }
  );

  if (outcome.error) {
    return res.status(outcome.status).json({ error: outcome.error });
  }
  return getAdminPromotions(req, res);
}

export async function deleteAdminPromotion(req, res) {
  const pool = getPool();
  const id = Number.parseInt(req.params.id, 10);
  await withTransaction(
    async (client) => {
      await query('DELETE FROM promotions WHERE id = $1', [id], client);
      await recordAuditLog(client, {
        admin: req.adminUser,
        action: 'PROMOTION_DELETED',
        entityType: 'promotion',
        entityId: id,
        ipAddress: req.ip,
      });
    },
    { executor: pool }
  );
  return getAdminPromotions(req, res);
}

function formatMediaRow(m) {
  return {
    id: m.id,
    filename: m.filename,
    originalName: m.original_name,
    url: m.url,
    mimeType: m.mime_type,
    sizeBytes: m.size_bytes,
    folder: m.folder,
    altText: m.alt_text,
    createdAt: toIsoStringOrNull(m.created_at),
  };
}

export async function getAdminMedia(req, res) {
  const pool = getPool();
  const folder = req.query.folder || 'all';
  const where = folder !== 'all' ? 'WHERE folder = $1' : '';
  const params = folder !== 'all' ? [folder] : [];
  const rows = await queryAll(
    `SELECT * FROM media_library ${where} ORDER BY id DESC`,
    params,
    pool
  );
  return res.json({
    media: rows.map(formatMediaRow),
    cloudinaryConfigured: isCloudinaryConfigured(),
  });
}

export async function uploadAdminMedia(req, res) {
  const pool = getPool();
  const dataUrl = String(req.body?.dataUrl || '');
  const originalName = sanitizeText(req.body?.filename || 'upload.png', 120);
  const folder = ['products', 'banners', 'brand', 'textures', 'swatches', 'uploads'].includes(
    req.body?.folder
  )
    ? req.body.folder
    : 'uploads';
  const altText = sanitizeText(req.body?.altText || originalName, 140);

  const match = /^data:(image\/(png|jpeg|jpg|webp|svg\+xml));base64,([A-Za-z0-9+/=]+)$/.exec(
    dataUrl
  );
  if (!match) {
    return res
      .status(400)
      .json({ error: 'Invalid image format. Allowed: PNG, JPEG, WebP, SVG.' });
  }

  const mimeType = match[1];
  const ext = match[2] === 'jpeg' ? 'jpg' : match[2] === 'svg+xml' ? 'svg' : match[2];
  const buf = Buffer.from(match[3], 'base64');
  if (buf.length === 0 || buf.length > 3 * 1024 * 1024) {
    return res.status(400).json({ error: 'Uploaded image must be under 3 MB.' });
  }

  const safeStem = slugify(originalName.replace(/\.[^.]+$/, '')) || 'asset';
  const cloudResult = await uploadImageToCloudinary({
    dataUrl,
    folder,
    publicIdStem: safeStem,
  });

  const url = cloudResult.url;
  const filename = `${safeStem}.${ext}`;

  await withTransaction(
    async (client) => {
      const ins = await queryOne(
        `INSERT INTO media_library (filename, original_name, url, mime_type, size_bytes, folder, alt_text, uploaded_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id`,
        [
          filename,
          originalName,
          url,
          mimeType,
          cloudResult.bytes || buf.length,
          folder,
          altText,
          req.adminUser.id,
        ],
        client
      );

      await recordAuditLog(client, {
        admin: req.adminUser,
        action: 'MEDIA_UPLOADED',
        entityType: 'media',
        entityId: ins.id,
        newValue: { url, publicId: cloudResult.publicId, mimeType, sizeBytes: cloudResult.bytes || buf.length },
        ipAddress: req.ip,
      });
    },
    { executor: pool }
  );

  const rows = await queryAll('SELECT * FROM media_library ORDER BY id DESC', [], pool);
  return res.json({
    uploadedUrl: url,
    media: rows.map(formatMediaRow),
  });
}

export async function deleteAdminMedia(req, res) {
  const pool = getPool();
  const id = Number.parseInt(req.params.id, 10);

  const item = await queryOne(
    'SELECT * FROM media_library WHERE id = $1',
    [id],
    pool
  );
  if (!item) return res.status(404).json({ error: 'Media item not found.' });

  if (extractCloudinaryPublicId(item.url)) {
    await deleteImageFromCloudinary(item.url);
  } else if (item.url.startsWith('/images/uploads/')) {
    const filePath = path.join(env.rootDir, 'public', item.url.replace(/^\//, ''));
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  }

  await withTransaction(
    async (client) => {
      await query('DELETE FROM media_library WHERE id = $1', [id], client);
      await recordAuditLog(client, {
        admin: req.adminUser,
        action: 'MEDIA_DELETED',
        entityType: 'media',
        entityId: id,
        previousValue: { url: item.url },
        ipAddress: req.ip,
      });
    },
    { executor: pool }
  );

  const rows = await queryAll('SELECT * FROM media_library ORDER BY id DESC', [], pool);
  return res.json({
    deletedUrl: item.url,
    media: rows.map(formatMediaRow),
  });
}

export async function getAdminReviews(req, res) {
  const pool = getPool();
  const statusFilter = req.query.status || 'all';
  const where = statusFilter !== 'all' ? 'WHERE r.moderation_status = $1' : '';
  const params = statusFilter !== 'all' ? [statusFilter] : [];

  const rows = await queryAll(
    `SELECT r.*, p.name AS product_name, p.slug AS product_slug, p.image_url AS product_image
     FROM reviews r
     JOIN products p ON p.id = r.product_id
     ${where}
     ORDER BY r.id DESC`,
    params,
    pool
  );

  return res.json({
    reviews: rows.map((r) => ({
      id: r.id,
      productId: r.product_id,
      productName: r.product_name,
      productSlug: r.product_slug,
      productImage: r.product_image,
      authorName: r.author_name,
      rating: parseRatingNumber(r.rating),
      title: r.title,
      comment: r.comment,
      verifiedPurchase: Boolean(r.verified_purchase),
      moderationStatus: r.moderation_status || 'approved',
      createdAt: toIsoStringOrNull(r.created_at),
    })),
  });
}

export async function moderateAdminReview(req, res) {
  const pool = getPool();
  const id = Number.parseInt(req.params.id, 10);
  const status = ['approved', 'hidden', 'flagged'].includes(req.body?.moderationStatus)
    ? req.body.moderationStatus
    : null;
  if (!status) {
    return res.status(400).json({ error: 'Invalid moderation status.' });
  }

  const outcome = await withTransaction(
    async (client) => {
      const existing = await queryOne(
        'SELECT * FROM reviews WHERE id = $1 FOR UPDATE',
        [id],
        client
      );
      if (!existing) return { error: 'Review not found.', status: 404 };

      await query(
        'UPDATE reviews SET moderation_status = $1 WHERE id = $2',
        [status, id],
        client
      );
      await recalculateProductRating(client, existing.product_id);

      await recordAuditLog(client, {
        admin: req.adminUser,
        action: 'REVIEW_MODERATED',
        entityType: 'review',
        entityId: id,
        previousValue: { moderationStatus: existing.moderation_status },
        newValue: { moderationStatus: status },
        ipAddress: req.ip,
      });
      return { ok: true };
    },
    { executor: pool }
  );

  if (outcome.error) {
    return res.status(outcome.status).json({ error: outcome.error });
  }

  return getAdminReviews(req, res);
}
