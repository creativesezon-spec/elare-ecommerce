import { query, queryAll, queryOne, withTransaction } from '../config/db.js';
import { toIsoStringOrNull } from '../services/securityService.js';
import {
  applyDiscountToCents,
  centsToFixed,
  centsToNumber,
  computeDiscountPercent,
  parseMoneyNumber,
  parseNullableMoneyNumber,
  parseRatingNumber,
  toCents,
} from '../utils/money.js';

export async function listCategories(db, { includeInactive = false } = {}) {
  const where = includeInactive ? '' : 'WHERE is_active = TRUE';
  const rows = await queryAll(
    `SELECT id, slug, name, description, image_url, display_order, is_active
     FROM categories ${where}
     ORDER BY display_order ASC, id ASC`,
    [],
    db
  );
  return rows.map((c) => ({
    ...c,
    is_active: Boolean(c.is_active),
  }));
}

export async function listProducts(
  db,
  {
    category,
    search,
    featured,
    bestseller,
    newArrival,
    minPrice,
    maxPrice,
    collection,
    sort,
    includeUnpublished = false,
  } = {}
) {
  const clauses = [];
  const params = [];
  const addParam = (val) => {
    params.push(val);
    return `$${params.length}`;
  };

  if (!includeUnpublished) {
    clauses.push("p.status IN ('active', 'out_of_stock')");
    clauses.push('c.is_active = TRUE');
  }

  if (category && category !== 'all') {
    clauses.push(`p.category_slug = ${addParam(category)}`);
  }

  if (collection) {
    const colProducts = await queryAll(
      `SELECT cp.product_id
       FROM collection_products cp
       JOIN collections col ON col.id = cp.collection_id
       WHERE col.slug = $1 AND col.is_active = TRUE`,
      [collection],
      db
    );
    if (colProducts.length > 0) {
      const ids = colProducts.map((r) => Number(r.product_id));
      clauses.push(`p.id = ANY(${addParam(ids)}::int[])`);
    } else if (collection === 'rose-collection') {
      clauses.push('p.is_featured = TRUE');
    } else if (collection === 'everyday-elegance') {
      clauses.push("p.category_slug IN ('face-makeup', 'lip-products', 'eye-makeup')");
    } else if (collection === 'skincare-ritual') {
      clauses.push("p.category_slug IN ('skincare', 'beauty-essentials')");
    } else if (collection === 'beauty-edit') {
      clauses.push('(p.is_bestseller = TRUE OR p.is_new_arrival = TRUE)');
    }
  }

  if (search) {
    const q = `%${search.trim()}%`;
    const pRef = addParam(q);
    clauses.push(
      `(p.name ILIKE ${pRef} OR p.short_description ILIKE ${pRef} OR p.full_description ILIKE ${pRef} OR c.name ILIKE ${pRef} OR p.shade_or_size ILIKE ${pRef})`
    );
  }

  if (featured) {
    clauses.push('p.is_featured = TRUE');
  }
  if (bestseller) {
    clauses.push('p.is_bestseller = TRUE');
  }
  if (newArrival) {
    clauses.push('p.is_new_arrival = TRUE');
  }

  if (minPrice !== undefined && Number.isFinite(Number(minPrice))) {
    clauses.push(`p.price >= ${addParam(centsToFixed(toCents(minPrice)))}`);
  }

  if (maxPrice !== undefined && Number.isFinite(Number(maxPrice))) {
    clauses.push(`p.price <= ${addParam(centsToFixed(toCents(maxPrice)))}`);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';

  let orderSql = 'ORDER BY p.is_featured DESC, p.id ASC';
  if (sort === 'price-asc') orderSql = 'ORDER BY p.price ASC';
  else if (sort === 'price-desc') orderSql = 'ORDER BY p.price DESC';
  else if (sort === 'rating') orderSql = 'ORDER BY p.rating DESC, p.review_count DESC';
  else if (sort === 'newest') orderSql = 'ORDER BY p.is_new_arrival DESC, p.id DESC';
  else if (sort === 'relevance' && search) {
    const relRef = addParam(`%${search.trim()}%`);
    orderSql = `ORDER BY (CASE WHEN p.name ILIKE ${relRef} THEN 0 ELSE 1 END), p.is_featured DESC`;
  }

  const rows = await queryAll(
    `SELECT p.*, c.name AS category_name
     FROM products p
     JOIN categories c ON c.slug = p.category_slug
     ${whereSql}
     ${orderSql}`,
    params,
    db
  );

  const enriched = await attachImagesToProducts(db, rows.map(formatProductRow), {
    includeInactiveVariants: includeUnpublished,
  });
  return includeUnpublished ? enriched : applyActivePromotions(db, enriched);
}

export async function findProductBySlugOrId(
  db,
  slugOrId,
  { includeUnpublished = false } = {}
) {
  const isNumeric = /^\d+$/.test(String(slugOrId));
  const statusClause = includeUnpublished
    ? ''
    : "AND p.status IN ('active', 'out_of_stock') AND c.is_active = TRUE";

  const row = await queryOne(
    `SELECT p.*, c.name AS category_name
     FROM products p
     JOIN categories c ON c.slug = p.category_slug
     WHERE ${isNumeric ? 'p.id = $1' : 'p.slug = $1'} ${statusClause}`,
    [isNumeric ? Number(slugOrId) : String(slugOrId)],
    db
  );

  if (!row) return null;

  const reviews = await queryAll(
    `SELECT id, user_id, author_name, rating, title, comment, verified_purchase, moderation_status, created_at
     FROM reviews
     WHERE product_id = $1 AND moderation_status != 'hidden'
     ORDER BY id DESC`,
    [row.id],
    db
  );

  const withImages = await attachImagesToProducts(db, [formatProductRow(row)], {
    includeInactiveVariants: includeUnpublished,
  });
  const [enriched] = includeUnpublished
    ? withImages
    : await applyActivePromotions(db, withImages);

  return {
    ...enriched,
    reviews: reviews.map((r) => ({
      id: r.id,
      userId: r.user_id,
      authorName: r.author_name,
      rating: Number(r.rating),
      title: r.title,
      comment: r.comment,
      verifiedPurchase: Boolean(r.verified_purchase),
      moderationStatus: r.moderation_status || 'approved',
      createdAt: toIsoStringOrNull(r.created_at),
    })),
  };
}

export async function recalculateProductRating(db, productId) {
  const stats = await queryOne(
    `SELECT COUNT(*)::int AS count, COALESCE(ROUND(AVG(rating)::numeric, 1), 0) AS avg_rating
     FROM reviews
     WHERE product_id = $1 AND moderation_status != 'hidden'`,
    [productId],
    db
  );

  const avg = stats?.count > 0 ? parseRatingNumber(stats.avg_rating) : 0;
  await query(
    'UPDATE products SET rating = $1, review_count = $2 WHERE id = $3',
    [avg.toFixed(1), stats?.count || 0, productId],
    db
  );
}

export async function addProductReview(
  db,
  { productId, userId, authorName, rating, title, comment }
) {
  return withTransaction(
    async (client) => {
      const purchased = await queryOne(
        `SELECT 1 AS found FROM orders o
         JOIN order_items oi ON oi.order_id = o.id
         WHERE o.user_id = $1 AND oi.product_id = $2 AND o.status != 'Cancelled'
         LIMIT 1`,
        [userId, productId],
        client
      );

      await query(
        `INSERT INTO reviews (product_id, user_id, author_name, rating, title, comment, verified_purchase)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [productId, userId, authorName, rating, title, comment, Boolean(purchased)],
        client
      );

      await recalculateProductRating(client, productId);
    },
    { executor: db }
  );
}

export async function listUserReviews(db, userId) {
  const rows = await queryAll(
    `SELECT r.*, p.name AS product_name, p.slug AS product_slug, p.image_url AS product_image
     FROM reviews r
     JOIN products p ON p.id = r.product_id
     WHERE r.user_id = $1
     ORDER BY r.id DESC`,
    [userId],
    db
  );

  return rows.map((r) => ({
    id: r.id,
    productId: r.product_id,
    productName: r.product_name,
    productSlug: r.product_slug,
    productImage: r.product_image,
    authorName: r.author_name,
    rating: Number(r.rating),
    title: r.title,
    comment: r.comment,
    verifiedPurchase: Boolean(r.verified_purchase),
    createdAt: toIsoStringOrNull(r.created_at),
  }));
}

export async function updateUserReview(db, { reviewId, userId, rating, title, comment }) {
  return withTransaction(
    async (client) => {
      const existing = await queryOne(
        'SELECT id, product_id FROM reviews WHERE id = $1 AND user_id = $2 FOR UPDATE',
        [reviewId, userId],
        client
      );
      if (!existing) return null;

      await query(
        'UPDATE reviews SET rating = $1, title = $2, comment = $3 WHERE id = $4 AND user_id = $5',
        [rating, title, comment, reviewId, userId],
        client
      );

      await recalculateProductRating(client, existing.product_id);
      return existing;
    },
    { executor: db }
  );
}

export async function deleteUserReview(db, { reviewId, userId }) {
  return withTransaction(
    async (client) => {
      const existing = await queryOne(
        'SELECT id, product_id FROM reviews WHERE id = $1 AND user_id = $2 FOR UPDATE',
        [reviewId, userId],
        client
      );
      if (!existing) return false;

      await query(
        'DELETE FROM reviews WHERE id = $1 AND user_id = $2',
        [reviewId, userId],
        client
      );
      await recalculateProductRating(client, existing.product_id);
      return true;
    },
    { executor: db }
  );
}

export async function recordRecentlyViewed(db, userId, productId) {
  await query(
    `INSERT INTO recently_viewed (user_id, product_id, viewed_at)
     VALUES ($1, $2, NOW())
     ON CONFLICT (user_id, product_id) DO UPDATE SET viewed_at = NOW()`,
    [userId, productId],
    db
  );
}

export async function listRecentlyViewed(db, userId, limit = 8) {
  const rows = await queryAll(
    `SELECT p.*, c.name AS category_name
     FROM recently_viewed rv
     JOIN products p ON p.id = rv.product_id
     JOIN categories c ON c.slug = p.category_slug
     WHERE rv.user_id = $1
     ORDER BY rv.viewed_at DESC
     LIMIT $2`,
    [userId, limit],
    db
  );

  const enriched = await attachImagesToProducts(db, rows.map(formatProductRow));
  return applyActivePromotions(db, enriched);
}

export async function getRecommendedProducts(db, userId, limit = 4) {
  const interestRows = await queryAll(
    `SELECT p.category_slug, COUNT(*)::int AS weight
     FROM (
       SELECT product_id FROM wishlists WHERE user_id = $1
       UNION ALL
       SELECT product_id FROM recently_viewed WHERE user_id = $1
       UNION ALL
       SELECT oi.product_id
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       WHERE o.user_id = $1
     ) activity
     JOIN products p ON p.id = activity.product_id
     GROUP BY p.category_slug
     ORDER BY weight DESC`,
    [userId],
    db
  );

  if (interestRows.length === 0) {
    const curated = await queryAll(
      `SELECT p.*, c.name AS category_name
       FROM products p
       JOIN categories c ON c.slug = p.category_slug
       WHERE p.is_featured = TRUE AND p.status IN ('active', 'out_of_stock') AND c.is_active = TRUE
       ORDER BY p.id ASC
       LIMIT $1`,
      [limit],
      db
    );

    const enriched = await attachImagesToProducts(db, curated.map(formatProductRow));
    return {
      isPersonalized: false,
      products: await applyActivePromotions(db, enriched),
    };
  }

  const preferredSlugs = interestRows.map((r) => r.category_slug);
  const personalized = await queryAll(
    `SELECT p.*, c.name AS category_name
     FROM products p
     JOIN categories c ON c.slug = p.category_slug
     WHERE p.category_slug = ANY($1::text[])
       AND p.status IN ('active', 'out_of_stock')
       AND c.is_active = TRUE
     ORDER BY p.is_featured DESC, p.rating DESC
     LIMIT $2`,
    [preferredSlugs, limit],
    db
  );

  const enriched = await attachImagesToProducts(db, personalized.map(formatProductRow));
  return {
    isPersonalized: true,
    products: await applyActivePromotions(db, enriched),
  };
}

export async function resolveProductVariant(
  db,
  productId,
  { variantId = null, selectedVariant = '', allowInactive = false } = {}
) {
  const activeClause = allowInactive ? '' : 'AND is_active = TRUE';
  if (variantId) {
    const byId = await queryOne(
      `SELECT * FROM product_variants WHERE id = $1 AND product_id = $2 ${activeClause}`,
      [Number(variantId), productId],
      db
    );
    if (byId) return byId;
  }
  const cleanName = String(selectedVariant || '').trim();
  if (cleanName) {
    const byName = await queryOne(
      `SELECT * FROM product_variants
       WHERE product_id = $1 ${activeClause}
         AND (LOWER(variant_name) = LOWER($2) OR LOWER(shade_name) = LOWER($2) OR LOWER(sku) = LOWER($2))
       LIMIT 1`,
      [productId, cleanName],
      db
    );
    if (byName) return byName;
  }
  return null;
}

export async function syncProductAggregateStock(db, productId) {
  const activeVariants = await queryAll(
    'SELECT variant_name, stock, is_active FROM product_variants WHERE product_id = $1 ORDER BY sort_order ASC, id ASC',
    [productId],
    db
  );
  if (activeVariants.length === 0) return null;

  const enabled = activeVariants.filter((v) => v.is_active === true || v.is_active === 1);
  const totalStock = enabled.reduce((sum, v) => sum + Math.max(0, Number(v.stock || 0)), 0);
  const names = (enabled.length > 0 ? enabled : activeVariants).map((v) => v.variant_name);

  await query(
    `UPDATE products
     SET stock = $1,
         variations_json = $2,
         shade_or_size = COALESCE(NULLIF($3, ''), shade_or_size),
         status = CASE
           WHEN $1 <= 0 AND status = 'active' THEN 'out_of_stock'
           WHEN $1 > 0 AND status = 'out_of_stock' THEN 'active'
           ELSE status
         END,
         updated_at = NOW()
     WHERE id = $4`,
    [totalStock, JSON.stringify(names), names[0] || '', productId],
    db
  );

  return totalStock;
}

export async function attachImagesToProducts(
  db,
  products,
  { includeInactiveVariants = false } = {}
) {
  if (!Array.isArray(products) || products.length === 0) return products;

  const productIds = products.map((p) => Number(p.id)).filter(Number.isFinite);
  if (productIds.length === 0) return products;

  const allImages = await queryAll(
    `SELECT id, product_id, image_url, view_label, sort_order
     FROM product_images
     WHERE product_id = ANY($1::int[])
     ORDER BY product_id ASC, sort_order ASC`,
    [productIds],
    db
  );

  const grouped = new Map();
  for (const img of allImages) {
    if (!grouped.has(img.product_id)) grouped.set(img.product_id, []);
    grouped.get(img.product_id).push({
      id: img.id,
      url: img.image_url,
      viewLabel: img.view_label,
      sortOrder: img.sort_order,
    });
  }

  const variantWhere = includeInactiveVariants
    ? 'WHERE product_id = ANY($1::int[])'
    : 'WHERE product_id = ANY($1::int[]) AND is_active = TRUE';
  const allVariants = await queryAll(
    `SELECT * FROM product_variants ${variantWhere} ORDER BY product_id ASC, sort_order ASC, id ASC`,
    [productIds],
    db
  );

  const variantIds = allVariants.map((v) => Number(v.id)).filter(Number.isFinite);
  const allVariantImages =
    variantIds.length > 0
      ? await queryAll(
          `SELECT * FROM product_variant_images
           WHERE variant_id = ANY($1::int[])
           ORDER BY variant_id ASC, sort_order ASC, id ASC`,
          [variantIds],
          db
        )
      : [];

  const varImagesMap = new Map();
  for (const vi of allVariantImages) {
    if (!varImagesMap.has(vi.variant_id)) varImagesMap.set(vi.variant_id, []);
    varImagesMap.get(vi.variant_id).push({
      id: vi.id,
      variantId: vi.variant_id,
      url: vi.image_url,
      imageType: vi.image_type,
      altText: vi.alt_text,
      isPrimary: Boolean(vi.is_primary),
      sortOrder: vi.sort_order,
    });
  }

  const variantsByProd = new Map();
  for (const v of allVariants) {
    if (!variantsByProd.has(v.product_id)) variantsByProd.set(v.product_id, []);
    variantsByProd.get(v.product_id).push({
      id: v.id,
      productId: v.product_id,
      variantName: v.variant_name,
      shadeName: v.shade_name,
      shadeDescription: v.shade_description || '',
      sku: v.sku || '',
      swatchColor: v.swatch_color || '#B65D78',
      finishType: v.finish_type || '',
      price: parseNullableMoneyNumber(v.price),
      stock: Number(v.stock ?? 0),
      lowStockThreshold: Number(v.low_stock_threshold ?? 10),
      isActive: Boolean(v.is_active),
      sortOrder: Number(v.sort_order ?? 0),
      productImageUrl: v.product_image_url || '',
      swatchImageUrl: v.swatch_image_url || '',
      textureImageUrl: v.texture_image_url || '',
      applicationImageUrl: v.application_image_url || '',
      swatchPosX:
        v.swatch_pos_x !== null && v.swatch_pos_x !== undefined
          ? Number(v.swatch_pos_x)
          : null,
      swatchPosY:
        v.swatch_pos_y !== null && v.swatch_pos_y !== undefined
          ? Number(v.swatch_pos_y)
          : null,
      swatchAngle:
        v.swatch_angle !== null && v.swatch_angle !== undefined
          ? Number(v.swatch_angle)
          : -42,
      images: varImagesMap.get(v.id) || [],
    });
  }

  return products.map((prod) => {
    const rows = grouped.get(prod.id);
    const images =
      rows && rows.length > 0
        ? rows
        : [{ id: 0, url: prod.imageUrl, viewLabel: 'Front View', sortOrder: 0 }];
    const variants = (variantsByProd.get(prod.id) || []).map((v) => ({
      ...v,
      effectivePrice: v.price !== null ? v.price : prod.price,
      originalPrice: prod.originalPrice || null,
      discountPercent: prod.discountPercent || 0,
    }));
    return {
      ...prod,
      images,
      galleryUrls: images.map((i) => i.url),
      variants,
    };
  });
}

export async function fetchActivePromotions(db) {
  return queryAll(
    `SELECT id, name, discount_type, discount_value, scope_type, product_id, category_slug
     FROM promotions
     WHERE is_active = TRUE
       AND starts_at <= NOW()
       AND ends_at >= NOW()`,
    [],
    db
  );
}

export async function applyActivePromotions(db, products, { preloadedPromotions = null } = {}) {
  if (!Array.isArray(products) || products.length === 0) return products;

  const activePromos = Array.isArray(preloadedPromotions)
    ? preloadedPromotions
    : await fetchActivePromotions(db);

  if (activePromos.length === 0) return products;

  return products.map((prod) => {
    const baseCents = toCents(prod.price);
    let bestCents = baseCents;
    let appliedPromo = null;

    for (const promo of activePromos) {
      const matches =
        promo.scope_type === 'all' ||
        (promo.scope_type === 'product' && Number(promo.product_id) === Number(prod.id)) ||
        (promo.scope_type === 'category' && promo.category_slug === prod.categorySlug);
      if (!matches) continue;

      const candidateCents = applyDiscountToCents(
        baseCents,
        promo.discount_type,
        promo.discount_value
      );
      if (candidateCents < bestCents) {
        bestCents = candidateCents;
        appliedPromo = promo.name;
      }
    }

    if (!appliedPromo || bestCents >= baseCents) return prod;

    const existingOriginCents = prod.originalPrice ? toCents(prod.originalPrice) : 0;
    const listOriginCents =
      existingOriginCents > bestCents ? existingOriginCents : baseCents;
    const discountPct = computeDiscountPercent(listOriginCents, bestCents);

    const updatedVariants = Array.isArray(prod.variants)
      ? prod.variants.map((v) => {
          const vBaseCents = v.price !== null ? toCents(v.price) : baseCents;
          let vDiscountedCents = vBaseCents;
          for (const promo of activePromos) {
            const matches =
              promo.scope_type === 'all' ||
              (promo.scope_type === 'product' && Number(promo.product_id) === Number(prod.id)) ||
              (promo.scope_type === 'category' && promo.category_slug === prod.categorySlug);
            if (!matches) continue;
            const cand = applyDiscountToCents(
              vBaseCents,
              promo.discount_type,
              promo.discount_value
            );
            if (cand < vDiscountedCents) vDiscountedCents = cand;
          }
          const hasVarDiscount = vDiscountedCents < vBaseCents;
          return {
            ...v,
            effectivePrice: centsToNumber(vDiscountedCents),
            originalPrice: hasVarDiscount ? centsToNumber(vBaseCents) : null,
            discountPercent: hasVarDiscount
              ? computeDiscountPercent(vBaseCents, vDiscountedCents)
              : 0,
          };
        })
      : prod.variants;

    return {
      ...prod,
      price: centsToNumber(bestCents),
      originalPrice: centsToNumber(listOriginCents),
      discountPercent: Math.max(prod.discountPercent || 0, discountPct),
      activePromotionName: appliedPromo,
      variants: updatedVariants,
    };
  });
}

export function formatProductRow(row) {
  let gallery = [];
  let variations = [];
  try {
    gallery = JSON.parse(row.gallery_urls || '[]');
  } catch {
    gallery = [row.image_url];
  }
  try {
    variations = JSON.parse(row.variations_json || '[]');
  } catch {
    variations = [row.shade_or_size];
  }

  return {
    id: row.id,
    slug: row.slug,
    sku: row.sku || '',
    name: row.name,
    brand: row.brand || 'Elaré',
    productType: row.product_type || 'Cosmetics',
    categorySlug: row.category_slug,
    categoryName: row.category_name,
    shortDescription: row.short_description,
    fullDescription: row.full_description,
    ingredients: row.ingredients,
    howToUse: row.how_to_use,
    shadeOrSize: row.shade_or_size,
    variations: variations.length > 0 ? variations : [row.shade_or_size],
    price: parseMoneyNumber(row.price),
    originalPrice: parseNullableMoneyNumber(row.original_price),
    costPrice: parseMoneyNumber(row.cost_price ?? 0),
    discountPercent: Number(row.discount_percent || 0),
    rating: parseRatingNumber(row.rating),
    reviewCount: Number(row.review_count || 0),
    stock: Number(row.stock ?? 0),
    reservedStock: Number(row.reserved_stock ?? 0),
    lowStockThreshold: Number(row.low_stock_threshold ?? 10),
    status: row.status || (row.stock <= 0 ? 'out_of_stock' : 'active'),
    imageUrl: row.image_url,
    swatchCompositionImage: row.swatch_composition_image || '',
    galleryUrls: gallery,
    isFeatured: Boolean(row.is_featured),
    isBestseller: Boolean(row.is_bestseller),
    isNewArrival: Boolean(row.is_new_arrival),
    createdAt: toIsoStringOrNull(row.created_at),
    updatedAt: toIsoStringOrNull(row.updated_at || row.created_at),
  };
}
