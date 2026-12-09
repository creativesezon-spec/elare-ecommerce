import { motion, useReducedMotion } from 'framer-motion';
import { Sparkles } from 'lucide-react';

function isLightHex(hex) {
  const clean = String(hex || '#B65D78').replace('#', '');
  if (clean.length !== 6 && clean.length !== 3) return false;
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  if ([r, g, b].some(Number.isNaN)) return false;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.72;
}

export default function SkinSwatchComposition({
  product,
  variants = [],
  selectedVariant,
  onSelect,
}) {
  const shouldReduceMotion = useReducedMotion();

  if (!product?.swatchCompositionImage) {
    return null;
  }

  const active = selectedVariant || variants[0] || null;
  const positionedVariants = variants.filter(
    (v) =>
      v.swatchPosX !== null &&
      v.swatchPosX !== undefined &&
      v.swatchPosY !== null &&
      v.swatchPosY !== undefined
  );
  const isSkincare =
    product.categorySlug === 'skincare' || product.categorySlug === 'beauty-essentials';

  return (
    <div className="elare-skin-comp-wrap">
      <div className="elare-skin-comp-stage">
        <img
          src={product.swatchCompositionImage}
          alt={`${product.name} — realistic shades applied to skin`}
          className="elare-skin-comp-img"
        />

        {/* Real HTML/SVG interactive text overlays directly mapped to DB variants */}
        <div
          className="elare-skin-comp-overlays"
          role="radiogroup"
          aria-label={`Interactive on-skin shades for ${product.name}`}
        >
          {positionedVariants.map((variant) => {
            const isSelected = active?.id === variant.id;
            const isOutOfStock = Number(variant.stock ?? 0) <= 0;
            const useDarkText = isLightHex(variant.swatchColor);
            const angle =
              variant.swatchAngle !== null && variant.swatchAngle !== undefined
                ? Number(variant.swatchAngle)
                : -42;

            return (
              <motion.button
                key={variant.id}
                type="button"
                role="radio"
                aria-checked={isSelected}
                aria-label={`Select shade ${variant.shadeName || variant.variantName}${
                  isOutOfStock ? ' (Out of stock)' : ''
                }`}
                className={`elare-skin-stroke-hotspot ${isSelected ? 'is-selected' : ''} ${
                  useDarkText ? 'is-dark-label' : 'is-light-label'
                } ${isOutOfStock ? 'is-sold-out' : ''}`}
                style={{
                  left: `${variant.swatchPosX}%`,
                  top: `${variant.swatchPosY}%`,
                  transform: `translate(-50%, -50%) rotate(${angle}deg)`,
                }}
                whileHover={
                  shouldReduceMotion ? undefined : { scale: 1.06 }
                }
                whileTap={
                  shouldReduceMotion ? undefined : { scale: 0.97 }
                }
                transition={{ duration: 0.2 }}
                onClick={() => onSelect?.(variant)}
              >
                <span className="elare-skin-stroke-label">
                  {variant.shadeName || variant.variantName}
                </span>
                {isSelected && (
                  <span className="elare-skin-stroke-ring" aria-hidden="true" />
                )}
              </motion.button>
            );
          })}
        </div>

        <div className="elare-skin-comp-corner-hint">
          <Sparkles size={12} aria-hidden="true" />
          <span>{isSkincare ? 'On-Skin Formula Texture' : 'Tap any shade stroke to preview'}</span>
        </div>
      </div>

      <p className="elare-texture-disclaimer">
        Actual shade appearance may vary slightly depending on lighting and screen settings.
      </p>
    </div>
  );
}
