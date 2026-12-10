import { getPool, query, queryAll, queryOne, withTransaction } from '../config/db.js';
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
  applyActivePromotions,
  attachImagesToProducts,
  deleteUserReview,
  getRecommendedProducts,
  listRecentlyViewed,
  listUserReviews,
  updateUserReview,
} from '../models/productModel.js';
import {
  hashPassword,
  toIsoStringOrNull,
  verifyPassword,
} from '../services/securityService.js';
import {
  isValidEmail,
  sanitizeText,
  validatePasswordStrength,
} from '../middleware/validation.js';
import {
  parseMoneyNumber,
  parseNullableMoneyNumber,
  parseRatingNumber,
} from '../utils/money.js';

export async function getWishlist(req, res) {
  const pool = getPool();
  const rows = await queryAll(
    `SELECT p.id, p.slug, p.name, p.category_slug, c.name AS category_name,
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
     WHERE w.user_id = $1
     ORDER BY w.id DESC`,
    [req.user.id],
    pool
  );

  const items = rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    name: r.name,
    categorySlug: r.category_slug,
    categoryName: r.category_name,
    shortDescription: r.short_description,
    price:
      r.pv_price !== null && r.pv_price !== undefined
        ? parseMoneyNumber(r.pv_price)
        : parseMoneyNumber(r.price),
    originalPrice: parseNullableMoneyNumber(r.original_price),
    discountPercent: Number(r.discount_percent || 0),
    rating: parseRatingNumber(r.rating),
    reviewCount: Number(r.review_count || 0),
    imageUrl: r.pv_image_url || r.image_url,
    shadeOrSize: r.pv_name || r.saved_variant || r.shade_or_size,
    savedVariantId: r.saved_variant_id || null,
    savedVariantName: r.pv_name || r.saved_variant || '',
    savedShadeName: r.pv_shade || '',
    savedSwatchColor: r.pv_swatch || '',
    savedVariantSku: r.pv_sku || '',
    stock: r.saved_variant_id ? Number(r.pv_stock ?? 0) : Number(r.product_stock ?? r.stock ?? 0),
  }));

  const withImages = await attachImagesToProducts(pool, items);
  return res.json({ items: await applyActivePromotions(pool, withImages) });
}

export async function toggleWishlist(req, res) {
  const pool = getPool();
  const productId = Number.parseInt(req.params.productId, 10);
  const variantIdInput = Number.parseInt(req.body?.variantId, 10) || null;
  const selectedVariantInput = sanitizeText(req.body?.selectedVariant || '', 100);
  if (!Number.isFinite(productId) || productId <= 0) {
    return res.status(400).json({ error: 'Invalid product ID.' });
  }

  const outcome = await withTransaction(
    async (client) => {
      const product = await queryOne(
        'SELECT id, shade_or_size FROM products WHERE id = $1',
        [productId],
        client
      );
      if (!product) {
        return { status: 404, body: { error: 'Product not found.' } };
      }

      let resolvedVariantId = variantIdInput;
      let resolvedVariantLabel = selectedVariantInput;
      if (variantIdInput || selectedVariantInput) {
        const pv = variantIdInput
          ? await queryOne(
              'SELECT id, variant_name FROM product_variants WHERE id = $1 AND product_id = $2',
              [variantIdInput, productId],
              client
            )
          : await queryOne(
              `SELECT id, variant_name FROM product_variants
               WHERE product_id = $1 AND (LOWER(variant_name) = LOWER($2) OR LOWER(shade_name) = LOWER($2))
               LIMIT 1`,
              [productId, selectedVariantInput],
              client
            );
        if (pv) {
          resolvedVariantId = pv.id;
          resolvedVariantLabel = pv.variant_name;
        }
      }

      const existing = await queryOne(
        'SELECT id, variant_id, selected_variant FROM wishlists WHERE user_id = $1 AND product_id = $2 FOR UPDATE',
        [req.user.id, productId],
        client
      );

      if (existing) {
        const changingShade =
          (resolvedVariantId && existing.variant_id !== resolvedVariantId) ||
          (resolvedVariantLabel && existing.selected_variant !== resolvedVariantLabel);
        if (changingShade && !req.body?.removeOnly) {
          await query(
            'UPDATE wishlists SET variant_id = $1, selected_variant = $2 WHERE id = $3',
            [resolvedVariantId || null, resolvedVariantLabel || product.shade_or_size, existing.id],
            client
          );
          return {
            status: 200,
            body: {
              wishlisted: true,
              message: `Updated wishlist shade to ${resolvedVariantLabel}.`,
            },
          };
        }
        await query('DELETE FROM wishlists WHERE id = $1', [existing.id], client);
        return {
          status: 200,
          body: { wishlisted: false, message: 'Removed from your wishlist.' },
        };
      }

      await query(
        'INSERT INTO wishlists (user_id, product_id, variant_id, selected_variant) VALUES ($1, $2, $3, $4)',
        [
          req.user.id,
          productId,
          resolvedVariantId || null,
          resolvedVariantLabel || product.shade_or_size,
        ],
        client
      );
      return {
        status: 201,
        body: { wishlisted: true, message: 'Saved to your wishlist.' },
      };
    },
    { executor: pool }
  );

  return res.status(outcome.status).json(outcome.body);
}

export async function updateProfile(req, res) {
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

  const pool = getPool();
  const updated = await updateUserProfile(pool, req.user.id, {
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

  const pool = getPool();
  const userAuth = await findUserAuthById(pool, req.user.id);
  const valid = await verifyPassword(currentPassword, userAuth?.password_hash);
  if (!valid) {
    return res.status(401).json({ error: 'Current password is incorrect.' });
  }

  const nextHash = await hashPassword(newPassword);
  await withTransaction(
    async (client) => {
      await updateUserPassword(client, req.user.id, nextHash);
      await createNotification(client, {
        userId: req.user.id,
        type: 'account',
        title: 'Password Updated',
        message: 'Your Elaré account password was successfully changed.',
        linkUrl: '/settings',
      });
    },
    { executor: pool }
  );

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

  const pool = getPool();
  const userAuth = await findUserAuthById(pool, req.user.id);
  const valid = await verifyPassword(password, userAuth?.password_hash);
  if (!valid) {
    return res.status(401).json({ error: 'Password verification failed.' });
  }

  const existing = await findUserByEmail(pool, newEmail);
  if (existing && existing.id !== req.user.id) {
    return res.status(409).json({ error: 'That email address is already in use.' });
  }

  const updated = await withTransaction(
    async (client) => {
      const saved = await updateUserEmail(client, req.user.id, newEmail);
      await createNotification(client, {
        userId: req.user.id,
        type: 'account',
        title: 'Email Address Updated',
        message: `Your Elaré login email has been updated to ${newEmail}.`,
        linkUrl: '/settings',
      });
      return saved;
    },
    { executor: pool }
  );

  return res.json({
    message: 'Email address updated successfully.',
    user: formatPublicUser(updated),
  });
}

// Recently Viewed & Recommendations
export async function getRecentlyViewed(req, res) {
  const pool = getPool();
  const products = await listRecentlyViewed(pool, req.user.id, 8);
  return res.json({ products });
}

export async function getRecommendations(req, res) {
  const pool = getPool();
  const result = await getRecommendedProducts(pool, req.user.id, 4);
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
    createdAt: toIsoStringOrNull(a.created_at),
  };
}

export async function getAddresses(req, res) {
  const pool = getPool();
  const rows = await queryAll(
    'SELECT * FROM addresses WHERE user_id = $1 ORDER BY is_default DESC, id DESC',
    [req.user.id],
    pool
  );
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

export async function addAddress(req, res) {
  const parsed = parseAddressInput(req.body);
  if (parsed.error) return res.status(400).json({ error: parsed.error });

  const pool = getPool();
  const created = await withTransaction(
    async (client) => {
      const countRow = await queryOne(
        'SELECT COUNT(*)::int AS count FROM addresses WHERE user_id = $1',
        [req.user.id],
        client
      );
      const shouldDefault = parsed.isDefault || (countRow?.count || 0) === 0;
      if (shouldDefault) {
        await query(
          'UPDATE addresses SET is_default = FALSE WHERE user_id = $1',
          [req.user.id],
          client
        );
      }

      return queryOne(
        `INSERT INTO addresses (
          user_id, label, recipient_name, phone, street_address, barangay,
          city, province, postal_code, country, is_default
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
        RETURNING *`,
        [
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
          shouldDefault,
        ],
        client
      );
    },
    { executor: pool }
  );

  return res.status(201).json({
    message: 'Address saved.',
    address: formatAddress(created),
  });
}

export async function updateAddress(req, res) {
  const id = Number.parseInt(req.params.id, 10);
  if (!Number.isFinite(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid address ID.' });
  }

  const parsed = parseAddressInput(req.body);
  if (parsed.error) return res.status(400).json({ error: parsed.error });

  const pool = getPool();
  const updated = await withTransaction(
    async (client) => {
      const existing = await queryOne(
        'SELECT id FROM addresses WHERE id = $1 AND user_id = $2 FOR UPDATE',
        [id, req.user.id],
        client
      );
      if (!existing) return null;

      if (parsed.isDefault) {
        await query(
          'UPDATE addresses SET is_default = FALSE WHERE user_id = $1',
          [req.user.id],
          client
        );
      }

      return queryOne(
        `UPDATE addresses
         SET label = $1, recipient_name = $2, phone = $3, street_address = $4,
             barangay = $5, city = $6, province = $7, postal_code = $8, country = $9,
             is_default = CASE WHEN $10 = TRUE THEN TRUE ELSE is_default END
         WHERE id = $11 AND user_id = $12
         RETURNING *`,
        [
          parsed.label,
          parsed.recipientName,
          parsed.phone,
          parsed.streetAddress,
          parsed.barangay,
          parsed.city,
          parsed.province,
          parsed.postalCode,
          parsed.country,
          parsed.isDefault,
          id,
          req.user.id,
        ],
        client
      );
    },
    { executor: pool }
  );

  if (!updated) {
    return res.status(404).json({ error: 'Address not found.' });
  }

  return res.json({
    message: 'Address updated.',
    address: formatAddress(updated),
  });
}

export async function deleteAddress(req, res) {
  const id = Number.parseInt(req.params.id, 10);
  if (!Number.isFinite(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid address ID.' });
  }
  const pool = getPool();

  const found = await withTransaction(
    async (client) => {
      const row = await queryOne(
        'SELECT id, is_default FROM addresses WHERE id = $1 AND user_id = $2 FOR UPDATE',
        [id, req.user.id],
        client
      );
      if (!row) return false;

      await query(
        'DELETE FROM addresses WHERE id = $1 AND user_id = $2',
        [id, req.user.id],
        client
      );

      if (row.is_default) {
        const nextRow = await queryOne(
          'SELECT id FROM addresses WHERE user_id = $1 ORDER BY id DESC LIMIT 1',
          [req.user.id],
          client
        );
        if (nextRow) {
          await query(
            'UPDATE addresses SET is_default = TRUE WHERE id = $1',
            [nextRow.id],
            client
          );
        }
      }
      return true;
    },
    { executor: pool }
  );

  if (!found) {
    return res.status(404).json({ error: 'Address not found.' });
  }

  return res.json({ message: 'Address removed.' });
}

export async function setDefaultAddress(req, res) {
  const id = Number.parseInt(req.params.id, 10);
  if (!Number.isFinite(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid address ID.' });
  }
  const pool = getPool();

  const found = await withTransaction(
    async (client) => {
      const row = await queryOne(
        'SELECT id FROM addresses WHERE id = $1 AND user_id = $2 FOR UPDATE',
        [id, req.user.id],
        client
      );
      if (!row) return false;

      await query(
        'UPDATE addresses SET is_default = FALSE WHERE user_id = $1',
        [req.user.id],
        client
      );
      await query(
        'UPDATE addresses SET is_default = TRUE WHERE id = $1 AND user_id = $2',
        [id, req.user.id],
        client
      );
      return true;
    },
    { executor: pool }
  );

  if (!found) {
    return res.status(404).json({ error: 'Address not found.' });
  }

  return res.json({ message: 'Default shipping address updated.' });
}

// My Reviews
export async function getMyReviews(req, res) {
  const pool = getPool();
  const reviews = await listUserReviews(pool, req.user.id);
  return res.json({ reviews });
}

export async function editMyReview(req, res) {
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

  const pool = getPool();
  const updated = await updateUserReview(pool, {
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

export async function removeMyReview(req, res) {
  const reviewId = Number.parseInt(req.params.reviewId, 10);
  if (!Number.isFinite(reviewId) || reviewId <= 0) {
    return res.status(400).json({ error: 'Invalid review ID.' });
  }

  const pool = getPool();
  const removed = await deleteUserReview(pool, { reviewId, userId: req.user.id });
  if (!removed) {
    return res.status(404).json({ error: 'Review not found.' });
  }
  return res.json({ message: 'Your review has been deleted.' });
}

// Notifications
export async function getNotifications(req, res) {
  const pool = getPool();
  const rows = await queryAll(
    'SELECT * FROM notifications WHERE user_id = $1 ORDER BY id DESC LIMIT 40',
    [req.user.id],
    pool
  );

  const notifications = rows.map((n) => ({
    id: n.id,
    type: n.type,
    title: n.title,
    message: n.message,
    linkUrl: n.link_url,
    isRead: Boolean(n.is_read),
    createdAt: toIsoStringOrNull(n.created_at),
  }));

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  return res.json({ notifications, unreadCount });
}

export async function markNotificationRead(req, res) {
  const id = Number.parseInt(req.params.id, 10);
  if (!Number.isFinite(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid notification ID.' });
  }
  const pool = getPool();
  await query(
    'UPDATE notifications SET is_read = TRUE WHERE id = $1 AND user_id = $2',
    [id, req.user.id],
    pool
  );
  return res.json({ success: true });
}

export async function markAllNotificationsRead(req, res) {
  const pool = getPool();
  await query(
    'UPDATE notifications SET is_read = TRUE WHERE user_id = $1',
    [req.user.id],
    pool
  );
  return res.json({ success: true });
}

export async function deleteNotification(req, res) {
  const id = Number.parseInt(req.params.id, 10);
  if (!Number.isFinite(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid notification ID.' });
  }
  const pool = getPool();
  await query(
    'DELETE FROM notifications WHERE id = $1 AND user_id = $2',
    [id, req.user.id],
    pool
  );
  return res.json({ success: true });
}

export async function subscribeNewsletter(req, res) {
  const email = sanitizeText(req.body?.email, 160).toLowerCase();
  if (!isValidEmail(email)) {
    return res
      .status(400)
      .json({ error: 'Please enter a valid email address.' });
  }

  const pool = getPool();
  await query(
    'INSERT INTO newsletter_subscribers (email) VALUES ($1) ON CONFLICT (email) DO NOTHING',
    [email],
    pool
  );

  return res.status(201).json({
    message:
      'Welcome to the Elaré Circle. You are subscribed for early beauty releases.',
  });
}

export async function submitContactMessage(req, res) {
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

  const pool = getPool();
  const ticketNumber = await withTransaction(
    async (client) => {
      const ins = await queryOne(
        'INSERT INTO contact_messages (name, email, category, subject, message) VALUES ($1, $2, $3, $4, $5) RETURNING id',
        [name, email, category, subject, message],
        client
      );
      const tkt = `TKT-${String(ins.id).padStart(5, '0')}`;
      await query(
        'UPDATE contact_messages SET ticket_number = $1 WHERE id = $2',
        [tkt, ins.id],
        client
      );
      await createAdminNotification(client, {
        category: 'support',
        severity: 'info',
        title: `New Support Inquiry ${tkt}`,
        message: `${name} (${category}): ${subject}`,
        linkUrl: '/admin/support',
        targetRole: 'support_staff',
      });
      return tkt;
    },
    { executor: pool }
  );

  return res.status(201).json({
    ticketNumber,
    message: 'Thank you for reaching out. Our Elaré concierge has received your note.',
  });
}
