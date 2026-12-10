import { getPool, query, queryAll, queryOne, withTransaction } from '../config/db.js';
import { sanitizeText } from '../middleware/validation.js';
import {
  applyActivePromotions,
  fetchActivePromotions,
  resolveProductVariant,
} from '../models/productModel.js';
import {
  centsToNumber,
  multiplyCents,
  parseMoneyNumber,
  parseNullableMoneyNumber,
  toCents,
} from '../utils/money.js';

async function getFormattedCart(db, userId) {
  const rows = await queryAll(
    `SELECT
       ci.id AS cart_item_id,
       ci.product_id,
       ci.variant_id,
       ci.variant_sku,
       ci.selected_variant,
       ci.quantity,
       p.slug,
       p.name,
       p.category_slug,
       p.price,
       p.original_price,
       p.image_url,
       p.shade_or_size,
       p.sku AS product_sku,
       p.stock AS product_stock,
       pv.variant_name,
       pv.shade_name,
       pv.sku AS pv_sku,
       pv.swatch_color,
       pv.finish_type,
       pv.price AS pv_price,
       pv.stock AS pv_stock,
       pv.is_active AS pv_active,
       pv.product_image_url AS pv_image_url
     FROM cart_items ci
     JOIN products p ON p.id = ci.product_id
     LEFT JOIN product_variants pv ON pv.id = ci.variant_id
     WHERE ci.user_id = $1
     ORDER BY ci.id ASC`,
    [userId],
    db
  );

  if (rows.length === 0) {
    return { items: [], subtotal: 0, itemCount: 0 };
  }

  const activePromos = await fetchActivePromotions(db);
  const pricedRows = await applyActivePromotions(
    db,
    rows.map((r) => {
      const baseUnitPrice =
        r.pv_price !== null && r.pv_price !== undefined
          ? parseMoneyNumber(r.pv_price)
          : parseMoneyNumber(r.price);
      return {
        id: r.product_id,
        categorySlug: r.category_slug,
        price: baseUnitPrice,
        originalPrice: parseNullableMoneyNumber(r.original_price),
        discountPercent: 0,
      };
    }),
    { preloadedPromotions: activePromos }
  );

  const items = rows.map((r, idx) => {
    const priced = pricedRows[idx];
    return {
      cartItemId: r.cart_item_id,
      productId: r.product_id,
      variantId: r.variant_id || null,
      variantSku: r.pv_sku || r.variant_sku || r.product_sku || '',
      slug: r.slug,
      name: r.name,
      price: priced.price,
      originalPrice: priced.originalPrice || null,
      imageUrl: r.pv_image_url || r.image_url,
      shadeOrSize: r.selected_variant || r.variant_name || r.shade_or_size,
      shadeName: r.shade_name || r.selected_variant || r.shade_or_size,
      swatchColor: r.swatch_color || '',
      finishType: r.finish_type || '',
      stock: r.variant_id ? Number(r.pv_stock ?? 0) : Number(r.product_stock ?? 0),
      variantActive: r.variant_id ? Boolean(r.pv_active) : true,
      quantity: Number(r.quantity),
    };
  });

  const subtotalCents = items.reduce(
    (sum, i) => sum + multiplyCents(toCents(i.price), i.quantity),
    0
  );
  const subtotal = centsToNumber(subtotalCents);
  const itemCount = items.reduce((sum, i) => sum + i.quantity, 0);

  return { items, subtotal, itemCount };
}

export async function getCart(req, res) {
  const pool = getPool();
  return res.json(await getFormattedCart(pool, req.user.id));
}

export async function addToCart(req, res) {
  const pool = getPool();
  const productId = Number.parseInt(req.body?.productId, 10);
  const variantIdInput = Number.parseInt(req.body?.variantId, 10) || null;
  const quantity = Number.parseInt(req.body?.quantity ?? 1, 10);
  const selectedVariant = sanitizeText(req.body?.selectedVariant || '', 100);

  if (
    !Number.isFinite(productId) ||
    productId <= 0 ||
    !Number.isFinite(quantity) ||
    quantity <= 0 ||
    quantity > 25
  ) {
    return res.status(400).json({ error: 'Invalid product or quantity.' });
  }

  const outcome = await withTransaction(
    async (client) => {
      const product = await queryOne(
        'SELECT id, name, sku, stock, shade_or_size, status FROM products WHERE id = $1',
        [productId],
        client
      );
      if (!product || !['active', 'out_of_stock'].includes(product.status)) {
        return { error: 'Product not found.', status: 404 };
      }

      const hasVariants = await queryOne(
        'SELECT id FROM product_variants WHERE product_id = $1 AND is_active = TRUE LIMIT 1',
        [productId],
        client
      );
      let resolvedVariant = await resolveProductVariant(client, productId, {
        variantId: variantIdInput,
        selectedVariant,
      });

      if (variantIdInput && !resolvedVariant) {
        return { error: 'Selected shade or variant is unavailable.', status: 400 };
      }
      if (!resolvedVariant && hasVariants && !selectedVariant) {
        resolvedVariant = await queryOne(
          'SELECT * FROM product_variants WHERE product_id = $1 AND is_active = TRUE ORDER BY sort_order ASC, id ASC LIMIT 1',
          [productId],
          client
        );
      }

      const availableStock = resolvedVariant
        ? Number(resolvedVariant.stock ?? 0)
        : Number(product.stock ?? 0);
      const displayLabel = resolvedVariant
        ? resolvedVariant.variant_name
        : selectedVariant || product.shade_or_size;

      if (availableStock <= 0) {
        return {
          error: `${product.name} (${displayLabel}) is currently out of stock.`,
          status: 400,
        };
      }

      const variantKey = displayLabel;
      const variantId = resolvedVariant ? resolvedVariant.id : null;
      const variantSku = resolvedVariant ? resolvedVariant.sku || product.sku : product.sku;

      const existing = await queryOne(
        'SELECT id, quantity FROM cart_items WHERE user_id = $1 AND product_id = $2 AND selected_variant = $3 FOR UPDATE',
        [req.user.id, productId, variantKey],
        client
      );

      const targetQty = Math.min(25, (existing?.quantity || 0) + quantity);
      if (targetQty > availableStock) {
        return {
          error: `Only ${availableStock} unit(s) of ${product.name} (${displayLabel}) available.`,
          status: 400,
        };
      }

      if (existing) {
        await query(
          `UPDATE cart_items
           SET quantity = $1,
               variant_id = COALESCE($2, variant_id),
               variant_sku = COALESCE(NULLIF($3, ''), variant_sku),
               updated_at = NOW()
           WHERE id = $4`,
          [targetQty, variantId, variantSku || '', existing.id],
          client
        );
      } else {
        await query(
          `INSERT INTO cart_items (user_id, product_id, variant_id, variant_sku, selected_variant, quantity)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [req.user.id, productId, variantId, variantSku || '', variantKey, targetQty],
          client
        );
      }

      return { ok: true };
    },
    { executor: pool }
  );

  if (outcome.error) {
    return res.status(outcome.status).json({ error: outcome.error });
  }

  return res.status(201).json(await getFormattedCart(pool, req.user.id));
}

export async function updateCartItem(req, res) {
  const pool = getPool();
  const itemId = Number.parseInt(req.params.itemId, 10);
  const quantity = Number.parseInt(req.body?.quantity, 10);

  if (!Number.isFinite(itemId) || itemId <= 0 || !Number.isFinite(quantity)) {
    return res.status(400).json({ error: 'Invalid cart item or quantity.' });
  }

  const existing = await queryOne(
    `SELECT ci.id, ci.product_id, ci.variant_id, p.stock AS product_stock, p.name, pv.stock AS pv_stock
     FROM cart_items ci
     JOIN products p ON p.id = ci.product_id
     LEFT JOIN product_variants pv ON pv.id = ci.variant_id
     WHERE ci.id = $1 AND ci.user_id = $2`,
    [itemId, req.user.id],
    pool
  );

  if (!existing) {
    return res.status(404).json({ error: 'Cart item not found.' });
  }

  if (quantity <= 0) {
    await query(
      'DELETE FROM cart_items WHERE id = $1 AND user_id = $2',
      [itemId, req.user.id],
      pool
    );
    return res.json(await getFormattedCart(pool, req.user.id));
  }

  const maxStock = existing.variant_id
    ? Number(existing.pv_stock ?? 0)
    : Number(existing.product_stock ?? 0);
  const clamped = Math.min(25, quantity);
  if (clamped > maxStock) {
    return res.status(400).json({
      error: `Only ${maxStock} unit(s) of ${existing.name} available.`,
    });
  }

  await query(
    'UPDATE cart_items SET quantity = $1, updated_at = NOW() WHERE id = $2 AND user_id = $3',
    [clamped, itemId, req.user.id],
    pool
  );

  return res.json(await getFormattedCart(pool, req.user.id));
}

export async function removeCartItem(req, res) {
  const pool = getPool();
  const itemId = Number.parseInt(req.params.itemId, 10);
  if (!Number.isFinite(itemId) || itemId <= 0) {
    return res.status(400).json({ error: 'Invalid cart item.' });
  }

  await query(
    'DELETE FROM cart_items WHERE id = $1 AND user_id = $2',
    [itemId, req.user.id],
    pool
  );
  return res.json(await getFormattedCart(pool, req.user.id));
}

export async function mergeGuestCart(req, res) {
  const pool = getPool();
  const guestItems = Array.isArray(req.body?.items) ? req.body.items : [];

  await withTransaction(
    async (client) => {
      for (const g of guestItems.slice(0, 30)) {
        const productId = Number.parseInt(g?.productId, 10);
        const variantIdInput = Number.parseInt(g?.variantId, 10) || null;
        const qty = Number.parseInt(g?.quantity, 10);
        if (!Number.isFinite(productId) || !Number.isFinite(qty) || qty <= 0) {
          continue;
        }
        const product = await queryOne(
          'SELECT id, stock, shade_or_size FROM products WHERE id = $1',
          [productId],
          client
        );
        if (!product || Number(product.stock ?? 0) <= 0) continue;

        const rawVariant = sanitizeText(g?.shadeOrSize || g?.selectedVariant || '', 100);
        const resolvedVar = await resolveProductVariant(client, productId, {
          variantId: variantIdInput,
          selectedVariant: rawVariant,
        });
        const availStock = resolvedVar
          ? Number(resolvedVar.stock ?? 0)
          : Number(product.stock ?? 0);
        if (availStock <= 0) continue;

        const variantKey = resolvedVar
          ? resolvedVar.variant_name
          : rawVariant || product.shade_or_size;
        const existing = await queryOne(
          'SELECT id, quantity FROM cart_items WHERE user_id = $1 AND product_id = $2 AND selected_variant = $3 FOR UPDATE',
          [req.user.id, productId, variantKey],
          client
        );

        const nextQty = Math.min(availStock, 25, (existing?.quantity || 0) + qty);
        if (existing) {
          await query(
            'UPDATE cart_items SET quantity = $1, variant_id = COALESCE($2, variant_id), updated_at = NOW() WHERE id = $3',
            [nextQty, resolvedVar?.id || null, existing.id],
            client
          );
        } else {
          await query(
            `INSERT INTO cart_items (user_id, product_id, variant_id, variant_sku, selected_variant, quantity)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [req.user.id, productId, resolvedVar?.id || null, resolvedVar?.sku || '', variantKey, nextQty],
            client
          );
        }
      }
    },
    { executor: pool }
  );

  return res.json(await getFormattedCart(pool, req.user.id));
}

export async function clearServerCart(req, res) {
  const pool = getPool();
  await query('DELETE FROM cart_items WHERE user_id = $1', [req.user.id], pool);
  return res.json({ items: [], subtotal: 0, itemCount: 0 });
}
