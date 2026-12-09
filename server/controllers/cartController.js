import { getDb } from '../config/db.js';
import { sanitizeText } from '../middleware/validation.js';
import { applyActivePromotions, resolveProductVariant } from '../models/productModel.js';

function getFormattedCart(db, userId) {
  const rows = db
    .prepare(`
      SELECT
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
      WHERE ci.user_id = ?
      ORDER BY ci.id ASC
    `)
    .all(userId);

  const items = rows.map((r) => {
    const baseUnitPrice = r.pv_price !== null && r.pv_price !== undefined ? Number(r.pv_price) : Number(r.price);
    const [priced] = applyActivePromotions(db, [
      {
        id: r.product_id,
        categorySlug: r.category_slug,
        price: baseUnitPrice,
        originalPrice: r.original_price ? Number(r.original_price) : null,
        discountPercent: 0,
      },
    ]);

    return {
      cartItemId: r.cart_item_id,
      productId: r.product_id,
      variantId: r.variant_id || null,
      variantSku: r.pv_sku || r.variant_sku || r.product_sku || '',
      slug: r.slug,
      name: r.name,
      price: Number(priced.price),
      originalPrice: priced.originalPrice ? Number(priced.originalPrice) : null,
      imageUrl: r.pv_image_url || r.image_url,
      shadeOrSize: r.selected_variant || r.variant_name || r.shade_or_size,
      shadeName: r.shade_name || r.selected_variant || r.shade_or_size,
      swatchColor: r.swatch_color || '',
      finishType: r.finish_type || '',
      stock: r.variant_id ? Number(r.pv_stock ?? 0) : r.product_stock,
      variantActive: r.variant_id ? r.pv_active === 1 : true,
      quantity: r.quantity,
    };
  });

  const subtotal = Number(
    items.reduce((sum, i) => sum + i.price * i.quantity, 0).toFixed(2)
  );
  const itemCount = items.reduce((sum, i) => sum + i.quantity, 0);

  return { items, subtotal, itemCount };
}

export function getCart(req, res) {
  const db = getDb();
  return res.json(getFormattedCart(db, req.user.id));
}

export function addToCart(req, res) {
  const db = getDb();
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

  const product = db
    .prepare('SELECT id, name, sku, stock, shade_or_size, status FROM products WHERE id = ?')
    .get(productId);
  if (!product || !['active', 'out_of_stock'].includes(product.status)) {
    return res.status(404).json({ error: 'Product not found.' });
  }

  const hasVariants = db
    .prepare('SELECT id FROM product_variants WHERE product_id = ? AND is_active = 1 LIMIT 1')
    .get(productId);
  let resolvedVariant = resolveProductVariant(db, productId, {
    variantId: variantIdInput,
    selectedVariant,
  });

  if (variantIdInput && !resolvedVariant) {
    return res.status(400).json({ error: 'Selected shade or variant is unavailable.' });
  }
  if (!resolvedVariant && hasVariants && !selectedVariant) {
    resolvedVariant = db
      .prepare('SELECT * FROM product_variants WHERE product_id = ? AND is_active = 1 ORDER BY sort_order ASC, id ASC LIMIT 1')
      .get(productId);
  }

  const availableStock = resolvedVariant ? Number(resolvedVariant.stock ?? 0) : Number(product.stock ?? 0);
  const displayLabel = resolvedVariant ? resolvedVariant.variant_name : (selectedVariant || product.shade_or_size);
  if (availableStock <= 0) {
    return res.status(400).json({
      error: `${product.name} (${displayLabel}) is currently out of stock.`,
    });
  }

  const variantKey = displayLabel;
  const variantId = resolvedVariant ? resolvedVariant.id : null;
  const variantSku = resolvedVariant ? (resolvedVariant.sku || product.sku) : product.sku;

  const existing = db
    .prepare(
      'SELECT id, quantity FROM cart_items WHERE user_id = ? AND product_id = ? AND selected_variant = ?'
    )
    .get(req.user.id, productId, variantKey);

  const targetQty = Math.min(25, (existing?.quantity || 0) + quantity);
  if (targetQty > availableStock) {
    return res.status(400).json({
      error: `Only ${availableStock} unit(s) of ${product.name} (${displayLabel}) available.`,
    });
  }

  if (existing) {
    db.prepare(
      "UPDATE cart_items SET quantity = ?, variant_id = COALESCE(?, variant_id), variant_sku = COALESCE(NULLIF(?, ''), variant_sku), updated_at = datetime('now') WHERE id = ?"
    ).run(targetQty, variantId, variantSku, existing.id);
  } else {
    db.prepare(
      'INSERT INTO cart_items (user_id, product_id, variant_id, variant_sku, selected_variant, quantity) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(req.user.id, productId, variantId, variantSku || '', variantKey, targetQty);
  }

  return res.status(201).json(getFormattedCart(db, req.user.id));
}

export function updateCartItem(req, res) {
  const db = getDb();
  const itemId = Number.parseInt(req.params.itemId, 10);
  const quantity = Number.parseInt(req.body?.quantity, 10);

  if (!Number.isFinite(itemId) || itemId <= 0 || !Number.isFinite(quantity)) {
    return res.status(400).json({ error: 'Invalid cart item or quantity.' });
  }

  const existing = db
    .prepare(
      `SELECT ci.id, ci.product_id, ci.variant_id, p.stock AS product_stock, p.name, pv.stock AS pv_stock
       FROM cart_items ci
       JOIN products p ON p.id = ci.product_id
       LEFT JOIN product_variants pv ON pv.id = ci.variant_id
       WHERE ci.id = ? AND ci.user_id = ?`
    )
    .get(itemId, req.user.id);

  if (!existing) {
    return res.status(404).json({ error: 'Cart item not found.' });
  }

  if (quantity <= 0) {
    db.prepare('DELETE FROM cart_items WHERE id = ? AND user_id = ?').run(
      itemId,
      req.user.id
    );
    return res.json(getFormattedCart(db, req.user.id));
  }

  const maxStock = existing.variant_id ? Number(existing.pv_stock ?? 0) : existing.product_stock;
  const clamped = Math.min(25, quantity);
  if (clamped > maxStock) {
    return res.status(400).json({
      error: `Only ${maxStock} unit(s) of ${existing.name} available.`,
    });
  }

  db.prepare(
    "UPDATE cart_items SET quantity = ?, updated_at = datetime('now') WHERE id = ? AND user_id = ?"
  ).run(clamped, itemId, req.user.id);

  return res.json(getFormattedCart(db, req.user.id));
}

export function removeCartItem(req, res) {
  const db = getDb();
  const itemId = Number.parseInt(req.params.itemId, 10);
  if (!Number.isFinite(itemId) || itemId <= 0) {
    return res.status(400).json({ error: 'Invalid cart item.' });
  }

  db.prepare('DELETE FROM cart_items WHERE id = ? AND user_id = ?').run(
    itemId,
    req.user.id
  );
  return res.json(getFormattedCart(db, req.user.id));
}

export function mergeGuestCart(req, res) {
  const db = getDb();
  const guestItems = Array.isArray(req.body?.items) ? req.body.items : [];

  const findProduct = db.prepare(
    'SELECT id, stock, shade_or_size FROM products WHERE id = ?'
  );

  for (const g of guestItems.slice(0, 30)) {
    const productId = Number.parseInt(g?.productId, 10);
    const variantIdInput = Number.parseInt(g?.variantId, 10) || null;
    const qty = Number.parseInt(g?.quantity, 10);
    if (!Number.isFinite(productId) || !Number.isFinite(qty) || qty <= 0) {
      continue;
    }
    const product = findProduct.get(productId);
    if (!product || product.stock <= 0) continue;

    const rawVariant = sanitizeText(g?.shadeOrSize || g?.selectedVariant || '', 100);
    const resolvedVar = resolveProductVariant(db, productId, {
      variantId: variantIdInput,
      selectedVariant: rawVariant,
    });
    const availStock = resolvedVar ? Number(resolvedVar.stock ?? 0) : product.stock;
    if (availStock <= 0) continue;

    const variantKey = resolvedVar ? resolvedVar.variant_name : (rawVariant || product.shade_or_size);
    const existing = db
      .prepare(
        'SELECT id, quantity FROM cart_items WHERE user_id = ? AND product_id = ? AND selected_variant = ?'
      )
      .get(req.user.id, productId, variantKey);

    const nextQty = Math.min(
      availStock,
      25,
      (existing?.quantity || 0) + qty
    );
    if (existing) {
      db.prepare(
        "UPDATE cart_items SET quantity = ?, variant_id = COALESCE(?, variant_id), updated_at = datetime('now') WHERE id = ?"
      ).run(nextQty, resolvedVar?.id || null, existing.id);
    } else {
      db.prepare(
        'INSERT INTO cart_items (user_id, product_id, variant_id, variant_sku, selected_variant, quantity) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(req.user.id, productId, resolvedVar?.id || null, resolvedVar?.sku || '', variantKey, nextQty);
    }
  }

  return res.json(getFormattedCart(db, req.user.id));
}

export function clearServerCart(req, res) {
  const db = getDb();
  db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(req.user.id);
  return res.json({ items: [], subtotal: 0, itemCount: 0 });
}
