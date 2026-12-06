import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  ChevronLeft,
  ChevronRight,
  Maximize2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

function normalizeSlides(images, fallbackUrl) {
  if (Array.isArray(images) && images.length > 0) {
    return images.map((img, idx) =>
      typeof img === 'string'
        ? { id: idx, url: img, viewLabel: idx === 0 ? 'Front View' : `View ${idx + 1}` }
        : {
            id: img.id ?? idx,
            url: img.url || fallbackUrl,
            viewLabel: img.viewLabel || `View ${idx + 1}`,
          }
    );
  }
  return [{ id: 0, url: fallbackUrl, viewLabel: 'Front View' }];
}

export default function ProductDetailsGallery({
  images,
  fallbackUrl,
  productName,
  compact = false,
}) {
  const slides = normalizeSlides(images, fallbackUrl);
  const [activeIndex, setActiveIndex] = useState(0);
  const [zoomActive, setZoomActive] = useState(false);
  const [zoomOrigin, setZoomOrigin] = useState({ x: 50, y: 50 });
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [erroredUrls, setErroredUrls] = useState({});
  const touchStartRef = useRef(null);
  const shouldReduceMotion = useReducedMotion();

  useEffect(() => {
    setActiveIndex(0);
    setZoomActive(false);
  }, [fallbackUrl]);

  useEffect(() => {
    const next = slides[(activeIndex + 1) % slides.length];
    if (next?.url) {
      const preload = new Image();
      preload.src = next.url;
    }
  }, [activeIndex, slides]);

  const current = slides[activeIndex] || slides[0];
  const imgSrc = erroredUrls[current.url] ? fallbackUrl : current.url;

  const goPrev = () => {
    setZoomActive(false);
    setActiveIndex((prev) => (prev - 1 + slides.length) % slides.length);
  };

  const goNext = () => {
    setZoomActive(false);
    setActiveIndex((prev) => (prev + 1) % slides.length);
  };

  const handleMouseMove = (e) => {
    if (!zoomActive) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.min(100, Math.max(0, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.min(100, Math.max(0, ((e.clientY - rect.top) / rect.height) * 100));
    setZoomOrigin({ x, y });
  };

  const handleTouchStart = (e) => {
    const touch = e.touches?.[0];
    if (touch) touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleTouchEnd = (e) => {
    if (!touchStartRef.current || slides.length <= 1) return;
    const touch = e.changedTouches?.[0];
    if (!touch) return;
    const dx = touch.clientX - touchStartRef.current.x;
    const dy = touch.clientY - touchStartRef.current.y;
    touchStartRef.current = null;
    if (Math.abs(dx) > Math.abs(dy) * 1.25 && Math.abs(dx) > 36) {
      if (dx < 0) goNext();
      else goPrev();
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      goPrev();
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      goNext();
    } else if (e.key === 'Escape') {
      setZoomActive(false);
      setLightboxOpen(false);
    }
  };

  const thumbnailsEl = slides.length > 1 && (
    <div
      className={`details-thumbnails ${
        compact ? 'details-thumbnails--horizontal' : 'details-thumbnails--vertical'
      }`}
      role="tablist"
      aria-label="Product angle thumbnails"
    >
      {slides.map((slide, idx) => {
        const isActive = idx === activeIndex;
        const thumbSrc = erroredUrls[slide.url] ? fallbackUrl : slide.url;
        return (
          <button
            key={slide.id ?? idx}
            type="button"
            role="tab"
            aria-selected={isActive}
            aria-label={`View ${slide.viewLabel}`}
            className={`details-thumb-btn ${isActive ? 'active' : ''}`}
            onClick={() => {
              setActiveIndex(idx);
              setZoomActive(false);
            }}
          >
            <img src={thumbSrc} alt="" loading="lazy" />
            <span>{slide.viewLabel}</span>
          </button>
        );
      })}
    </div>
  );

  return (
    <div
      className={`details-gallery ${compact ? 'details-gallery--compact' : 'details-gallery--full'}`}
      onKeyDown={handleKeyDown}
    >
      {!compact && thumbnailsEl}

      <div
        className={`details-gallery-main ${zoomActive ? 'is-zoomed' : ''}`}
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setZoomActive(false)}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        <AnimatePresence mode="wait">
          <motion.img
            key={imgSrc}
            src={imgSrc}
            alt={`${productName} — ${current.viewLabel}`}
            className="details-gallery-main-img"
            initial={
              shouldReduceMotion
                ? { opacity: 1 }
                : { opacity: 0, scale: 0.985 }
            }
            animate={{ opacity: 1, scale: 1 }}
            exit={shouldReduceMotion ? { opacity: 1 } : { opacity: 0 }}
            transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
            style={
              zoomActive
                ? {
                    transform: 'scale(1.85)',
                    transformOrigin: `${zoomOrigin.x}% ${zoomOrigin.y}%`,
                  }
                : undefined
            }
            onClick={() => setZoomActive((z) => !z)}
            onError={() =>
              setErroredUrls((prev) => ({ ...prev, [current.url]: true }))
            }
          />
        </AnimatePresence>

        <span className="details-view-badge">
          {current.viewLabel}
          {slides.length > 1 && (
            <span className="details-view-count">
              {activeIndex + 1} of {slides.length}
            </span>
          )}
        </span>

        <div className="details-gallery-tools">
          <button
            type="button"
            className="card-circle-btn"
            onClick={() => setZoomActive((z) => !z)}
            aria-label={zoomActive ? 'Exit zoom view' : 'Zoom in on product'}
            title={zoomActive ? 'Reset Zoom' : 'Zoom'}
          >
            {zoomActive ? <ZoomOut size={16} /> : <ZoomIn size={16} />}
          </button>
          {!compact && (
            <button
              type="button"
              className="card-circle-btn"
              onClick={() => setLightboxOpen(true)}
              aria-label="Open full-screen product image viewer"
              title="Full-Screen Viewer"
            >
              <Maximize2 size={15} />
            </button>
          )}
        </div>

        {slides.length > 1 && (
          <>
            <button
              type="button"
              className="details-arrow details-arrow--prev"
              onClick={goPrev}
              aria-label="Previous product image"
            >
              <ChevronLeft size={20} />
            </button>
            <button
              type="button"
              className="details-arrow details-arrow--next"
              onClick={goNext}
              aria-label="Next product image"
            >
              <ChevronRight size={20} />
            </button>
          </>
        )}
      </div>

      {compact && thumbnailsEl}

      {/* Full-screen Lightbox Viewer */}
      {lightboxOpen && (
        <div
          className="modal-backdrop"
          onClick={() => setLightboxOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label={`${productName} full-screen gallery`}
        >
          <div
            className="modal-card"
            style={{ maxWidth: 880, padding: 22, textAlign: 'center' }}
            onClick={(e) => e.stopPropagation()}
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
          >
            <button
              type="button"
              className="icon-btn"
              onClick={() => setLightboxOpen(false)}
              aria-label="Close full-screen viewer"
              style={{ position: 'absolute', top: 14, right: 14, zIndex: 4 }}
            >
              <X size={18} />
            </button>

            <div style={{ position: 'relative', marginBottom: 14 }}>
              <img
                src={imgSrc}
                alt={`${productName} — ${current.viewLabel}`}
                style={{
                  maxHeight: '68vh',
                  marginInline: 'auto',
                  borderRadius: 'var(--radius-md)',
                }}
              />
              {slides.length > 1 && (
                <>
                  <button
                    type="button"
                    className="details-arrow details-arrow--prev"
                    onClick={goPrev}
                    aria-label="Previous image"
                  >
                    <ChevronLeft size={20} />
                  </button>
                  <button
                    type="button"
                    className="details-arrow details-arrow--next"
                    onClick={goNext}
                    aria-label="Next image"
                  >
                    <ChevronRight size={20} />
                  </button>
                </>
              )}
            </div>
            <strong style={{ color: 'var(--color-deep-rose)' }}>
              {productName} &mdash; {current.viewLabel} ({activeIndex + 1} of{' '}
              {slides.length})
            </strong>
          </div>
        </div>
      )}
    </div>
  );
}
