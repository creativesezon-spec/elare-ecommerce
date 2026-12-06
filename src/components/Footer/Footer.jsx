import { Link } from 'react-router-dom';

export default function Footer() {
  return (
    <footer className="site-footer">
      <div className="container">
        <div className="footer-grid">
          <div>
            <div style={{ marginBottom: 10 }}>
              <Link to="/" className="footer-brand-wordmark">
                Elaré
              </Link>
            </div>
            <p
              style={{
                margin: '0 0 8px',
                fontFamily: 'var(--font-display)',
                fontStyle: 'italic',
                fontSize: '1.12rem',
                color: 'var(--color-deep-rose)',
              }}
            >
              Breathe in beauty. Wear Elaré.
            </p>
            <p
              style={{
                margin: 0,
                color: 'var(--color-muted-text)',
                fontSize: '0.9rem',
                maxWidth: 320,
              }}
            >
              Thoughtfully crafted skincare, luminous pigments, and everyday
              beauty rituals designed to celebrate your individuality.
            </p>
          </div>

          <div>
            <h3 className="footer-heading">Boutique</h3>
            <ul className="footer-links">
              <li>
                <Link to="/shop">All Products</Link>
              </li>
              <li>
                <Link to="/shop?category=skincare">Skincare</Link>
              </li>
              <li>
                <Link to="/shop?category=face-makeup">Face Makeup</Link>
              </li>
              <li>
                <Link to="/shop?category=lip-products">Lip Products</Link>
              </li>
              <li>
                <Link to="/shop?category=eye-makeup">Eye Makeup</Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="footer-heading">Maison Elaré</h3>
            <ul className="footer-links">
              <li>
                <Link to="/about">Our Philosophy</Link>
              </li>
              <li>
                <Link to="/categories">Collections</Link>
              </li>
              <li>
                <Link to="/contact">Concierge &amp; Contact</Link>
              </li>
              <li>
                <Link to="/account">My Account</Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="footer-heading">Client Care</h3>
            <ul className="footer-links">
              <li>
                <Link to="/login">Sign In</Link>
              </li>
              <li>
                <Link to="/register">Sign Up</Link>
              </li>
              <li>
                <Link to="/cart">Shopping Bag</Link>
              </li>
              <li>
                <span>gelacanceranandrade@gmail.com</span>
              </li>
            </ul>
          </div>
        </div>

        <div className="footer-bottom">
          <span>
            &copy; {new Date().getFullYear()} Elaré Cosmetics. All rights reserved.
          </span>
          <span>Breathe in beauty. Wear Elaré.</span>
        </div>
      </div>
    </footer>
  );
}
