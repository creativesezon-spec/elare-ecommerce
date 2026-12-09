import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, Sparkles, Star } from 'lucide-react';
import { productService } from '../../services/productService';
import { orderService } from '../../services/orderService';
import { useToast } from '../../context/ToastContext';
import { useSiteConfig } from '../../context/SiteConfigContext';
import ProductGrid from '../../components/ProductGrid/ProductGrid';
import PhilosophySection from '../../components/PhilosophySection/PhilosophySection';
import SignatureAtelier from '../../components/SignatureAtelier/SignatureAtelier';

const TESTIMONIALS = [
  {
    name: 'Camille Laurent',
    location: 'Paris, FR',
    quote:
      'Elaré’s Rose Quartz Serum transformed my morning routine. My skin looks luminous even before foundation.',
  },
  {
    name: 'Hannah Park',
    location: 'Seoul, KR',
    quote:
      'Every formula feels airy and soothing, and the pastel-pink compacts look like couture jewelry on my vanity.',
  },
  {
    name: 'Sofia Alverez',
    location: 'New York, US',
    quote:
      'Velvet Rose Satin Lipstick is the only matte-satin formula that keeps my lips pillow-soft from morning to dinner.',
  },
];

function renderHeroHeadline(rawTitle) {
  const text = String(rawTitle || '').trim();
  if (!text) {
    return (
      <>
        Breathe in beauty. <span>Wear Elaré.</span>
      </>
    );
  }
  const match = text.match(/^(.*?)(\s*)(Wear Elar[eé]\.?)(.*)$/i);
  if (match) {
    return (
      <>
        {match[1]}
        {match[2]}
        <span>{match[3]}</span>
        {match[4]}
      </>
    );
  }
  return text;
}

export default function Home() {
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [subscribing, setSubscribing] = useState(false);
  const { showToast } = useToast();
  const { cms, settings } = useSiteConfig();
  const heroCms = cms?.hero || {};
  const websiteSettings = settings?.website || {};

  const loadCatalog = async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const [catRes, prodRes] = await Promise.all([
        productService.getCategories(),
        productService.getProducts(),
      ]);
      setCategories(catRes.categories || []);
      setProducts(prodRes.products || []);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCatalog();
  }, []);

  const featured = products.filter((p) => p.isFeatured).slice(0, 4);
  const bestsellers = products.filter((p) => p.isBestseller).slice(0, 4);
  const newArrivals = products.filter((p) => p.isNewArrival).slice(0, 4);

  const handleNewsletterSubmit = async (e) => {
    e.preventDefault();
    if (subscribing) return;
    setSubscribing(true);
    try {
      const res = await orderService.subscribeNewsletter(newsletterEmail.trim());
      showToast(res.message, 'success');
      setNewsletterEmail('');
    } catch (err) {
      showToast(err.message || 'Please enter a valid email address.', 'error');
    } finally {
      setSubscribing(false);
    }
  };

  return (
    <>
      {/* Hero Banner */}
      <section className="hero-section">
        <div className="hero-decor-orb hero-decor-orb--one" aria-hidden="true" />
        <div className="hero-decor-orb hero-decor-orb--two" aria-hidden="true" />

        <div className="container hero-grid">
          <motion.div
            initial={{ opacity: 0, y: 22 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
          >
            <span className="hero-badge">
              <Sparkles size={14} />
              {heroCms.subtitle || 'Maison Elaré'}
            </span>
            <h1 className="hero-title">
              {renderHeroHeadline(heroCms.title)}
            </h1>
            <p className="hero-subtitle">
              {heroCms.body ||
                'Thoughtfully crafted skincare, luminous complexion essentials, and velvet rose color designed to celebrate effortless poise in every touch.'}
            </p>

            <div className="hero-cta-row">
              <Link to="/shop" className="btn btn-primary btn-lg">
                {heroCms.payload?.ctaPrimary || 'Shop Now'}
                <ArrowRight size={18} />
              </Link>
              <Link to="/about" className="btn btn-secondary btn-lg">
                {heroCms.payload?.ctaSecondary || 'Our Philosophy'}
              </Link>
            </div>
          </motion.div>

          <SignatureAtelier />
        </div>
      </section>

      {/* Product Categories */}
      <section className="section section-after-hero">
        <div className="container">
          <div className="section-header">
            <div>
              <span className="section-eyebrow">Curated Wardrobe</span>
              <h2 className="section-title">Shop by Category</h2>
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
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Featured Products */}
      <section className="section section-blush">
        <div className="container">
          <div className="section-header">
            <div>
              <span className="section-eyebrow">Editorial Selection</span>
              <h2 className="section-title">Featured Essentials</h2>
              <p className="section-subtitle">
                Iconic textures crafted with Damask rosewater, squalane, and
                weightless silk pigments.
              </p>
            </div>
            <Link to="/shop" className="btn btn-secondary btn-sm">
              Shop Full Collection
            </Link>
          </div>

          {loading ? (
            <div className="product-grid">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="skeleton-shimmer"
                  style={{ height: 360, borderRadius: 'var(--radius-md)' }}
                />
              ))}
            </div>
          ) : loadError ? (
            <div
              className="surface-card"
              style={{ textAlign: 'center', padding: '42px 24px' }}
            >
              <p style={{ margin: '0 0 16px', color: 'var(--color-muted-text)' }}>
                Unable to reach the Elaré catalog server. Make sure the backend
                is running and try again.
              </p>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={loadCatalog}
              >
                Retry Loading Products
              </button>
            </div>
          ) : (
            <ProductGrid products={featured} />
          )}
        </div>
      </section>

      {/* Expanded Our Philosophy Section */}
      <PhilosophySection showLearnMore />

      {/* Best Sellers */}
      <section className="section section-blush">
        <div className="container">
          <div className="section-header">
            <div>
              <span className="section-eyebrow">Most Loved</span>
              <h2 className="section-title">Best Sellers</h2>
            </div>
            <Link to="/shop?bestseller=true" className="btn btn-secondary btn-sm">
              Explore Best Sellers
            </Link>
          </div>
          <ProductGrid products={bestsellers} />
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
              See What&apos;s New
            </Link>
          </div>
          <ProductGrid products={newArrivals} />
        </div>
      </section>

      {/* Customer Testimonials */}
      <section className="section section-pastel">
        <div className="container">
          <div className="section-header" style={{ marginBottom: 32 }}>
            <div>
              <span className="section-eyebrow">Community Love</span>
              <h2 className="section-title">Adored by Beauty Enthusiasts</h2>
            </div>
          </div>

          <div className="testimonials-grid">
            {TESTIMONIALS.map((t) => (
              <blockquote
                key={t.name}
                className="testimonial-card"
                style={{ margin: 0 }}
              >
                <div style={{ display: 'flex', gap: 4 }}>
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Star
                      key={s}
                      size={15}
                      fill="var(--color-deep-rose)"
                      color="var(--color-deep-rose)"
                    />
                  ))}
                </div>
                <p className="testimonial-quote">&ldquo;{t.quote}&rdquo;</p>
                <footer>
                  <strong style={{ display: 'block', fontSize: '0.94rem' }}>
                    {t.name}
                  </strong>
                  <span style={{ fontSize: '0.8rem', color: 'var(--color-muted-text)' }}>
                    {t.location} &bull; Verified Client
                  </span>
                </footer>
              </blockquote>
            ))}
          </div>
        </div>
      </section>

      {/* Newsletter */}
      <section className="section">
        <div className="container">
          <div className="newsletter-box">
            <span className="section-eyebrow">The Elaré Letter</span>
            <h2 className="section-title">Join Our Beauty Circle</h2>
            <p
              style={{
                color: 'var(--color-muted-text)',
                maxWidth: 500,
                margin: '10px auto 0',
              }}
            >
              Receive private invitations to new shade launches, skincare notes,
              and seasonal Elaré privileges.
            </p>
            <form className="newsletter-form" onSubmit={handleNewsletterSubmit}>
              <input
                type="email"
                className="newsletter-input"
                placeholder="Enter your email address"
                value={newsletterEmail}
                onChange={(e) => setNewsletterEmail(e.target.value)}
                required
                aria-label="Email address for newsletter"
              />
              <button
                type="submit"
                className="btn btn-primary"
                disabled={subscribing}
              >
                {subscribing ? 'Joining...' : 'Subscribe'}
              </button>
            </form>
          </div>
        </div>
      </section>
    </>
  );
}
