import { getDb } from '../config/db.js';
import {
  addProductReview,
  findProductBySlugOrId,
  listCategories,
  listProducts,
  recordRecentlyViewed,
} from '../models/productModel.js';
import { sanitizeText } from '../middleware/validation.js';

export function getCategories(req, res) {
  const db = getDb();
  const categories = listCategories(db);
  return res.json({ categories });
}

export function getPublicSiteConfig(req, res) {
  const db = getDb();
  const cmsRows = db.prepare('SELECT * FROM cms_content WHERE is_active = 1').all();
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
      cms[r.section_key] = { title: r.title, subtitle: r.subtitle, body: r.body, imageUrl: r.image_url, payload: {} };
    }
  }

  const collections = db
    .prepare('SELECT id, slug, title, description, image_url FROM collections WHERE is_active = 1 ORDER BY display_order ASC, id ASC')
    .all()
    .map((c) => ({
      id: c.id,
      slug: c.slug,
      title: c.title,
      description: c.description,
      imageUrl: c.image_url,
    }));

  const promotions = db
    .prepare(`
      SELECT id, name, description, discount_type, discount_value, scope_type, product_id, category_slug, starts_at, ends_at
      FROM promotions
      WHERE is_active = 1
        AND datetime(starts_at) <= datetime('now')
        AND datetime(ends_at) >= datetime('now')
      ORDER BY id DESC
    `)
    .all()
    .map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      discountType: p.discount_type,
      discountValue: p.discount_value,
      scopeType: p.scope_type,
      productId: p.product_id,
      categorySlug: p.category_slug,
      startsAt: p.starts_at,
      endsAt: p.ends_at,
    }));

  const settingsRows = db.prepare("SELECT setting_key, setting_json FROM system_settings WHERE setting_key IN ('store', 'currency', 'website', 'orders')").all();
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

export function getProducts(req, res) {
  const db = getDb();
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

  const products = listProducts(db, {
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

export function getProductBySlug(req, res) {
  const db = getDb();
  const product = findProductBySlugOrId(db, req.params.slug);
  if (!product) {
    return res.status(404).json({ error: 'Product not found.' });
  }
  return res.json({ product });
}

export function trackProductView(req, res) {
  const db = getDb();
  const product = findProductBySlugOrId(db, req.params.slug);
  if (!product) {
    return res.status(404).json({ error: 'Product not found.' });
  }
  recordRecentlyViewed(db, req.user.id, product.id);
  return res.json({ recorded: true });
}

export function postProductReview(req, res) {
  const db = getDb();
  const product = findProductBySlugOrId(db, req.params.slug);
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

  addProductReview(db, {
    productId: product.id,
    userId: req.user.id,
    authorName: req.user.fullName,
    rating,
    title,
    comment,
  });

  const updated = findProductBySlugOrId(db, product.id);
  return res.status(201).json({
    message: 'Thank you for sharing your Elaré review.',
    product: updated,
  });
}
