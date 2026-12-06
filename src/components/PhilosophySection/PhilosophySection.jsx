import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useSiteConfig } from '../../context/SiteConfigContext';

const PHILOSOPHY_PILLARS = [
  {
    number: '01',
    title: 'Beauty in Individuality',
    description:
      'We celebrate every expression of beauty—encouraging you to embrace your natural features, personal preferences, and unique style with quiet confidence.',
  },
  {
    number: '02',
    title: 'Elegance in Simplicity',
    description:
      'True elegance lives in thoughtful details, timeless aesthetics, and effortless formulas designed to elevate your daily routine without complication.',
  },
  {
    number: '03',
    title: 'Confidence in Every Touch',
    description:
      'Small beauty rituals and serene self-care moments nurture comfort, poise, and authentic self-expression from morning preparation to evening grace.',
  },
];

export default function PhilosophySection({ showLearnMore = false }) {
  const { cms } = useSiteConfig();
  const cmsPhilo = cms?.philosophy;
  const pillars =
    Array.isArray(cmsPhilo?.payload?.pillars) && cmsPhilo.payload.pillars.length > 0
      ? cmsPhilo.payload.pillars
      : PHILOSOPHY_PILLARS;
  const [altAngle, setAltAngle] = useState(false);
  const touchStartX = useRef(null);

  useEffect(() => {
    const preload = new Image();
    preload.src = '/images/banners/promo-collection-angle2.webp';
  }, []);

  const handleTouchStart = (e) => {
    const t = e.touches?.[0];
    if (t) touchStartX.current = t.clientX;
  };

  const handleTouchEnd = (e) => {
    if (touchStartX.current === null) return;
    const t = e.changedTouches?.[0];
    if (!t) return;
    if (Math.abs(t.clientX - touchStartX.current) > 30) {
      setAltAngle((prev) => !prev);
    }
    touchStartX.current = null;
  };

  return (
    <section className="section philosophy-section" aria-labelledby="philosophy-heading">
      <div className="container">
        <div className="philosophy-layout">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
            className="philosophy-media-wrap"
          >
            <div
              className="philosophy-image-frame interactive-promo-frame"
              onMouseEnter={() => setAltAngle(true)}
              onMouseLeave={() => setAltAngle(false)}
              onClick={() => setAltAngle((prev) => !prev)}
              onTouchStart={handleTouchStart}
              onTouchEnd={handleTouchEnd}
              role="button"
              tabIndex={0}
              aria-label="Elaré luxury cosmetics collection — toggle alternate angle"
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setAltAngle((prev) => !prev);
                }
              }}
            >
              <img
                src={cmsPhilo?.imageUrl || '/images/banners/promo-collection.png'}
                alt="Elaré luxury cosmetics ritual collection"
                className={`interactive-promo-img ${altAngle ? 'is-hidden' : ''}`}
              />
              <img
                src="/images/banners/promo-collection-angle2.webp"
                alt="Elaré luxury cosmetics ritual collection alternate angle"
                className={`interactive-promo-img interactive-promo-img--alt ${
                  altAngle ? 'is-visible' : ''
                }`}
              />
            </div>
            <div className="philosophy-caption-card">
              <span>Maison Elaré</span>
              <strong>Breathe in beauty. Wear Elaré.</strong>
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.65, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
          >
            <span className="section-eyebrow">{cmsPhilo?.subtitle || 'Maison Elaré'}</span>
            <h2 id="philosophy-heading" className="section-title">
              {cmsPhilo?.title || 'Our Philosophy'}
            </h2>

            <div className="philosophy-story">
              <p>
                {cmsPhilo?.body ||
                  'At Elaré, we believe that beauty is more than appearance. It is an expression of confidence, individuality, and self-love. Our philosophy is rooted in the idea that every person deserves to feel beautiful, comfortable, and confident in their own skin.'}
              </p>
              <p>
                {cmsPhilo?.payload?.secondaryBody ||
                  'We believe that beauty should feel effortless and empowering. That is why Elaré celebrates the little moments of self-care, the confidence of a favorite makeup look, and the elegance found in everyday routines.'}
              </p>
              <p>
                Every detail of our brand reflects our passion for beauty,
                sophistication, and timeless elegance. From carefully presented
                cosmetics to thoughtfully designed packaging, we aim to create an
                experience that makes every beauty moment feel special.
              </p>
              <p className="philosophy-closing">
                At Elaré, we do not believe in changing who you are. We believe in
                celebrating what makes you uniquely beautiful.
              </p>
            </div>

            {showLearnMore && (
              <div style={{ marginTop: 22 }}>
                <Link to="/about" className="btn btn-secondary">
                  Read Full Story
                </Link>
              </div>
            )}
          </motion.div>
        </div>

        <div className="philosophy-pillars">
          {pillars.map((pillar, idx) => (
            <motion.article
              key={pillar.number}
              className="philosophy-pillar-card"
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{
                duration: 0.55,
                delay: idx * 0.08,
                ease: [0.22, 1, 0.36, 1],
              }}
            >
              <span className="philosophy-pillar-num">{pillar.number}</span>
              <h3 className="philosophy-pillar-title">{pillar.title}</h3>
              <p className="philosophy-pillar-desc">{pillar.description}</p>
            </motion.article>
          ))}
        </div>
      </div>
    </section>
  );
}
