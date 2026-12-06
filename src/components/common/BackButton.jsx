import { ArrowLeft } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { resolvePreviousDestination } from '../../utils/navigationContext';

/**
 * Minimalist Elaré contextual Back navigation control.
 * Resolves originating category/search/collection context via router state
 * and persisted session navigation trail (safe across page refreshes).
 */
export default function BackButton({
  to,
  label,
  fallbackTo = '/',
  fallbackLabel = 'Back to Home',
  onClick,
  className = '',
  style,
}) {
  const navigate = useNavigate();
  const location = useLocation();

  const stateFrom = location.state?.from;
  const stateLabel = location.state?.backLabel;

  let resolvedTo = to;
  let resolvedLabel = label;

  if (!resolvedTo && !onClick) {
    if (stateFrom && stateFrom !== `${location.pathname}${location.search}`) {
      resolvedTo = stateFrom;
      resolvedLabel = resolvedLabel || stateLabel || fallbackLabel;
    } else {
      const ctx = resolvePreviousDestination(
        location.pathname,
        fallbackTo,
        fallbackLabel
      );
      resolvedTo = ctx.to;
      resolvedLabel = resolvedLabel || ctx.label;
    }
  }

  const finalLabel = resolvedLabel || fallbackLabel;

  const handlePress = () => {
    if (onClick) {
      onClick();
      return;
    }
    navigate(resolvedTo || fallbackTo);
  };

  return (
    <button
      type="button"
      onClick={handlePress}
      className={`elare-back-btn ${className}`.trim()}
      style={style}
      aria-label={finalLabel}
    >
      <ArrowLeft size={16} strokeWidth={1.9} aria-hidden="true" />
      <span>{finalLabel}</span>
    </button>
  );
}
