import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { describeDestinationLabel } from '../../utils/navigationContext';

function normalizeImages(images, fallbackUrl) {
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

export default function ProductImageCarousel({
  images,
  fallbackUrl,
  productName,
  to,
}) {
  const slides = normalizeImages(images, fallbackUrl);
  const location = useLocation();
  const [activeIndex, setActiveIndex] = useState(0);
  const [hoverPreview, setHoverPreview] = useState(false);
  const [manualSelection, setManualSelection] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);
  const [erroredUrls, setErroredUrls] = useState({});
  const touchStartRef = useRef(null);
  const swipedRef = useRef(false);

  useEffect(() => {
    setActiveIndex(0);
    setHoverPreview(false);
    setManualSelection(false);
  }, [fallbackUrl]);

  const preloadIndex = (idx) => {
    const target = slides[idx];
    if (target?.url) {
      const img = new Image();
      img.src = target.url;
    }
  };

  const handleMouseEnter = () => {
    if (slides.length > 1) {
      preloadIndex((activeIndex + 1) % slides.length);
      if (!manualSelection && window.matchMedia?.('(hover: hover)').matches) {
        setHoverPreview(true);
      }
    }
  };

  const handleMouseLeave = () => {
    setHoverPreview(false);
  };

  const goPrev = (e) => {
    e?.preventDefault();
    e?.stopPropagation();
    setManualSelection(true);
    setHoverPreview(false);
    setActiveIndex((prev) => (prev - 1 + slides.length) % slides.length);
  };

  const goNext = (e) => {
    e?.preventDefault();
    e?.stopPropagation();
    setManualSelection(true);
    setHoverPreview(false);
    const nextIdx = (activeIndex + 1) % slides.length;
    preloadIndex((nextIdx + 1) % slides.length);
    setActiveIndex(nextIdx);
  };

  const handleTouchStart = (e) => {
    const touch = e.touches?.[0];
    if (!touch) return;
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleTouchEnd = (e) => {
    if (!touchStartRef.current || slides.length <= 1) return;
    const touch = e.changedTouches?.[0];
    if (!touch) return;
    const dx = touch.clientX - touchStartRef.current.x;
    const dy = touch.clientY - touchStartRef.current.y;
    touchStartRef.current = null;

    if (Math.abs(dx) > Math.abs(dy) * 1.25 && Math.abs(dx) > 36) {
      swipedRef.current = true;
      setTimeout(() => {
        swipedRef.current = false;
      }, 280);
      if (dx < 0) goNext();
      else goPrev();
    }
  };

  const displayIndex = hoverPreview && !manualSelection && slides.length > 1 ? 1 : activeIndex;
  const current = slides[displayIndex] || slides[0];
  const imgSrc = erroredUrls[current.url] ? fallbackUrl : current.url;

  const linkState = {
    from: `${location.pathname}${location.search}`,
    backLabel: describeDestinationLabel(location.pathname, location.search, 'Back'),
  };

  return (
    <div
      className="product-carousel-wrap"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {!isLoaded && <div className="product-carousel-skeleton skeleton-shimmer" />}

      <Link
        to={to}
        state={linkState}
        className="product-carousel-link"
        aria-label={`${productName} — ${current.viewLabel}`}
        onClick={(e) => {
          if (swipedRef.current) e.preventDefault();
        }}
      >
        <img
          key={imgSrc}
          src={imgSrc}
          alt={`${productName} — ${current.viewLabel}`}
          loading="lazy"
          className="product-carousel-img"
          onLoad={() => setIsLoaded(true)}
          onError={() => {
            setErroredUrls((prev) => ({ ...prev, [current.url]: true }));
            setIsLoaded(true);
          }}
        />
      </Link>

      {slides.length > 1 && (
        <>
          <span className="product-view-pill">
            {current.viewLabel} ({displayIndex + 1}/{slides.length})
          </span>

          <button
            type="button"
            className="product-carousel-arrow product-carousel-arrow--prev"
            onClick={goPrev}
            aria-label={`Previous angle of ${productName}`}
          >
            <ChevronLeft size={16} />
          </button>

          <button
            type="button"
            className="product-carousel-arrow product-carousel-arrow--next"
            onClick={goNext}
            aria-label={`Next angle of ${productName}`}
          >
            <ChevronRight size={16} />
          </button>

          <div
            className="product-carousel-dots"
            role="tablist"
            aria-label={`${productName} image angles`}
          >
            {slides.map((s, idx) => (
              <button
                key={s.id ?? idx}
                type="button"
                role="tab"
                aria-selected={idx === displayIndex}
                aria-label={`Show ${s.viewLabel}`}
                className={`product-carousel-dot ${idx === displayIndex ? 'active' : ''}`}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setManualSelection(true);
                  setHoverPreview(false);
                  setActiveIndex(idx);
                }}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
