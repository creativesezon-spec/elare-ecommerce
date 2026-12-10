import { pathToFileURL } from 'node:url';
import {
  closePool,
  ensurePgSchemaAndMigrations,
  getPool,
  queryOne,
  withTransaction,
} from './db.js';

const CATEGORIES = [
  {
    slug: 'face-makeup',
    name: 'Face Makeup',
    description:
      'Breathable, skin-loving foundations, blushes, and concealers for a luminous petal-soft finish.',
    image_url: '/images/products/velvet-silk-foundation.png',
    display_order: 1,
  },
  {
    slug: 'lip-products',
    name: 'Lip Products',
    description:
      'Velvet rose lipsticks and cushiony botanical lip elixirs enriched with squalane and rosehip.',
    image_url: '/images/products/velvet-rose-lipstick.png',
    display_order: 2,
  },
  {
    slug: 'eye-makeup',
    name: 'Eye Makeup',
    description:
      'Silky rose-champagne palettes and lengthening lash formulas crafted for effortless allure.',
    image_url: '/images/products/blush-hour-palette.png',
    display_order: 3,
  },
  {
    slug: 'skincare',
    name: 'Skincare',
    description:
      'Barrier-restoring serums and whipped cloud crèmes infused with Damask rose and hyaluronic acid.',
    image_url: '/images/products/rose-quartz-serum.png',
    display_order: 4,
  },
  {
    slug: 'beauty-essentials',
    name: 'Beauty Essentials',
    description:
      'Daily hydrating mists and prepping rituals that keep your complexion fresh from morning to dusk.',
    image_url: '/images/products/rose-mist-toner.png',
    display_order: 5,
  },
  {
    slug: 'accessories',
    name: 'Makeup Accessories',
    description:
      'Rose quartz sculpting stones and ultra-plush vegan brushes designed for refined application.',
    image_url: '/images/products/cloud-silk-brush-set.png',
    display_order: 6,
  },
];

const PRODUCTS = [
  {
    slug: 'velvet-silk-luminous-foundation',
    name: 'Velvet Silk Luminous Foundation',
    category_slug: 'face-makeup',
    short_description:
      'Weightless medium-to-buildable serum foundation with a second-skin satin glow.',
    full_description:
      'Formulated with 68% skincare essence, niacinamide, and Japanese camellia oil, Velvet Silk Luminous Foundation melts seamlessly into skin to blur pores while delivering 16 hours of breathable radiance.',
    ingredients:
      'Aqua, Rosa Damascena Flower Water, Squalane, Niacinamide, Camellia Japonica Seed Oil, Sodium Hyaluronate, Tocopherol.',
    how_to_use:
      'Warm 1–2 pumps between fingertips or apply with our Cloud Silk Foundation Brush, blending outward from the center of the face.',
    shade_or_size: '30 ml / Shade 02 Petal Ivory',
    price: 299,
    original_price: null,
    discount_percent: 0,
    rating: 0,
    review_count: 0,
    stock: 34,
    image_url: '/images/products/velvet-silk-foundation.png',
    is_featured: true,
    is_bestseller: true,
    is_new_arrival: false,
  },
  {
    slug: 'petal-veil-soft-focus-blush',
    name: 'Petal Veil Soft-Focus Blush',
    category_slug: 'face-makeup',
    short_description:
      'Silky micro-milled dusty-rose cheek veil that blurs texture with a sunlit flush.',
    full_description:
      'Pressed with micro-fine silk pearls and rosehip extract, Petal Veil Soft-Focus Blush delivers buildable, cashmere-smooth pigment that never settles into fine lines.',
    ingredients:
      'Talc-Free Mica, Silica, Squalane, Rosa Canina Fruit Oil, Zinc Stearate, Caprylyl Glycol, Iron Oxides.',
    how_to_use:
      'Swirl a fluffy cheek brush lightly over the compact and tap onto the apples of the cheeks, sweeping upward toward the temples.',
    shade_or_size: '6.5 g / Dusty Peony',
    price: 249,
    original_price: 299,
    discount_percent: 17,
    rating: 0,
    review_count: 0,
    stock: 28,
    image_url: '/images/products/petal-veil-blush.png',
    is_featured: true,
    is_bestseller: true,
    is_new_arrival: false,
  },
  {
    slug: 'lumiere-radiant-touch-concealer',
    name: 'Lumière Radiant Touch Concealer',
    category_slug: 'face-makeup',
    short_description:
      'Crease-resistant brightening concealer infused with caffeine and peptide complex.',
    full_description:
      'Instantly awakens tired under-eyes and conceals redness without cakiness. The flexible soft-focus cushion applicator glides smoothly for a natural lit-from-within finish.',
    ingredients:
      'Aqua, Glycerin, Caffeine, Palmitoyl Tripeptide-1, Rosa Centifolia Extract, Panthenol, Vitamin E.',
    how_to_use:
      'Dot lightly beneath the eyes and over blemishes, then tap gently with your ring finger or a damp sponge.',
    shade_or_size: '8 ml / Fair Rose',
    price: 179,
    original_price: null,
    discount_percent: 0,
    rating: 0,
    review_count: 0,
    stock: 42,
    image_url: '/images/products/lumiere-concealer.png',
    is_featured: false,
    is_bestseller: false,
    is_new_arrival: true,
  },
  {
    slug: 'velvet-rose-satin-lipstick',
    name: 'Velvet Rose Satin Lipstick',
    category_slug: 'lip-products',
    short_description:
      'Cushiony high-pigment satin-matte lipstick in Elaré’s signature dusty rose.',
    full_description:
      'One effortless swipe wraps lips in rich, petal-soft color enriched with shea butter, meadowfoam seed oil, and hyaluronic spheres for all-day comfort without feathering.',
    ingredients:
      'Octyldodecanol, Butyrospermum Parkii Butter, Limnanthes Alba Seed Oil, Sodium Hyaluronate, Rosa Damascena Wax.',
    how_to_use:
      'Apply directly from the bullet starting at the Cupid’s bow, or blot softly with a fingertip for a diffused Parisian stain.',
    shade_or_size: '3.8 g / #104 Rosewood Whisper',
    price: 199,
    original_price: null,
    discount_percent: 0,
    rating: 0,
    review_count: 0,
    stock: 40,
    image_url: '/images/products/velvet-rose-lipstick.png',
    is_featured: true,
    is_bestseller: true,
    is_new_arrival: false,
  },
  {
    slug: 'petal-gloss-nourishing-lip-elixir',
    name: 'Petal Gloss Nourishing Lip Elixir',
    category_slug: 'lip-products',
    short_description:
      'Non-sticky botanical lip oil-gloss with mirror shine and sheer blush tint.',
    full_description:
      'A restorative hybrid between a lip treatment oil and glass-like gloss. Cold-pressed rosehip and sweet almond oils deeply cushion dry lips while imparting a delicate sheer pink sheen.',
    ingredients:
      'Prunus Amygdalus Dulcis Oil, Rosa Canina Seed Oil, Simmondsia Chinensis Oil, Squalane, Tocopheryl Acetate.',
    how_to_use:
      'Glide over bare lips for effortless shine or layer atop Velvet Rose Satin Lipstick for dimensional fullness.',
    shade_or_size: '5.5 ml / Sheer Blush Quartz',
    price: 149,
    original_price: 179,
    discount_percent: 17,
    rating: 0,
    review_count: 0,
    stock: 50,
    image_url: '/images/products/petal-gloss-elixir.png',
    is_featured: false,
    is_bestseller: true,
    is_new_arrival: true,
  },
  {
    slug: 'blush-hour-9-pan-eyeshadow-palette',
    name: 'Blush Hour 9-Pan Eyeshadow Palette',
    category_slug: 'eye-makeup',
    short_description:
      'Curated wardrobe of matte rosewoods, soft champagnes, and luminous mauve shimmers.',
    full_description:
      'Nine harmonious shades inspired by golden hour on rose marble. Ultra-buttery mattes and wet-look pearl toppers blend effortlessly with minimal fallout.',
    ingredients:
      'Mica, Caprylic/Capric Triglyceride, Simmondsia Chinensis Seed Oil, Boron Nitride, Kaolin, Tocopherol.',
    how_to_use:
      'Sweep a matte transition shade across the crease, deepen the outer corner with dusty plum, and press champagne shimmer onto the lid center.',
    shade_or_size: '10.8 g / 9 Shades',
    price: 449,
    original_price: null,
    discount_percent: 0,
    rating: 0,
    review_count: 0,
    stock: 22,
    image_url: '/images/products/blush-hour-palette.png',
    is_featured: true,
    is_bestseller: true,
    is_new_arrival: false,
  },
  {
    slug: 'silk-lash-lengthening-mascara',
    name: 'Silk Lash Lengthening Mascara',
    category_slug: 'eye-makeup',
    short_description:
      'Fluttery, smudge-proof tubing mascara enriched with pro-vitamin B5.',
    full_description:
      'Designed to lift, separate, and lengthen every lash without clumping or flaking. Gentle tubing polymers rinse away cleanly with warm water at the end of the evening.',
    ingredients:
      'Aqua, Copernicia Cerifera Wax, Panthenol, Ricinus Communis Seed Oil, Biotinoyl Tripeptide-1, Iron Oxides.',
    how_to_use:
      'Wiggle the sculpted wand at the root of upper lashes and sweep upward in smooth strokes.',
    shade_or_size: '9 ml / Soft Espresso Black',
    price: 219,
    original_price: null,
    discount_percent: 0,
    rating: 0,
    review_count: 0,
    stock: 36,
    image_url: '/images/products/silk-lash-mascara.png',
    is_featured: false,
    is_bestseller: false,
    is_new_arrival: true,
  },
  {
    slug: 'rose-quartz-cellular-glow-serum',
    name: 'Rose Quartz Cellular Glow Serum',
    category_slug: 'skincare',
    short_description:
      'Concentrated radiance elixir with Damask rose peptides and multi-weight hyaluronic acid.',
    full_description:
      'Our crown jewel skincare treatment visibly plumps dehydration lines, refines uneven tone, and imparts a dewy glass-skin luster within minutes of application.',
    ingredients:
      'Rosa Damascena Flower Water, Propanediol, Hydrolyzed Hyaluronic Acid, Niacinamide, Bakuchiol, Pearl Powder.',
    how_to_use:
      'Press 3–4 drops gently onto damp cleansed skin morning and evening before moisturizer.',
    shade_or_size: '30 ml / Frosted Glass Dropper',
    price: 399,
    original_price: 459,
    discount_percent: 13,
    rating: 0,
    review_count: 0,
    stock: 19,
    image_url: '/images/products/rose-quartz-serum.png',
    is_featured: true,
    is_bestseller: true,
    is_new_arrival: false,
  },
  {
    slug: 'cloud-hydra-whipped-creme',
    name: 'Cloud Hydra Whipped Crème',
    category_slug: 'skincare',
    short_description:
      'Airy ceramide barrier moisturizer that deeply hydrates without heaviness.',
    full_description:
      'Whipped to a cloud-like soufflé texture, this daily moisturizer cushions skin with triple ceramides, centella asiatica, and white tea extract for calm, supple radiance.',
    ingredients:
      'Aqua, Glycerin, Ceramide NP, Ceramide AP, Centella Asiatica Extract, Camellia Sinensis Leaf Extract, Squalane.',
    how_to_use:
      'Smooth a pearl-sized amount over face and neck as the final step of your evening or morning skincare ritual.',
    shade_or_size: '50 ml / Refillable Frosted Jar',
    price: 349,
    original_price: null,
    discount_percent: 0,
    rating: 0,
    review_count: 0,
    stock: 27,
    image_url: '/images/products/cloud-hydra-cream.png',
    is_featured: true,
    is_bestseller: false,
    is_new_arrival: true,
  },
  {
    slug: 'rosewater-dew-mist-toner',
    name: 'Rosewater Dew Mist Toner',
    category_slug: 'beauty-essentials',
    short_description:
      'Micro-fine botanical hydrosol mist to tone, prep, and refresh makeup anytime.',
    full_description:
      'Steam-distilled organic Bulgarian rosewater paired with amino acids and glycerin creates an ultra-fine cloud that revitalizes parched skin and melts powder makeup into skin.',
    ingredients:
      'Rosa Damascena Flower Water, Glycerin, Betaine, Sodium PCA, Aloe Barbadensis Leaf Juice.',
    how_to_use:
      'Hold 20 cm from face and mist 2–3 times after cleansing or throughout the day over makeup.',
    shade_or_size: '100 ml / Fine Mist Atomizer',
    price: 229,
    original_price: null,
    discount_percent: 0,
    rating: 0,
    review_count: 0,
    stock: 44,
    image_url: '/images/products/rose-mist-toner.png',
    is_featured: false,
    is_bestseller: true,
    is_new_arrival: false,
  },
  {
    slug: 'rose-quartz-sculpting-gua-sha-set',
    name: 'Rose Quartz Sculpting Gua Sha Set',
    category_slug: 'accessories',
    short_description:
      'Hand-carved natural rose quartz gua sha and cooling dual-ended facial roller.',
    full_description:
      'Elevate your daily lymphatic drainage ritual with naturally cool, ethically sourced rose quartz tools shaped to hug cheekbones, jawline, and brow contours.',
    ingredients: '100% Authentic Natural Rose Quartz Stone, Rose-Gold Alloy Hardware.',
    how_to_use:
      'Apply 3 drops of Rose Quartz Cellular Glow Serum, then glide the stone upward and outward using light-to-medium pressure.',
    shade_or_size: '2-Piece Ritual Set + Velvet Pouch',
    price: 329,
    original_price: 389,
    discount_percent: 15,
    rating: 0,
    review_count: 0,
    stock: 21,
    image_url: '/images/products/rose-jade-gua-sha.png',
    is_featured: false,
    is_bestseller: false,
    is_new_arrival: true,
  },
  {
    slug: 'cloud-silk-4-piece-brush-collection',
    name: 'Cloud Silk 4-Piece Brush Collection',
    category_slug: 'accessories',
    short_description:
      'Ultra-plush cruelty-free synthetic bristles with signature pastel-pink handles.',
    full_description:
      'Hand-sculpted vegan Taklon bristles mimic cashmere softness while picking up and diffusing cream, liquid, and powder formulas seamlessly.',
    ingredients: 'Cruelty-Free Micro-Silk Synthetic Fibers, Rose-Gold Ferrule, Matte Pink Birchwood.',
    how_to_use:
      'Includes Foundation Buffing Brush, Cheek Veil Brush, Precision Concealer Brush, and Fluff Blending Eye Brush.',
    shade_or_size: '4 Full-Size Brushes',
    price: 499,
    original_price: null,
    discount_percent: 0,
    rating: 0,
    review_count: 0,
    stock: 18,
    image_url: '/images/products/cloud-silk-brush-set.png',
    is_featured: false,
    is_bestseller: true,
    is_new_arrival: false,
  },
];

/**
 * Applies PostgreSQL schema and seeds initial catalog/CMS/settings if empty.
 * Never seeds demo customer accounts or administrator accounts.
 */
export async function initializeDatabase(customPool = null) {
  const pool = customPool || getPool();
  await ensurePgSchemaAndMigrations(pool);

  await withTransaction(
    async (client) => {
      const catCount = await queryOne(
        'SELECT COUNT(*)::int AS count FROM categories',
        [],
        client
      );
      if ((catCount?.count || 0) === 0) {
        for (const cat of CATEGORIES) {
          await client.query(
            `INSERT INTO categories (slug, name, description, image_url, display_order)
             VALUES ($1, $2, $3, $4, $5)
             ON CONFLICT (slug) DO NOTHING`,
            [cat.slug, cat.name, cat.description, cat.image_url, cat.display_order]
          );
        }
      }

      const prodCount = await queryOne(
        'SELECT COUNT(*)::int AS count FROM products',
        [],
        client
      );
      if ((prodCount?.count || 0) === 0) {
        for (const p of PRODUCTS) {
          await client.query(
            `INSERT INTO products (
              slug, name, category_slug, short_description, full_description,
              ingredients, how_to_use, shade_or_size, price, original_price,
              discount_percent, rating, review_count, stock, image_url, gallery_urls,
              is_featured, is_bestseller, is_new_arrival
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
            ON CONFLICT (slug) DO NOTHING`,
            [
              p.slug,
              p.name,
              p.category_slug,
              p.short_description,
              p.full_description,
              p.ingredients,
              p.how_to_use,
              p.shade_or_size,
              p.price,
              p.original_price,
              p.discount_percent,
              p.rating,
              p.review_count,
              p.stock,
              p.image_url,
              JSON.stringify([p.image_url]),
              p.is_featured,
              p.is_bestseller,
              p.is_new_arrival,
            ]
          );
        }
      }
    },
    { executor: pool }
  );

  // Re-run idempotent migrations/variants/swatches/media registration once products exist
  await ensurePgSchemaAndMigrations(pool);
  return pool;
}

const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  try {
    await initializeDatabase();
    console.log('Elaré PostgreSQL database initialized and seeded successfully.');
  } catch (err) {
    console.error('[Elaré DB Init Error]', err.message);
    process.exitCode = 1;
  } finally {
    await closePool();
  }
}
