import { motion, useReducedMotion } from 'framer-motion';

export default function SwatchSelector({
  variants = [],
  selectedVariant,
  onSelect,
  compact = false,
  maxCompact = 5,
}) {
  const shouldReduceMotion = useReducedMotion();

  if (!Array.isArray(variants) || variants.length === 0) {
    return null;
  }

  const active = selectedVariant || variants[0];
  const visibleVariants = compact ? variants.slice(0, maxCompact) : variants;
  const remainingCount = compact ? Math.max(0, variants.length - maxCompact) : 0;

  return (
    <div className={`elare-swatch-block ${compact ? 'elare-swatch-block--compact' : ''}`}>
      {!compact ? (
        <div className="elare-swatch-header">
          <div className="elare-swatch-selected-row">
            <span className="elare-swatch-heading">Choose Your Shade</span>
            <span className="elare-swatch-active-name">
              Selected Shade: <strong>{active?.shadeName || active?.variantName}</strong>
            </span>
          </div>
          {active?.shadeDescription && (
            <p className="elare-swatch-desc">{active.shadeDescription}</p>
          )}
        </div>
      ) : (
        <div className="elare-swatch-compact-label">
          <span
            className="elare-swatch-mini-stroke"
            style={{ backgroundColor: active?.swatchColor || '#B65D78' }}
            aria-hidden="true"
          >
            {(active?.swatchImageUrl || active?.textureImageUrl) && (
              <img
                src={active.swatchImageUrl || active.textureImageUrl}
                alt=""
                className="elare-swatch-mini-stroke-img"
              />
            )}
          </span>
          <span>{active?.shadeName || active?.variantName}</span>
          {variants.length > 1 && (
            <span className="elare-swatch-count">({variants.length} shades)</span>
          )}
        </div>
      )}

      <div
        className={`elare-swatch-list ${compact ? 'elare-swatch-list--compact' : ''}`}
        role="radiogroup"
        aria-label="Product shades and variations"
      >
        {visibleVariants.map((variant) => {
          const isSelected = active?.id === variant.id;
          const isOutOfStock = Number(variant.stock ?? 0) <= 0;
          const swatchImg = variant.swatchImageUrl || variant.textureImageUrl;

          return (
            <motion.button
              key={variant.id}
              type="button"
              role="radio"
              aria-checked={isSelected}
              aria-label={`${variant.variantName}${variant.finishType ? ` (${variant.finishType})` : ''}${isOutOfStock ? ' — Out of stock' : ''}`}
              title={`${variant.variantName}${isOutOfStock ? ' (Out of stock)' : ''}`}
              className={`elare-swatch-btn elare-swatch-btn--stroke ${isSelected ? 'is-selected' : ''} ${
                isOutOfStock ? 'is-sold-out' : ''
              }`}
              whileHover={shouldReduceMotion ? undefined : { scale: 1.05 }}
              whileTap={shouldReduceMotion ? undefined : { scale: 0.96 }}
              transition={{ duration: 0.18 }}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onSelect?.(variant);
              }}
            >
              <span
                className="elare-swatch-fill"
                style={{ backgroundColor: variant.swatchColor || '#B65D78' }}
              >
                {swatchImg && (
                  <img
                    src={swatchImg}
                    alt=""
                    loading="lazy"
                    className="elare-swatch-texture-thumb"
                  />
                )}
              </span>
              {isOutOfStock && <span className="elare-swatch-slash" aria-hidden="true" />}
              {!compact && (
                <span className="elare-swatch-tooltip">{variant.shadeName || variant.variantName}</span>
              )}
            </motion.button>
          );
        })}

        {remainingCount > 0 && (
          <span className="elare-swatch-more">+{remainingCount}</span>
        )}
      </div>
    </div>
  );
}
