export default function ElareLogo({ size = 'md', className = '' }) {
  const heights = {
    sm: 32,
    md: 44,
    lg: 54,
  };
  const h = heights[size] || heights.md;

  return (
    <span
      className={`elare-logo-wordmark elare-logo--${size} ${className}`}
      style={{ display: 'inline-flex', alignItems: 'center' }}
    >
      <img
        src="/images/logo/elare-logo.svg"
        alt="Elaré"
        style={{ height: h, width: 'auto', display: 'block' }}
      />
    </span>
  );
}
