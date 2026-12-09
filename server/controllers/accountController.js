import { getDb } from '../config/db.js';
import {
  createNotification,
  findUserAuthById,
  findUserByEmail,
  formatPublicUser,
  updateUserEmail,
  updateUserPassword,
  updateUserProfile,
} from '../models/userModel.js';
import { createAdminNotification } from '../models/auditModel.js';
import {
  attachImagesToProducts,
  deleteUserReview,
  getRecommendedProducts,
  listRecentlyViewed,
  listUserReviews,
  updateUserReview,
} from '../models/productModel.js';
import {
  hashPassword,
  verifyPassword,
} from '../services/securityService.js';
import {
  isValidEmail,
  sanitizeText,
  validatePasswordStrength,
} from '../middleware/validation.js';

export function getWishlist(req, res) {
  const db = getDb();
  const rows = db
    .prepare(`
      SELECT p.id, p.slug, p.name, p.category_slug, c.name AS category_name,
             p.short_description, p.price, p.original_price, p.discount_percent,
             p.rating, p.review_count, p.image_url, p.shade_or_size, p.stock,
             w.variant_id AS saved_variant_id, w.selected_variant AS saved_variant,
             pv.variant_name AS pv_name, pv.shade_name AS pv_shade, pv.sku AS pv_sku,
             pv.swatch_color AS pv_swatch, pv.price AS pv_price, pv.stock AS pv_stock,
             pv.product_image_url AS pv_image_url
      FROM wishlists w
      JOIN products p ON p.id = w.product_id
      JOIN categories c ON c.slug = p.category_slug
      LEFT JOIN product_variants pv ON pv.id = w.variant_id
      WHERE w.user_id = ?
      ORDER BY w.id DESC
    `)
    .all(req.user.id);

  const items = rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    name: r.name,
    categorySlug: r.category_slug,
    categoryName: r.category_name,
    shortDescription: r.short_description,
    price: r.pv_price !== null && r.pv_price !== undefined ? Number(r.pv_price) : r.price,
    originalPrice: r.original_price,
    discountPercent: r.discount_percent,
    rating: r.rating,
    reviewCount: r.review_count,
    imageUrl: r.pv_image_url || r.image_url,
    shadeOrSize: r.pv_name || r.saved_variant || r.shade_or_size,
    savedVariantId: r.saved_variant_id || null,
    savedVariantName: r.pv_name || r.saved_variant || '',
    savedShadeName: r.pv_shade || '',
    savedSwatchColor: r.pv_swatch || '',
    savedVariantSku: r.pv_sku || '',
    stock: r.saved_variant_id ? Number(r.pv_stock ?? 0) : r.stock,
  }));

  return res.json({ items: attachImagesToProducts(db, items) });
}

export function toggleWishlist(req, res) {
  const db = getDb();
  const productId = Number.parseInt(req.params.productId, 10);
  const variantIdInput = Number.parseInt(req.body?.variantId, 10) || null;
  const selectedVariantInput = sanitizeText(req.body?.selectedVariant || '', 100);
  if (!Number.isFinite(productId) || productId <= 0) {
    return res.status(400).json({ error: 'Invalid product ID.' });
  }

  const product = db
    .prepare('SELECT id, shade_or_size FROM products WHERE id = ?')
    .get(productId);
  if (!product) {
    return res.status(404).json({ error: 'Product not found.' });
  }

  let resolvedVariantId = variantIdInput;
  let resolvedVariantLabel = selectedVariantInput;
  if (variantIdInput || selectedVariantInput) {
    const pv = db
      .prepare(
        variantIdInput
          ? 'SELECT id, variant_name FROM product_variants WHERE id = ? AND product_id = ?'
          : 'SELECT id, variant_name FROM product_variants WHERE product_id = ? AND (LOWER(variant_name) = LOWER(?) OR LOWER(shade_name) = LOWER(?)) LIMIT 1'
      )
      .get(...(variantIdInput ? [variantIdInput, productId] : [productId, selectedVariantInput, selectedVariantInput]));
    if (pv) {
      resolvedVariantId = pv.id;
      resolvedVariantLabel = pv.variant_name;
    }
  }

  const existing = db
    .prepare('SELECT id, variant_id, selected_variant FROM wishlists WHERE user_id = ? AND product_id = ?')
    .get(req.user.id, productId);

  if (existing) {
    const changingShade =
      (resolvedVariantId && existing.variant_id !== resolvedVariantId) ||
      (resolvedVariantLabel && existing.selected_variant !== resolvedVariantLabel);
    if (changingShade && !req.body?.removeOnly) {
      db.prepare('UPDATE wishlists SET variant_id = ?, selected_variant = ? WHERE id = ?').run(
        resolvedVariantId || null,
        resolvedVariantLabel || product.shade_or_size,
        existing.id
      );
      return res.json({
        wishlisted: true,
        message: `Updated wishlist shade to ${resolvedVariantLabel}.`,
      });
    }
    db.prepare('DELETE FROM wishlists WHERE id = ?').run(existing.id);
    return res.json({ wishlisted: false, message: 'Removed from your wishlist.' });
  }

  db.prepare(
    'INSERT INTO wishlists (user_id, product_id, variant_id, selected_variant) VALUES (?, ?, ?, ?)'
  ).run(
    req.user.id,
    productId,
    resolvedVariantId || null,
    resolvedVariantLabel || product.shade_or_size
  );
  return res.status(201).json({ wishlisted: true, message: 'Saved to your wishlist.' });
}

export function updateProfile(req, res) {
  const fullName =
    req.body?.fullName !== undefined
      ? sanitizeText(req.body.fullName, 100)
      : undefined;
  const phone =
    req.body?.phone !== undefined ? sanitizeText(req.body.phone, 40) : undefined;
  const notifyOrders =
    req.body?.notifyOrders !== undefined ? Boolean(req.body.notifyOrders) : undefined;
  const notifyPromos =
    req.body?.notifyPromos !== undefined ? Boolean(req.body.notifyPromos) : undefined;

  if (fullName !== undefined && fullName.length < 2) {
    return res
      .status(400)
      .json({ error: 'Full name must be at least 2 characters.' });
  }

  const db = getDb();
  const updated = updateUserProfile(db, req.user.id, {
    fullName,
    phone,
    notifyOrders,
    notifyPromos,
  });

  return res.json({
    message: 'Profile settings updated.',
    user: formatPublicUser(updated),
  });
}

export async function changePassword(req, res) {
  const currentPassword = req.body?.currentPassword;
  const newPassword = req.body?.newPassword;
  const confirmPassword = req.body?.confirmPassword;

  if (typeof currentPassword !== 'string' || !currentPassword) {
    return res.status(400).json({ error: 'Current password is required.' });
  }

  const pwError = validatePasswordStrength(newPassword);
  if (pwError) {
    return res.status(400).json({ error: pwError });
  }

  if (newPassword !== confirmPassword) {
    return res.status(400).json({ error: 'New passwords do not match.' });
  }

  const db = getDb();
  const userAuth = findUserAuthById(db, req.user.id);
  const valid = await verifyPassword(currentPassword, userAuth?.password_hash);
  if (!valid) {
    return res.status(401).json({ error: 'Current password is incorrect.' });
  }

  const nextHash = await hashPassword(newPassword);
  updateUserPassword(db, req.user.id, nextHash);

  createNotification(db, {
    userId: req.user.id,
    type: 'account',
    title: 'Password Updated',
    message: 'Your Elaré account password was successfully changed.',
    linkUrl: '/settings',
  });

  return res.json({ message: 'Your password has been updated.' });
}

export async function changeEmail(req, res) {
  const password = req.body?.password;
  const newEmail = sanitizeText(req.body?.newEmail, 160).toLowerCase();

  if (!isValidEmail(newEmail)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }
  if (typeof password !== 'string' || !password) {
    return res
      .status(400)
      .json({ error: 'Please enter your password to confirm email change.' });
  }

  const db = getDb();
  const userAuth = findUserAuthById(db, req.user.id);
  const valid = await verifyPassword(password, userAuth?.password_hash);
  if (!valid) {
    return res.status(401).json({ error: 'Password verification failed.' });
  }

  const existing = findUserByEmail(db, newEmail);
  if (existing && existing.id !== req.user.id) {
    return res.status(409).json({ error: 'That email address is already in use.' });
  }

  const updated = updateUserEmail(db, req.user.id, newEmail);
  createNotification(db, {
    userId: req.user.id,
    type: 'account',
    title: 'Email Address Updated',
    message: `Your Elaré login email has been updated to ${newEmail}.`,
    linkUrl: '/settings',
  });

  return res.json({
    message: 'Email address updated successfully.',
    user: formatPublicUser(updated),
  });
}

// Recently Viewed & Recommendations
export function getRecentlyViewed(req, res) {
  const db = getDb();
  const products = listRecentlyViewed(db, req.user.id, 8);
  return res.json({ products });
}

export function getRecommendations(req, res) {
  const db = getDb();
  const result = getRecommendedProducts(db, req.user.id, 4);
  return res.json(result);
}

// Addresses CRUD
function formatAddress(a) {
  return {
    id: a.id,
    label: a.label,
    recipientName: a.recipient_name,
    phone: a.phone,
    streetAddress: a.street_address,
    barangay: a.barangay,
    city: a.city,
    province: a.province,
    postalCode: a.postal_code,
    country: a.country,
    isDefault: Boolean(a.is_default),
    createdAt: a.created_at,
  };
}

export function getAddresses(req, res) {
  const db = getDb();
  const rows = db
    .prepare(
      'SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id DESC'
    )
    .all(req.user.id);
  return res.json({ addresses: rows.map(formatAddress) });
}

function parseAddressInput(body) {
  const label = sanitizeText(body?.label || 'Home', 40);
  const recipientName = sanitizeText(body?.recipientName, 120);
  const phone = sanitizeText(body?.phone, 40);
  const streetAddress = sanitizeText(body?.streetAddress, 240);
  const barangay = sanitizeText(body?.barangay || '', 120);
  const city = sanitizeText(body?.city, 100);
  const province = sanitizeText(body?.province || '', 100);
  const postalCode = sanitizeText(body?.postalCode, 30);
  const country = sanitizeText(body?.country, 80);
  const isDefault = Boolean(body?.isDefault);

  if (
    recipientName.length < 2 ||
    phone.length < 5 ||
    streetAddress.length < 4 ||
    city.length < 2 ||
    postalCode.length < 2 ||
    country.length < 2
  ) {
    return { error: 'Please complete all required address fields.' };
  }

  return {
    label,
    recipientName,
    phone,
    streetAddress,
    barangay,
    city,
    province,
    postalCode,
    country,
    isDefault,
  };
}

export function addAddress(req, res) {
  const parsed = parseAddressInput(req.body);
  if (parsed.error) return res.status(400).json({ error: parsed.error });

  const db = getDb();
  const existingCount = db
    .prepare('SELECT COUNT(*) AS count FROM addresses WHERE user_id = ?')
    .get(req.user.id).count;

  const shouldDefault = parsed.isDefault || existingCount === 0;
  if (shouldDefault) {
    db.prepare('UPDATE addresses SET is_default = 0 WHERE user_id = ?').run(
      req.user.id
    );
  }

  const resInsert = db
    .prepare(`
      INSERT INTO addresses (
        user_id, label, recipient_name, phone, street_address, barangay,
        city, province, postal_code, country, is_default
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      req.user.id,
      parsed.label,
      parsed.recipientName,
      parsed.phone,
      parsed.streetAddress,
      parsed.barangay,
      parsed.city,
      parsed.province,
      parsed.postalCode,
      parsed.country,
      shouldDefault ? 1 : 0
    );

  const created = db
    .prepare('SELECT * FROM addresses WHERE id = ?')
    .get(resInsert.lastInsertRowid);
  return res.status(201).json({
    message: 'Address saved.',
    address: formatAddress(created),
  });
}

export function updateAddress(req, res) {
  const id = Number.parseInt(req.params.id, 10);
  if (!Number.isFinite(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid address ID.' });
  }

  const parsed = parseAddressInput(req.body);
  if (parsed.error) return res.status(400).json({ error: parsed.error });

  const db = getDb();
  const existing = db
    .prepare('SELECT id FROM addresses WHERE id = ? AND user_id = ?')
    .get(id, req.user.id);
  if (!existing) {
    return res.status(404).json({ error: 'Address not found.' });
  }

  if (parsed.isDefault) {
    db.prepare('UPDATE addresses SET is_default = 0 WHERE user_id = ?').run(
      req.user.id
    );
  }

  db.prepare(`
    UPDATE addresses
    SET label = ?, recipient_name = ?, phone = ?, street_address = ?,
        barangay = ?, city = ?, province = ?, postal_code = ?, country = ?,
        is_default = CASE WHEN ? = 1 THEN 1 ELSE is_default END
    WHERE id = ? AND user_id = ?
  `).run(
    parsed.label,
    parsed.recipientName,
    parsed.phone,
    parsed.streetAddress,
    parsed.barangay,
    parsed.city,
    parsed.province,
    parsed.postalCode,
    parsed.country,
    parsed.isDefault ? 1 : 0,
    id,
    req.user.id
  );

  const updated = db.prepare('SELECT * FROM addresses WHERE id = ?').get(id);
  return res.json({
    message: 'Address updated.',
    address: formatAddress(updated),
  });
}

export function deleteAddress(req, res) {
  const id = Number.parseInt(req.params.id, 10);
  if (!Number.isFinite(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid address ID.' });
  }
  const db = getDb();
  const row = db
    .prepare('SELECT id, is_default FROM addresses WHERE id = ? AND user_id = ?')
    .get(id, req.user.id);
  if (!row) {
    return res.status(404).json({ error: 'Address not found.' });
  }

  db.prepare('DELETE FROM addresses WHERE id = ? AND user_id = ?').run(
    id,
    req.user.id
  );

  if (row.is_default) {
    const nextRow = db
      .prepare('SELECT id FROM addresses WHERE user_id = ? ORDER BY id DESC LIMIT 1')
      .get(req.user.id);
    if (nextRow) {
      db.prepare('UPDATE addresses SET is_default = 1 WHERE id = ?').run(nextRow.id);
    }
  }

  return res.json({ message: 'Address removed.' });
}

export function setDefaultAddress(req, res) {
  const id = Number.parseInt(req.params.id, 10);
  if (!Number.isFinite(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid address ID.' });
  }
  const db = getDb();
  const row = db
    .prepare('SELECT id FROM addresses WHERE id = ? AND user_id = ?')
    .get(id, req.user.id);
  if (!row) {
    return res.status(404).json({ error: 'Address not found.' });
  }

  db.prepare('UPDATE addresses SET is_default = 0 WHERE user_id = ?').run(
    req.user.id
  );
  db.prepare('UPDATE addresses SET is_default = 1 WHERE id = ? AND user_id = ?').run(
    id,
    req.user.id
  );

  return res.json({ message: 'Default shipping address updated.' });
}

// My Reviews
export function getMyReviews(req, res) {
  const db = getDb();
  const reviews = listUserReviews(db, req.user.id);
  return res.json({ reviews });
}

export function editMyReview(req, res) {
  const reviewId = Number.parseInt(req.params.reviewId, 10);
  const rating = Number.parseInt(req.body?.rating, 10);
  const title = sanitizeText(req.body?.title, 100);
  const comment = sanitizeText(req.body?.comment, 800);

  if (!Number.isFinite(reviewId) || reviewId <= 0) {
    return res.status(400).json({ error: 'Invalid review ID.' });
  }
  if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
    return res.status(400).json({ error: 'Rating must be between 1 and 5.' });
  }
  if (title.length < 2 || comment.length < 5) {
    return res.status(400).json({ error: 'Please provide a title and comment.' });
  }

  const db = getDb();
  const updated = updateUserReview(db, {
    reviewId,
    userId: req.user.id,
    rating,
    title,
    comment,
  });

  if (!updated) {
    return res.status(404).json({ error: 'Review not found.' });
  }
  return res.json({ message: 'Your review has been updated.' });
}

export function removeMyReview(req, res) {
  const reviewId = Number.parseInt(req.params.reviewId, 10);
  if (!Number.isFinite(reviewId) || reviewId <= 0) {
    return res.status(400).json({ error: 'Invalid review ID.' });
  }

  const db = getDb();
  const removed = deleteUserReview(db, { reviewId, userId: req.user.id });
  if (!removed) {
    return res.status(404).json({ error: 'Review not found.' });
  }
  return res.json({ message: 'Your review has been deleted.' });
}

// Notifications
export function getNotifications(req, res) {
  const db = getDb();
  const rows = db
    .prepare(
      'SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 40'
    )
    .all(req.user.id);

  const notifications = rows.map((n) => ({
    id: n.id,
    type: n.type,
    title: n.title,
    message: n.message,
    linkUrl: n.link_url,
    isRead: Boolean(n.is_read),
    createdAt: n.created_at,
  }));

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  return res.json({ notifications, unreadCount });
}

export function markNotificationRead(req, res) {
  const id = Number.parseInt(req.params.id, 10);
  if (!Number.isFinite(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid notification ID.' });
  }
  const db = getDb();
  db.prepare(
    'UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?'
  ).run(id, req.user.id);
  return res.json({ success: true });
}

export function markAllNotificationsRead(req, res) {
  const db = getDb();
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(
    req.user.id
  );
  return res.json({ success: true });
}

export function deleteNotification(req, res) {
  const id = Number.parseInt(req.params.id, 10);
  if (!Number.isFinite(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid notification ID.' });
  }
  const db = getDb();
  db.prepare('DELETE FROM notifications WHERE id = ? AND user_id = ?').run(
    id,
    req.user.id
  );
  return res.json({ success: true });
}

export function subscribeNewsletter(req, res) {
  const email = sanitizeText(req.body?.email, 160).toLowerCase();
  if (!isValidEmail(email)) {
    return res
      .status(400)
      .json({ error: 'Please enter a valid email address.' });
  }

  const db = getDb();
  db.prepare(
    'INSERT OR IGNORE INTO newsletter_subscribers (email) VALUES (?)'
  ).run(email);

  return res.status(201).json({
    message:
      'Welcome to the Elaré Circle. You are subscribed for early beauty releases.',
  });
}

export function submitContactMessage(req, res) {
  const name = sanitizeText(req.body?.name, 100);
  const email = sanitizeText(req.body?.email, 160).toLowerCase();
  const category = sanitizeText(req.body?.category || 'General Inquiry', 60);
  const subject = sanitizeText(req.body?.subject, 140);
  const message = sanitizeText(req.body?.message, 1500);

  if (
    name.length < 2 ||
    !isValidEmail(email) ||
    subject.length < 3 ||
    message.length < 10
  ) {
    return res.status(400).json({
      error: 'Please complete your name, valid email, subject, and message.',
    });
  }

  const db = getDb();
  const ins = db
    .prepare(
      'INSERT INTO contact_messages (name, email, category, subject, message) VALUES (?, ?, ?, ?, ?)'
    )
    .run(name, email, category, subject, message);

  const ticketNumber = `TKT-${String(ins.lastInsertRowid).padStart(5, '0')}`;
  db.prepare('UPDATE contact_messages SET ticket_number = ? WHERE id = ?').run(
    ticketNumber,
    ins.lastInsertRowid
  );

  createAdminNotification(db, {
    category: 'support',
    severity: 'info',
    title: `New Support Inquiry ${ticketNumber}`,
    message: `${name} (${category}): ${subject}`,
    linkUrl: '/admin/support',
    targetRole: 'support_staff',
  });

  return res.status(201).json({
    ticketNumber,
    message: 'Thank you for reaching out. Our Elaré concierge has received your note.',
  });
}
