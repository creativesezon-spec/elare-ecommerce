import { getDb } from '../config/db.js';
import { sanitizeText } from '../middleware/validation.js';

function getFormattedCart(db, userId) {
  const rows = db
    .prepare(`
      SELECT
        ci.id AS cart_item_id,
        ci.product_id,
        ci.selected_variant,
        ci.quantity,
        p.slug,
        p.name,
        p.price,
        p.original_price,
        p.image_url,
        p.shade_or_size,
        p.stock
      FROM cart_items ci
      JOIN products p ON p.id = ci.product_id
      WHERE ci.user_id = ?
      ORDER BY ci.id ASC
    `)
    .all(userId);

  const items = rows.map((r) => ({
    cartItemId: r.cart_item_id,
    productId: r.product_id,
    slug: r.slug,
    name: r.name,
    price: Number(r.price),
    originalPrice: r.original_price ? Number(r.original_price) : null,
    imageUrl: r.image_url,
    shadeOrSize: r.selected_variant || r.shade_or_size,
    stock: r.stock,
    quantity: r.quantity,
  }));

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
    .prepare('SELECT id, name, stock, shade_or_size FROM products WHERE id = ?')
    .get(productId);
  if (!product) {
    return res.status(404).json({ error: 'Product not found.' });
  }
  if (product.stock <= 0) {
    return res.status(400).json({ error: `${product.name} is currently out of stock.` });
  }

  const variantKey = selectedVariant || product.shade_or_size;
  const existing = db
    .prepare(
      'SELECT id, quantity FROM cart_items WHERE user_id = ? AND product_id = ? AND selected_variant = ?'
    )
    .get(req.user.id, productId, variantKey);

  const targetQty = Math.min(25, (existing?.quantity || 0) + quantity);
  if (targetQty > product.stock) {
    return res.status(400).json({
      error: `Only ${product.stock} unit(s) of ${product.name} available.`,
    });
  }

  if (existing) {
    db.prepare(
      "UPDATE cart_items SET quantity = ?, updated_at = datetime('now') WHERE id = ?"
    ).run(targetQty, existing.id);
  } else {
    db.prepare(
      'INSERT INTO cart_items (user_id, product_id, selected_variant, quantity) VALUES (?, ?, ?, ?)'
    ).run(req.user.id, productId, variantKey, targetQty);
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
      `SELECT ci.id, ci.product_id, p.stock, p.name
       FROM cart_items ci
       JOIN products p ON p.id = ci.product_id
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

  const clamped = Math.min(25, quantity);
  if (clamped > existing.stock) {
    return res.status(400).json({
      error: `Only ${existing.stock} unit(s) of ${existing.name} available.`,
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
    const qty = Number.parseInt(g?.quantity, 10);
    if (!Number.isFinite(productId) || !Number.isFinite(qty) || qty <= 0) {
      continue;
    }
    const product = findProduct.get(productId);
    if (!product || product.stock <= 0) continue;

    const variantKey = sanitizeText(
      g?.shadeOrSize || g?.selectedVariant || product.shade_or_size,
      100
    );
    const existing = db
      .prepare(
        'SELECT id, quantity FROM cart_items WHERE user_id = ? AND product_id = ? AND selected_variant = ?'
      )
      .get(req.user.id, productId, variantKey);

    const nextQty = Math.min(
      product.stock,
      25,
      (existing?.quantity || 0) + qty
    );
    if (existing) {
      db.prepare(
        "UPDATE cart_items SET quantity = ?, updated_at = datetime('now') WHERE id = ?"
      ).run(nextQty, existing.id);
    } else {
      db.prepare(
        'INSERT INTO cart_items (user_id, product_id, selected_variant, quantity) VALUES (?, ?, ?, ?)'
      ).run(req.user.id, productId, variantKey, nextQty);
    }
  }

  return res.json(getFormattedCart(db, req.user.id));
}

export function clearServerCart(req, res) {
  const db = getDb();
  db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(req.user.id);
  return res.json({ items: [], subtotal: 0, itemCount: 0 });
}
