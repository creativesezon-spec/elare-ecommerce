import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useSiteConfig } from '../../context/SiteConfigContext';

const ATELIER_SLIDES = [
  {
    id: 'foundation-pump',
    label: 'Skincare Pump Bottle',
    productName: 'Velvet Silk Luminous Foundation',
    description: 'Velvet skincare & soft-focus pigments',
    imageUrl: '/images/products/velvet-silk-foundation.png',
    alternateUrl: '/images/products/velvet-silk-foundation-three-quarter.webp',
    imageAlt: 'Elaré Velvet Silk Luminous Foundation skincare pump bottle',
    slug: 'velvet-silk-luminous-foundation',
  },
  {
    id: 'glow-serum',
    label: 'Dropper Serum Bottle',
    productName: 'Rose Quartz Cellular Glow Serum',
    description: 'Luminous botanical drops for dewy, cushioned radiance',
    imageUrl: '/images/products/rose-quartz-serum.png',
    alternateUrl: '/images/products/rose-quartz-serum-closeup.webp',
    imageAlt: 'Elaré Rose Quartz Cellular Glow Serum dropper bottle',
    slug: 'rose-quartz-cellular-glow-serum',
  },
  {
    id: 'velvet-lipstick',
    label: 'Cosmetic Lipstick',
    productName: 'Velvet Rose Satin Lipstick',
    description: 'Petal-soft dusty rose pigment with cashmere comfort',
    imageUrl: '/images/products/velvet-rose-lipstick.png',
    alternateUrl: '/images/products/velvet-rose-lipstick-three-quarter.webp',
    imageAlt: 'Elaré Velvet Rose Satin Lipstick tube',
    slug: 'velvet-rose-satin-lipstick',
  },
];

export default function SignatureAtelier() {
  const { cms } = useSiteConfig();
  const cmsSlides = cms?.signature_atelier?.payload?.slides;
  const slides =
    Array.isArray(cmsSlides) && cmsSlides.length > 0 ? cmsSlides : ATELIER_SLIDES;

  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [showAltAngle, setShowAltAngle] = useState(false);
  const touchStartRef = useRef(null);
  const shouldReduceMotion = useReducedMotion();

  useEffect(() => {
    slides.forEach((slide) => {
      if (slide.imageUrl) {
        const imgPrimary = new Image();
        imgPrimary.src = slide.imageUrl;
      }
      if (slide.alternateUrl) {
        const imgAlt = new Image();
        imgAlt.src = slide.alternateUrl;
      }
    });
  }, [slides]);

  useEffect(() => {
    if (isPaused || slides.length === 0) return undefined;
    const timer = setInterval(() => {
      setShowAltAngle(false);
      setActiveIndex((prev) => (prev + 1) % slides.length);
    }, 3600);
    return () => clearInterval(timer);
  }, [isPaused, slides.length]);

  const safeIdx = slides.length > 0 ? activeIndex % slides.length : 0;
  const activeSlide = slides[safeIdx] || ATELIER_SLIDES[0];

  if (cms?.signature_atelier && cms.signature_atelier.isActive === false) {
    return null;
  }

  const handleTouchStart = (e) => {
    const touch = e.touches?.[0];
    if (touch) touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleTouchEnd = (e) => {
    if (!touchStartRef.current) return;
    const touch = e.changedTouches?.[0];
    if (!touch) return;
    const dx = touch.clientX - touchStartRef.current.x;
    const dy = touch.clientY - touchStartRef.current.y;
    touchStartRef.current = null;
    if (Math.abs(dx) > Math.abs(dy) * 1.25 && Math.abs(dx) > 36) {
      setShowAltAngle(false);
      setActiveIndex((prev) =>
        dx < 0
          ? (prev + 1) % ATELIER_SLIDES.length
          : (prev - 1 + ATELIER_SLIDES.length) % ATELIER_SLIDES.length
      );
    }
  };

  return (
    <motion.div
      className="hero-visual signature-atelier"
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.7, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => {
        setIsPaused(false);
        setShowAltAngle(false);
      }}
      aria-roledescription="carousel"
      aria-label="Signature Atelier Featured Products"
    >
      <div
        className="hero-image-frame signature-atelier-frame interactive-promo-frame"
        onMouseEnter={() => setShowAltAngle(true)}
        onMouseLeave={() => setShowAltAngle(false)}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        <AnimatePresence mode="wait">
          <motion.div
            key={activeSlide.id}
            className="signature-atelier-slide"
            initial={
              shouldReduceMotion
                ? { opacity: 1 }
                : { opacity: 0, x: 18, scale: 1.03 }
            }
            animate={
              shouldReduceMotion
                ? { opacity: 1 }
                : { opacity: 1, x: 0, scale: 1 }
            }
            exit={
              shouldReduceMotion
                ? { opacity: 1 }
                : { opacity: 0, x: -18, scale: 0.985 }
            }
            transition={{ duration: 0.78, ease: [0.22, 1, 0.36, 1] }}
          >
            <Link
              to={`/product/${activeSlide.slug}`}
              className="signature-atelier-image-link interactive-promo-link"
              aria-label={`View ${activeSlide.productName}`}
            >
              <img
                src={activeSlide.imageUrl}
                alt={activeSlide.imageAlt}
                className={`signature-atelier-img interactive-promo-img ${
                  showAltAngle ? 'is-hidden' : ''
                }`}
              />
              <img
                src={activeSlide.alternateUrl}
                alt={`${activeSlide.productName} alternate angle`}
                className={`signature-atelier-img interactive-promo-img interactive-promo-img--alt ${
                  showAltAngle ? 'is-visible' : ''
                }`}
              />
            </Link>
          </motion.div>
        </AnimatePresence>

        <button
          type="button"
          className="promo-angle-toggle-btn"
          onClick={() => setShowAltAngle((prev) => !prev)}
          aria-label="Toggle alternate product angle"
        >
          {showAltAngle ? 'Alternate Angle' : 'Preview Angle'}
        </button>
      </div>

      {/* Overlapping Editorial Text Card */}
      <div className="hero-floating-card signature-atelier-card">
        <span className="atelier-hover-text atelier-eyebrow">
          SIGNATURE ATELIER
        </span>
        <strong className="atelier-hover-text atelier-collection-title">
          The Elaré Rose Collection
        </strong>

        <div className="atelier-sync-slot">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeSlide.id}
              initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 6 }}
              animate={shouldReduceMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
              exit={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: -6 }}
              transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
            >
              <Link
                to={`/product/${activeSlide.slug}`}
                className="atelier-product-name"
              >
                {activeSlide.productName}
              </Link>
              <p className="atelier-hover-text atelier-description">
                {activeSlide.description}
              </p>
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Three Product Navigation Indicators */}
        <div
          className="atelier-indicators"
          role="tablist"
          aria-label="Choose Signature Atelier product"
        >
          {slides.map((slide, idx) => {
            const isActive = idx === safeIdx;
            return (
              <button
                key={slide.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-label={`Show ${slide.label}: ${slide.productName}`}
                className={`atelier-dot ${isActive ? 'active' : ''}`}
                onClick={() => {
                  setShowAltAngle(false);
                  setActiveIndex(idx);
                }}
              />
            );
          })}
        </div>
      </div>
    </motion.div>
  );
}
