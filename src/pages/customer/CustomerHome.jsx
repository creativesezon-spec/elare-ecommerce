import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Clock,
  Heart,
  Package,
  ShoppingBag,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { useSiteConfig } from '../../context/SiteConfigContext';
import { productService } from '../../services/productService';
import { customerService } from '../../services/customerService';
import { formatCurrency } from '../../utils/formatters';
import SearchBar from '../../components/SearchBar/SearchBar';
import ProductGrid from '../../components/ProductGrid/ProductGrid';
import ProductImageCarousel from '../../components/products/ProductImageCarousel';

const FEATURED_COLLECTIONS = [
  {
    slug: 'rose-collection',
    title: 'The Elaré Rose Collection',
    description:
      'A refined selection of beauty essentials inspired by soft tones and timeless elegance.',
    imageUrl: '/images/banners/hero-cosmetics.png',
  },
  {
    slug: 'everyday-elegance',
    title: 'Everyday Elegance',
    description: 'Beauty essentials suitable for everyday makeup routines.',
    imageUrl: '/images/products/petal-veil-blush.png',
  },
  {
    slug: 'skincare-ritual',
    title: 'The Skincare Ritual',
    description: 'A collection of skincare products for daily self-care.',
    imageUrl: '/images/products/rose-quartz-serum.png',
  },
  {
    slug: 'beauty-edit',
    title: 'The Beauty Edit',
    description: 'A curated collection of selected makeup and beauty products.',
    imageUrl: '/images/banners/promo-collection.png',
  },
];

export default function CustomerHome() {
  const { user, wishlistIds } = useAuth();
  const { itemCount, openDrawer } = useCart();
  const { cms, collections: cmsCollections } = useSiteConfig();
  const heroCms = cms?.hero || {};
  const collectionsToDisplay =
    cmsCollections && cmsCollections.length > 0 ? cmsCollections : FEATURED_COLLECTIONS;

  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [recentlyViewed, setRecentlyViewed] = useState([]);
  const [recommendations, setRecommendations] = useState({
    isPersonalized: false,
    products: [],
  });
  const [loading, setLoading] = useState(true);

  const firstName = String(user?.fullName || 'Beautiful')
    .trim()
    .split(/\s+/)[0];

  useEffect(() => {
    let active = true;
    async function loadCustomerDashboard() {
      try {
        const [catRes, prodRes, recentRes, recRes] = await Promise.all([
          productService.getCategories(),
          productService.getProducts(),
          customerService.getRecentlyViewed().catch(() => ({ products: [] })),
          customerService
            .getRecommendations()
            .catch(() => ({ isPersonalized: false, products: [] })),
        ]);
        if (!active) return;
        setCategories(catRes.categories || []);
        setProducts(prodRes.products || []);
        setRecentlyViewed(recentRes.products || []);
        setRecommendations(recRes);
      } finally {
        if (active) setLoading(false);
      }
    }
    loadCustomerDashboard();
    return () => {
      active = false;
    };
  }, [user?.id]);

  const newArrivals = products.filter((p) => p.isNewArrival).slice(0, 4);
  const bestsellers = products.filter((p) => p.isBestseller).slice(0, 4);

  return (
    <>
      {/* Personalized Welcome Banner + Shopping Search */}
      <section className="customer-welcome-section">
        <div className="container customer-welcome-grid">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          >
            <span className="hero-badge">
              <Sparkles size={14} />
              Maison Elaré Member
            </span>
            <h1 className="customer-welcome-title">
              {heroCms.payload?.welcomeCustomerTitle || 'Welcome back'},{' '}
              <span>{firstName}!</span>
            </h1>
            <p className="customer-welcome-copy">
              {heroCms.payload?.welcomeCustomerSubtitle ||
                'Your beauty journey continues with Elaré. Discover something beautiful today.'}
            </p>

            {/* Functional Customer Shopping Search */}
            <div style={{ maxWidth: 540, marginBottom: 22 }}>
              <SearchBar
                showSuggestions
                placeholder="Search for your favorite beauty essentials..."
                className="customer-hero-search"
              />
            </div>

            {/* Quick Shopping Shortcuts */}
            <div className="customer-quick-actions">
              <Link to="/orders" className="customer-quick-pill">
                <Package size={15} />
                My Orders
              </Link>
              <Link to="/wishlist" className="customer-quick-pill">
                <Heart size={15} />
                Wishlist ({wishlistIds.length})
              </Link>
              <button
                type="button"
                className="customer-quick-pill"
                onClick={openDrawer}
              >
                <ShoppingBag size={15} />
                Beauty Bag ({itemCount})
              </button>
            </div>
          </motion.div>

          <motion.div
            className="customer-welcome-banner"
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.6, delay: 0.08 }}
          >
            <img
              src="/images/banners/hero-cosmetics.png"
              alt="Elaré luxury cosmetics collection"
            />
          </motion.div>
        </div>
      </section>

      {/* Shopping Categories */}
      <section className="section section-after-hero">
        <div className="container">
          <div className="section-header">
            <div>
              <span className="section-eyebrow">Explore by Ritual</span>
              <h2 className="section-title">Shopping Categories</h2>
            </div>
            <Link to="/categories" className="btn btn-secondary btn-sm">
              View All Categories
            </Link>
          </div>

          <div className="categories-grid">
            {categories.map((cat) => (
              <Link
                key={cat.slug}
                to={`/shop?category=${encodeURIComponent(cat.slug)}`}
                className="category-card"
              >
                <div className="category-thumb">
                  <img src={cat.image_url} alt={cat.name} loading="lazy" />
                </div>
                <h3 className="category-name">{cat.name}</h3>
                <p
                  style={{
                    margin: '6px 0 0',
                    fontSize: '0.78rem',
                    color: 'var(--color-muted-text)',
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden',
                  }}
                >
                  {cat.description}
                </p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Featured Collections */}
      <section className="section section-blush">
        <div className="container">
          <div className="section-header">
            <div>
              <span className="section-eyebrow">Curated Edits</span>
              <h2 className="section-title">Featured Collections</h2>
            </div>
            <Link to="/shop" className="btn btn-secondary btn-sm">
              Shop All
            </Link>
          </div>

          <div className="collections-grid">
            {collectionsToDisplay.map((col) => (
              <article key={col.slug} className="collection-card">
                <div className="collection-media">
                  <img src={col.imageUrl} alt={col.title} loading="lazy" />
                </div>
                <div className="collection-body">
                  <h3>{col.title}</h3>
                  <p>{col.description}</p>
                  <Link
                    to={`/shop?collection=${encodeURIComponent(col.slug)}`}
                    className="btn btn-secondary btn-sm"
                  >
                    Explore Collection
                    <ArrowRight size={15} />
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* New Arrivals */}
      <section className="section">
        <div className="container">
          <div className="section-header">
            <div>
              <span className="section-eyebrow">Fresh From the Atelier</span>
              <h2 className="section-title">New Arrivals</h2>
            </div>
            <Link to="/shop?newArrival=true" className="btn btn-secondary btn-sm">
              View All
            </Link>
          </div>
          {loading ? (
            <div className="product-grid">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="skeleton-shimmer"
                  style={{ height: 340, borderRadius: 'var(--radius-md)' }}
                />
              ))}
            </div>
          ) : (
            <ProductGrid products={newArrivals} />
          )}
        </div>
      </section>

      {/* Best Sellers */}
      <section className="section section-blush">
        <div className="container">
          <div className="section-header">
            <div>
              <span className="section-eyebrow">Curated Favorites</span>
              <h2 className="section-title">Best Sellers</h2>
            </div>
            <Link to="/shop?bestseller=true" className="btn btn-secondary btn-sm">
              View All
            </Link>
          </div>
          <ProductGrid products={bestsellers} />
        </div>
      </section>

      {/* Recommended For You */}
      <section className="section">
        <div className="container">
          <div className="section-header">
            <div>
              <span className="section-eyebrow">
                {recommendations.isPersonalized
                  ? 'Tailored For You'
                  : 'Curated For You'}
              </span>
              <h2 className="section-title">Picked for Your Beauty Routine</h2>
              <p className="section-subtitle">
                {recommendations.isPersonalized
                  ? 'Discover beauty essentials selected around your shopping interests.'
                  : 'Featured Elaré favorites to begin your personalized routine.'}
              </p>
            </div>
            <Link to="/shop" className="btn btn-secondary btn-sm">
              Explore Boutique
            </Link>
          </div>
          <ProductGrid products={recommendations.products || []} />
        </div>
      </section>

      {/* Recently Viewed Products */}
      <section className="section section-blush">
        <div className="container">
          <div className="section-header">
            <div>
              <span className="section-eyebrow">
                <Clock size={12} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                Your History
              </span>
              <h2 className="section-title">Recently Viewed</h2>
            </div>
            <Link to="/shop" className="btn btn-secondary btn-sm">
              Continue Browsing
            </Link>
          </div>

          {recentlyViewed.length === 0 ? (
            <div
              className="surface-card"
              style={{ textAlign: 'center', padding: '42px 24px' }}
            >
              <p
                style={{
                  margin: '0 0 14px',
                  fontFamily: 'var(--font-display)',
                  fontSize: '1.35rem',
                  color: 'var(--color-dark-text)',
                }}
              >
                Your beauty discoveries will appear here.
              </p>
              <Link to="/shop" className="btn btn-primary btn-sm">
                Explore Products
              </Link>
            </div>
          ) : (
            <div className="recently-viewed-grid">
              {recentlyViewed.map((item) => (
                <article key={item.id} className="recently-viewed-card">
                  <div className="recently-viewed-thumb">
                    <ProductImageCarousel
                      images={item.images}
                      fallbackUrl={item.imageUrl}
                      productName={item.name}
                      to={`/product/${item.slug}`}
                    />
                  </div>
                  <div style={{ padding: 14, display: 'flex', flexDirection: 'column', flex: 1 }}>
                    <h3
                      style={{
                        margin: '0 0 4px',
                        fontFamily: 'var(--font-display)',
                        fontSize: '1.18rem',
                      }}
                    >
                      {item.name}
                    </h3>
                    <span
                      style={{
                        color: 'var(--color-deep-rose)',
                        fontWeight: 700,
                        fontSize: '0.95rem',
                        marginBottom: 12,
                      }}
                    >
                      {formatCurrency(item.price)}
                    </span>
                    <Link
                      to={`/product/${item.slug}`}
                      className="btn btn-soft btn-sm"
                      style={{ marginTop: 'auto' }}
                    >
                      View Product
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Promotional Collection Banners */}
      <section className="section">
        <div className="container">
          <div className="promo-duo-grid">
            <div className="promo-banner-card">
              <div>
                <span className="section-eyebrow">New Campaign</span>
                <h2
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: '2rem',
                    margin: '0 0 10px',
                  }}
                >
                  Discover the Latest Elaré Collection.
                </h2>
                <p style={{ color: 'var(--color-muted-text)', margin: '0 0 20px' }}>
                  Soft-focus rose finishes and luminous skincare formulas crafted
                  for effortless daily elegance.
                </p>
                <Link
                  to="/shop?collection=rose-collection"
                  className="btn btn-primary btn-sm"
                >
                  Explore Rose Collection
                  <ArrowRight size={15} />
                </Link>
              </div>
              <img
                src="/images/banners/promo-collection.png"
                alt="Discover the Latest Elaré Collection"
                className="promo-banner-thumb"
              />
            </div>

            <div className="promo-banner-card">
              <div>
                <span className="section-eyebrow">Atelier Ritual</span>
                <h2
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: '2rem',
                    margin: '0 0 10px',
                  }}
                >
                  Explore the Art of Everyday Elegance.
                </h2>
                <p style={{ color: 'var(--color-muted-text)', margin: '0 0 20px' }}>
                  Your next beauty essential awaits across our curated face,
                  lip, eye, and skincare rituals.
                </p>
                <Link
                  to="/shop?collection=everyday-elegance"
                  className="btn btn-secondary btn-sm"
                >
                  Shop Everyday Elegance
                  <ArrowRight size={15} />
                </Link>
              </div>
              <img
                src="/images/products/cloud-hydra-cream.png"
                alt="Explore the Art of Everyday Elegance"
                className="promo-banner-thumb"
              />
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
