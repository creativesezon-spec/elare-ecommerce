export function listCategories(db, { includeInactive = false } = {}) {
  const where = includeInactive ? '' : 'WHERE is_active = 1';
  return db
    .prepare(
      `SELECT id, slug, name, description, image_url, display_order, is_active FROM categories ${where} ORDER BY display_order ASC`
    )
    .all();
}

export function listProducts(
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

  if (!includeUnpublished) {
    clauses.push("p.status IN ('active', 'out_of_stock')");
    clauses.push('c.is_active = 1');
  }

  if (category && category !== 'all') {
    clauses.push('p.category_slug = ?');
    params.push(category);
  }

  if (collection) {
    const colProducts = db
      .prepare(`
        SELECT cp.product_id
        FROM collection_products cp
        JOIN collections col ON col.id = cp.collection_id
        WHERE col.slug = ? AND col.is_active = 1
      `)
      .all(collection);
    if (colProducts.length > 0) {
      const ids = colProducts.map((r) => r.product_id);
      clauses.push(`p.id IN (${ids.map(() => '?').join(',')})`);
      params.push(...ids);
    } else if (collection === 'rose-collection') {
      clauses.push('p.is_featured = 1');
    } else if (collection === 'everyday-elegance') {
      clauses.push("p.category_slug IN ('face-makeup', 'lip-products', 'eye-makeup')");
    } else if (collection === 'skincare-ritual') {
      clauses.push("p.category_slug IN ('skincare', 'beauty-essentials')");
    } else if (collection === 'beauty-edit') {
      clauses.push('(p.is_bestseller = 1 OR p.is_new_arrival = 1)');
    }
  }

  if (search) {
    const q = `%${search.trim()}%`;
    clauses.push(
      '(p.name LIKE ? OR p.short_description LIKE ? OR p.full_description LIKE ? OR c.name LIKE ? OR p.shade_or_size LIKE ?)'
    );
    params.push(q, q, q, q, q);
  }

  if (featured) {
    clauses.push('p.is_featured = 1');
  }
  if (bestseller) {
    clauses.push('p.is_bestseller = 1');
  }
  if (newArrival) {
    clauses.push('p.is_new_arrival = 1');
  }

  if (minPrice !== undefined && Number.isFinite(Number(minPrice))) {
    clauses.push('p.price >= ?');
    params.push(Number(minPrice));
  }

  if (maxPrice !== undefined && Number.isFinite(Number(maxPrice))) {
    clauses.push('p.price <= ?');
    params.push(Number(maxPrice));
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';

  let orderSql = 'ORDER BY p.is_featured DESC, p.id ASC';
  if (sort === 'price-asc') orderSql = 'ORDER BY p.price ASC';
  else if (sort === 'price-desc') orderSql = 'ORDER BY p.price DESC';
  else if (sort === 'rating') orderSql = 'ORDER BY p.rating DESC, p.review_count DESC';
  else if (sort === 'newest') orderSql = 'ORDER BY p.is_new_arrival DESC, p.id DESC';
  else if (sort === 'relevance' && search) {
    orderSql = 'ORDER BY (CASE WHEN p.name LIKE ? THEN 0 ELSE 1 END), p.is_featured DESC';
    params.push(`%${search.trim()}%`);
  }

  const rows = db
    .prepare(`
      SELECT p.*, c.name AS category_name
      FROM products p
      JOIN categories c ON c.slug = p.category_slug
      ${whereSql}
      ${orderSql}
    `)
    .all(...params);

  const enriched = attachImagesToProducts(db, rows.map(formatProductRow), {
    includeInactiveVariants: includeUnpublished,
  });
  return includeUnpublished ? enriched : applyActivePromotions(db, enriched);
}

export function findProductBySlugOrId(db, slugOrId, { includeUnpublished = false } = {}) {
  const isNumeric = /^\d+$/.test(String(slugOrId));
  const statusClause = includeUnpublished ? '' : "AND p.status IN ('active', 'out_of_stock') AND c.is_active = 1";
  const row = db
    .prepare(`
      SELECT p.*, c.name AS category_name
      FROM products p
      JOIN categories c ON c.slug = p.category_slug
      WHERE ${isNumeric ? 'p.id = ?' : 'p.slug = ?'} ${statusClause}
    `)
    .get(isNumeric ? Number(slugOrId) : String(slugOrId));

  if (!row) return null;

  const reviews = db
    .prepare(`
      SELECT id, user_id, author_name, rating, title, comment, verified_purchase, moderation_status, created_at
      FROM reviews
      WHERE product_id = ? AND moderation_status != 'hidden'
      ORDER BY id DESC
    `)
    .all(row.id);

  const withImages = attachImagesToProducts(db, [formatProductRow(row)], {
    includeInactiveVariants: includeUnpublished,
  });
  const [enriched] = includeUnpublished ? withImages : applyActivePromotions(db, withImages);

  return {
    ...enriched,
    reviews: reviews.map((r) => ({
      id: r.id,
      userId: r.user_id,
      authorName: r.author_name,
      rating: r.rating,
      title: r.title,
      comment: r.comment,
      verifiedPurchase: Boolean(r.verified_purchase),
      moderationStatus: r.moderation_status || 'approved',
      createdAt: r.created_at,
    })),
  };
}

export function recalculateProductRating(db, productId) {
  const stats = db
    .prepare(
      "SELECT COUNT(*) AS count, ROUND(AVG(rating), 1) AS avg_rating FROM reviews WHERE product_id = ? AND moderation_status != 'hidden'"
    )
    .get(productId);

  db.prepare('UPDATE products SET rating = ?, review_count = ? WHERE id = ?').run(
    stats.avg_rating || 0,
    stats.count || 0,
    productId
  );
}

export function addProductReview(
  db,
  { productId, userId, authorName, rating, title, comment }
) {
  const purchased = db
    .prepare(`
      SELECT 1 FROM orders o
      JOIN order_items oi ON oi.order_id = o.id
      WHERE o.user_id = ? AND oi.product_id = ? AND o.status != 'Cancelled'
      LIMIT 1
    `)
    .get(userId, productId);

  db.prepare(`
    INSERT INTO reviews (product_id, user_id, author_name, rating, title, comment, verified_purchase)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(productId, userId, authorName, rating, title, comment, purchased ? 1 : 0);

  recalculateProductRating(db, productId);
}

export function listUserReviews(db, userId) {
  const rows = db
    .prepare(`
      SELECT r.*, p.name AS product_name, p.slug AS product_slug, p.image_url AS product_image
      FROM reviews r
      JOIN products p ON p.id = r.product_id
      WHERE r.user_id = ?
      ORDER BY r.id DESC
    `)
    .all(userId);

  return rows.map((r) => ({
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
    createdAt: r.created_at,
  }));
}

export function updateUserReview(db, { reviewId, userId, rating, title, comment }) {
  const existing = db
    .prepare('SELECT id, product_id FROM reviews WHERE id = ? AND user_id = ?')
    .get(reviewId, userId);
  if (!existing) return null;

  db.prepare(
    'UPDATE reviews SET rating = ?, title = ?, comment = ? WHERE id = ? AND user_id = ?'
  ).run(rating, title, comment, reviewId, userId);

  recalculateProductRating(db, existing.product_id);
  return existing;
}

export function deleteUserReview(db, { reviewId, userId }) {
  const existing = db
    .prepare('SELECT id, product_id FROM reviews WHERE id = ? AND user_id = ?')
    .get(reviewId, userId);
  if (!existing) return false;

  db.prepare('DELETE FROM reviews WHERE id = ? AND user_id = ?').run(
    reviewId,
    userId
  );
  recalculateProductRating(db, existing.product_id);
  return true;
}

export function recordRecentlyViewed(db, userId, productId) {
  db.prepare(`
    INSERT INTO recently_viewed (user_id, product_id, viewed_at)
    VALUES (?, ?, datetime('now'))
    ON CONFLICT(user_id, product_id) DO UPDATE SET viewed_at = datetime('now')
  `).run(userId, productId);
}

export function listRecentlyViewed(db, userId, limit = 8) {
  const rows = db
    .prepare(`
      SELECT p.*, c.name AS category_name
      FROM recently_viewed rv
      JOIN products p ON p.id = rv.product_id
      JOIN categories c ON c.slug = p.category_slug
      WHERE rv.user_id = ?
      ORDER BY rv.viewed_at DESC
      LIMIT ?
    `)
    .all(userId, limit);

  return attachImagesToProducts(db, rows.map(formatProductRow));
}

export function getRecommendedProducts(db, userId, limit = 4) {
  // Gather categories from user's wishlist, recently viewed, and past orders
  const interestRows = db
    .prepare(`
      SELECT p.category_slug, COUNT(*) AS weight
      FROM (
        SELECT product_id FROM wishlists WHERE user_id = ?
        UNION ALL
        SELECT product_id FROM recently_viewed WHERE user_id = ?
        UNION ALL
        SELECT oi.product_id
        FROM order_items oi
        JOIN orders o ON o.id = oi.order_id
        WHERE o.user_id = ?
      ) activity
      JOIN products p ON p.id = activity.product_id
      GROUP BY p.category_slug
      ORDER BY weight DESC
    `)
    .all(userId, userId, userId);

  if (interestRows.length === 0) {
    const curated = db
      .prepare(`
        SELECT p.*, c.name AS category_name
        FROM products p
        JOIN categories c ON c.slug = p.category_slug
        WHERE p.is_featured = 1
        ORDER BY p.id ASC
        LIMIT ?
      `)
      .all(limit);

    return {
      isPersonalized: false,
      products: attachImagesToProducts(db, curated.map(formatProductRow)),
    };
  }

  const preferredSlugs = interestRows.map((r) => r.category_slug);
  const placeholders = preferredSlugs.map(() => '?').join(',');

  const personalized = db
    .prepare(`
      SELECT p.*, c.name AS category_name
      FROM products p
      JOIN categories c ON c.slug = p.category_slug
      WHERE p.category_slug IN (${placeholders})
      ORDER BY p.is_featured DESC, p.rating DESC
      LIMIT ?
    `)
    .all(...preferredSlugs, limit);

  return {
    isPersonalized: true,
    products: attachImagesToProducts(db, personalized.map(formatProductRow)),
  };
}

export function resolveProductVariant(
  db,
  productId,
  { variantId = null, selectedVariant = '', allowInactive = false } = {}
) {
  const activeClause = allowInactive ? '' : 'AND is_active = 1';
  if (variantId) {
    const byId = db
      .prepare(`SELECT * FROM product_variants WHERE id = ? AND product_id = ? ${activeClause}`)
      .get(Number(variantId), productId);
    if (byId) return byId;
  }
  const cleanName = String(selectedVariant || '').trim();
  if (cleanName) {
    const byName = db
      .prepare(
        `SELECT * FROM product_variants
         WHERE product_id = ? ${activeClause}
           AND (LOWER(variant_name) = LOWER(?) OR LOWER(shade_name) = LOWER(?) OR LOWER(sku) = LOWER(?))
         LIMIT 1`
      )
      .get(productId, cleanName, cleanName, cleanName);
    if (byName) return byName;
  }
  return null;
}

export function syncProductAggregateStock(db, productId) {
  const activeVariants = db
    .prepare(
      'SELECT variant_name, stock, is_active FROM product_variants WHERE product_id = ? ORDER BY sort_order ASC, id ASC'
    )
    .all(productId);
  if (activeVariants.length === 0) return null;

  const enabled = activeVariants.filter((v) => v.is_active === 1);
  const totalStock = enabled.reduce((sum, v) => sum + Math.max(0, Number(v.stock || 0)), 0);
  const names = (enabled.length > 0 ? enabled : activeVariants).map((v) => v.variant_name);

  db.prepare(`
    UPDATE products
    SET stock = ?,
        variations_json = ?,
        shade_or_size = COALESCE(NULLIF(?, ''), shade_or_size),
        status = CASE
          WHEN ? <= 0 AND status = 'active' THEN 'out_of_stock'
          WHEN ? > 0 AND status = 'out_of_stock' THEN 'active'
          ELSE status
        END,
        updated_at = datetime('now')
    WHERE id = ?
  `).run(totalStock, JSON.stringify(names), names[0] || '', totalStock, totalStock, productId);

  return totalStock;
}

export function attachImagesToProducts(db, products, { includeInactiveVariants = false } = {}) {
  if (!Array.isArray(products) || products.length === 0) return products;

  const allImages = db
    .prepare(
      'SELECT id, product_id, image_url, view_label, sort_order FROM product_images ORDER BY product_id ASC, sort_order ASC'
    )
    .all();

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

  const variantWhere = includeInactiveVariants ? '' : 'WHERE is_active = 1';
  const allVariants = db
    .prepare(
      `SELECT * FROM product_variants ${variantWhere} ORDER BY product_id ASC, sort_order ASC, id ASC`
    )
    .all();

  const allVariantImages = db
    .prepare(
      'SELECT * FROM product_variant_images ORDER BY variant_id ASC, sort_order ASC, id ASC'
    )
    .all();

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
      price: v.price !== null && v.price !== undefined ? Number(v.price) : null,
      stock: Number(v.stock ?? 0),
      lowStockThreshold: Number(v.low_stock_threshold ?? 10),
      isActive: Boolean(v.is_active),
      sortOrder: Number(v.sort_order ?? 0),
      productImageUrl: v.product_image_url || '',
      swatchImageUrl: v.swatch_image_url || '',
      textureImageUrl: v.texture_image_url || '',
      applicationImageUrl: v.application_image_url || '',
      swatchPosX: v.swatch_pos_x !== null && v.swatch_pos_x !== undefined ? Number(v.swatch_pos_x) : null,
      swatchPosY: v.swatch_pos_y !== null && v.swatch_pos_y !== undefined ? Number(v.swatch_pos_y) : null,
      swatchAngle: v.swatch_angle !== null && v.swatch_angle !== undefined ? Number(v.swatch_angle) : -42,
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
      effectivePrice: v.price !== null ? v.price : Number(prod.price),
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

export function applyActivePromotions(db, products) {
  if (!Array.isArray(products) || products.length === 0) return products;
  const activePromos = db
    .prepare(`
      SELECT id, name, discount_type, discount_value, scope_type, product_id, category_slug
      FROM promotions
      WHERE is_active = 1
        AND datetime(starts_at) <= datetime('now')
        AND datetime(ends_at) >= datetime('now')
    `)
    .all();

  if (activePromos.length === 0) return products;

  return products.map((prod) => {
    const basePrice = Number(prod.price);
    let bestPrice = basePrice;
    let appliedPromo = null;

    for (const promo of activePromos) {
      const matches =
        promo.scope_type === 'all' ||
        (promo.scope_type === 'product' && Number(promo.product_id) === Number(prod.id)) ||
        (promo.scope_type === 'category' && promo.category_slug === prod.categorySlug);
      if (!matches) continue;

      let candidate = basePrice;
      if (promo.discount_type === 'percentage') {
        candidate = Math.max(1, Math.round(basePrice * (1 - promo.discount_value / 100)));
      } else if (promo.discount_type === 'fixed_php') {
        candidate = Math.max(1, Number((basePrice - promo.discount_value).toFixed(2)));
      }
      if (candidate < bestPrice) {
        bestPrice = candidate;
        appliedPromo = promo.name;
      }
    }

    if (!appliedPromo || bestPrice >= basePrice) return prod;

    const listOrigin = prod.originalPrice && prod.originalPrice > bestPrice ? prod.originalPrice : basePrice;
    const discountPct = Math.round(((listOrigin - bestPrice) / listOrigin) * 100);
    const updatedVariants = Array.isArray(prod.variants)
      ? prod.variants.map((v) => {
          const vBase = v.price !== null ? Number(v.price) : basePrice;
          let vDiscounted = vBase;
          for (const promo of activePromos) {
            const matches =
              promo.scope_type === 'all' ||
              (promo.scope_type === 'product' && Number(promo.product_id) === Number(prod.id)) ||
              (promo.scope_type === 'category' && promo.category_slug === prod.categorySlug);
            if (!matches) continue;
            const cand =
              promo.discount_type === 'percentage'
                ? Math.max(1, Math.round(vBase * (1 - promo.discount_value / 100)))
                : Math.max(1, Number((vBase - promo.discount_value).toFixed(2)));
            if (cand < vDiscounted) vDiscounted = cand;
          }
          const vOrig = vDiscounted < vBase ? vBase : null;
          return {
            ...v,
            effectivePrice: vDiscounted,
            originalPrice: vOrig,
            discountPercent: vOrig ? Math.round(((vOrig - vDiscounted) / vOrig) * 100) : 0,
          };
        })
      : prod.variants;

    return {
      ...prod,
      price: bestPrice,
      originalPrice: listOrigin,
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
    price: row.price,
    originalPrice: row.original_price,
    costPrice: row.cost_price ?? 0,
    discountPercent: row.discount_percent,
    rating: row.rating,
    reviewCount: row.review_count,
    stock: row.stock,
    reservedStock: row.reserved_stock ?? 0,
    lowStockThreshold: row.low_stock_threshold ?? 10,
    status: row.status || (row.stock <= 0 ? 'out_of_stock' : 'active'),
    imageUrl: row.image_url,
    swatchCompositionImage: row.swatch_composition_image || '',
    galleryUrls: gallery,
    isFeatured: Boolean(row.is_featured),
    isBestseller: Boolean(row.is_bestseller),
    isNewArrival: Boolean(row.is_new_arrival),
    createdAt: row.created_at,
    updatedAt: row.updated_at || row.created_at,
  };
}
