import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Sparkles } from 'lucide-react';

export default function TexturePreview({ productName, variant }) {
  const shouldReduceMotion = useReducedMotion();
  const [viewMode, setViewMode] = useState('texture');

  const textureUrl = variant?.textureImageUrl || variant?.swatchImageUrl || '';
  const swatchUrl = variant?.swatchImageUrl || '';
  const applicationUrl = variant?.applicationImageUrl || '';

  const tabs = [];
  if (textureUrl) {
    tabs.push({ id: 'texture', label: 'Texture Close-Up', url: textureUrl });
  }
  if (swatchUrl && swatchUrl !== textureUrl) {
    tabs.push({ id: 'swatch', label: 'Color Swatch', url: swatchUrl });
  }
  if (applicationUrl && applicationUrl !== textureUrl && applicationUrl !== swatchUrl) {
    tabs.push({ id: 'application', label: 'Lifestyle & Finish', url: applicationUrl });
  }

  useEffect(() => {
    setViewMode('texture');
    tabs.forEach((t) => {
      const img = new Image();
      img.src = t.url;
    });
  }, [variant?.id, textureUrl]);

  if (!variant || tabs.length === 0) {
    return null;
  }

  const activeTab = tabs.find((t) => t.id === viewMode) || tabs[0];

  return (
    <section
      className="elare-texture-card"
      aria-label={`Texture preview for ${variant.shadeName || variant.variantName}`}
    >
      <div className="elare-texture-header">
        <div>
          <span className="elare-texture-eyebrow">
            <Sparkles size={13} aria-hidden="true" />
            Explore the Shade
          </span>
          <h2 className="elare-texture-title">
            {variant.shadeName || variant.variantName}
          </h2>
        </div>

        <div className="elare-texture-badges">
          {variant.finishType && (
            <span className="elare-finish-badge">{variant.finishType} Finish</span>
          )}
          <span className="elare-swatch-chip" title={variant.shadeName}>
            <span
              className="elare-swatch-chip-dot"
              style={{ backgroundColor: variant.swatchColor || '#B65D78' }}
              aria-hidden="true"
            />
            {variant.sku || variant.variantName}
          </span>
        </div>
      </div>

      {tabs.length > 1 && (
        <div className="elare-texture-tabs" role="tablist" aria-label="Texture perspective">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab.id === tab.id}
              className={`elare-texture-tab ${activeTab.id === tab.id ? 'active' : ''}`}
              onClick={() => setViewMode(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}

      <div className="elare-texture-stage">
        <AnimatePresence mode="wait">
          <motion.img
            key={`${variant.id}-${activeTab.url}`}
            src={activeTab.url}
            alt={`${productName} — ${variant.shadeName || variant.variantName} ${activeTab.label}`}
            className="elare-texture-img"
            initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, scale: 0.985 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={shouldReduceMotion ? { opacity: 1 } : { opacity: 0 }}
            transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
          />
        </AnimatePresence>

        <div className="elare-texture-caption">
          <span>
            {variant.finishType ? `${variant.finishType} texture` : 'Product texture'} &bull;{' '}
            {variant.shadeName || variant.variantName}
          </span>
        </div>
      </div>

      <p className="elare-texture-disclaimer">
        Actual shade appearance may vary slightly depending on lighting and screen settings.
      </p>
    </section>
  );
}
