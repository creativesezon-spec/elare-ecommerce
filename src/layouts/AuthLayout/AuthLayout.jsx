import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

export default function AuthLayout({ children }) {
  return (
    <div className="auth-page">
      <img
        src="/images/backgrounds/auth-pastel-silk.png"
        alt=""
        className="auth-bg-image"
        aria-hidden="true"
      />
      <div className="auth-ambient-orb auth-orb-1" aria-hidden="true" />
      <div className="auth-ambient-orb auth-orb-2" aria-hidden="true" />
      <div className="auth-ambient-orb auth-orb-3" aria-hidden="true" />

      <div className="auth-top-nav">
        <Link to="/" className="auth-back-link">
          <ArrowLeft size={16} />
          Back to Boutique
        </Link>
        <Link to="/shop" className="auth-back-link">
          Explore Collection
        </Link>
      </div>

      {children}
    </div>
  );
}
