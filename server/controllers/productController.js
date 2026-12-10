import { getPool, queryAll } from '../config/db.js';
import {
  addProductReview,
  findProductBySlugOrId,
  listCategories,
  listProducts,
  recordRecentlyViewed,
} from '../models/productModel.js';
import { sanitizeText } from '../middleware/validation.js';
import { toIsoStringOrNull } from '../services/securityService.js';
import { parseMoneyNumber } from '../utils/money.js';

export async function getCategories(req, res) {
  const pool = getPool();
  const categories = await listCategories(pool);
  return res.json({ categories });
}

export async function getPublicSiteConfig(req, res) {
  const pool = getPool();
  const cmsRows = await queryAll(
    'SELECT * FROM cms_content WHERE is_active = TRUE',
    [],
    pool
  );
  const cms = {};
  for (const r of cmsRows) {
    try {
      cms[r.section_key] = {
        title: r.title,
        subtitle: r.subtitle,
        body: r.body,
        imageUrl: r.image_url,
        payload: JSON.parse(r.payload_json || '{}'),
      };
    } catch {
      cms[r.section_key] = {
        title: r.title,
        subtitle: r.subtitle,
        body: r.body,
        imageUrl: r.image_url,
        payload: {},
      };
    }
  }

  const collections = (
    await queryAll(
      'SELECT id, slug, title, description, image_url FROM collections WHERE is_active = TRUE ORDER BY display_order ASC, id ASC',
      [],
      pool
    )
  ).map((c) => ({
    id: c.id,
    slug: c.slug,
    title: c.title,
    description: c.description,
    imageUrl: c.image_url,
  }));

  const promotions = (
    await queryAll(
      `SELECT id, name, description, discount_type, discount_value, scope_type, product_id, category_slug, starts_at, ends_at
       FROM promotions
       WHERE is_active = TRUE
         AND starts_at <= NOW()
         AND ends_at >= NOW()
       ORDER BY id DESC`,
      [],
      pool
    )
  ).map((p) => ({
    id: p.id,
    name: p.name,
    description: p.description,
    discountType: p.discount_type,
    discountValue: parseMoneyNumber(p.discount_value),
    scopeType: p.scope_type,
    productId: p.product_id,
    categorySlug: p.category_slug,
    startsAt: toIsoStringOrNull(p.starts_at),
    endsAt: toIsoStringOrNull(p.ends_at),
  }));

  const settingsRows = await queryAll(
    "SELECT setting_key, setting_json FROM system_settings WHERE setting_key IN ('store', 'currency', 'website', 'orders')",
    [],
    pool
  );
  const settings = {};
  for (const s of settingsRows) {
    try {
      settings[s.setting_key] = JSON.parse(s.setting_json || '{}');
    } catch {
      settings[s.setting_key] = {};
    }
  }

  return res.json({ cms, collections, promotions, settings });
}

export async function getProducts(req, res) {
  const pool = getPool();
  const {
    category,
    search,
    featured,
    bestseller,
    newArrival,
    minPrice,
    maxPrice,
    collection,
    sort,
  } = req.query;

  const products = await listProducts(pool, {
    category: category ? String(category) : undefined,
    search: search ? String(search) : undefined,
    featured: featured === 'true' || featured === '1',
    bestseller: bestseller === 'true' || bestseller === '1',
    newArrival: newArrival === 'true' || newArrival === '1',
    minPrice: minPrice !== undefined && minPrice !== '' ? Number(minPrice) : undefined,
    maxPrice: maxPrice !== undefined && maxPrice !== '' ? Number(maxPrice) : undefined,
    collection: collection ? String(collection) : undefined,
    sort: sort ? String(sort) : undefined,
  });

  return res.json({ products });
}

export async function getProductBySlug(req, res) {
  const pool = getPool();
  const product = await findProductBySlugOrId(pool, req.params.slug);
  if (!product) {
    return res.status(404).json({ error: 'Product not found.' });
  }
  return res.json({ product });
}

export async function trackProductView(req, res) {
  const pool = getPool();
  const product = await findProductBySlugOrId(pool, req.params.slug);
  if (!product) {
    return res.status(404).json({ error: 'Product not found.' });
  }
  await recordRecentlyViewed(pool, req.user.id, product.id);
  return res.json({ recorded: true });
}

export async function postProductReview(req, res) {
  const pool = getPool();
  const product = await findProductBySlugOrId(pool, req.params.slug);
  if (!product) {
    return res.status(404).json({ error: 'Product not found.' });
  }

  const rating = Number.parseInt(req.body?.rating, 10);
  const title = sanitizeText(req.body?.title, 100);
  const comment = sanitizeText(req.body?.comment, 800);

  if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
    return res
      .status(400)
      .json({ error: 'Rating must be between 1 and 5 stars.' });
  }
  if (title.length < 2 || comment.length < 5) {
    return res
      .status(400)
      .json({ error: 'Please include a review title and comment.' });
  }

  await addProductReview(pool, {
    productId: product.id,
    userId: req.user.id,
    authorName: req.user.fullName,
    rating,
    title,
    comment,
  });

  const updated = await findProductBySlugOrId(pool, product.id);
  return res.status(201).json({
    message: 'Thank you for sharing your Elaré review.',
    product: updated,
  });
}
