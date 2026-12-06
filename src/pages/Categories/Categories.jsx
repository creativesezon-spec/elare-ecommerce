import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { productService } from '../../services/productService';
import BackButton from '../../components/common/BackButton';

export default function Categories() {
  const [categories, setCategories] = useState([]);

  useEffect(() => {
    productService
      .getCategories()
      .then((res) => setCategories(res.categories || []))
      .catch(() => {});
  }, []);

  return (
    <section className="section section-blush">
      <div className="container">
        <BackButton fallbackTo="/" fallbackLabel="Back to Home" />
        <div style={{ marginBottom: 28, maxWidth: 620 }}>
          <span className="section-eyebrow">Beauty Wardrobes</span>
          <h1 className="section-title">Explore Elaré Categories</h1>
          <p className="section-subtitle">
            Each collection is thoughtfully formulated to layer effortlessly from
            morning skincare prep to luminous evening color.
          </p>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(300px, 100%), 1fr))',
            gap: 24,
          }}
        >
          {categories.map((cat) => (
            <Link
              key={cat.slug}
              to={`/shop?category=${encodeURIComponent(cat.slug)}`}
              className="surface-card"
              style={{
                display: 'flex',
                flexDirection: 'column',
                padding: 0,
                overflow: 'hidden',
                transition: 'transform 280ms var(--transition-smooth)',
              }}
            >
              <div
                style={{
                  aspectRatio: '16 / 10',
                  background: 'var(--color-light-pink)',
                  overflow: 'hidden',
                }}
              >
                <img
                  src={cat.image_url}
                  alt={cat.name}
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              </div>
              <div style={{ padding: 24, flex: 1, display: 'flex', flexDirection: 'column' }}>
                <h2
                  style={{
                    margin: '0 0 8px',
                    fontFamily: 'var(--font-display)',
                    fontSize: '1.65rem',
                  }}
                >
                  {cat.name}
                </h2>
                <p
                  style={{
                    margin: '0 0 18px',
                    color: 'var(--color-muted-text)',
                    fontSize: '0.92rem',
                  }}
                >
                  {cat.description}
                </p>
                <span
                  style={{
                    marginTop: 'auto',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    color: 'var(--color-deep-rose)',
                    fontWeight: 600,
                    fontSize: '0.9rem',
                  }}
                >
                  Shop {cat.name} <ArrowRight size={16} />
                </span>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
