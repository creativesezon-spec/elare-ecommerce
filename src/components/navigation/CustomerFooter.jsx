import { Link } from 'react-router-dom';

export default function CustomerFooter() {
  return (
    <footer className="site-footer customer-footer">
      <div className="container">
        <div className="footer-grid customer-footer-grid">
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
                fontSize: '1.14rem',
                color: 'var(--color-deep-rose)',
              }}
            >
              Breathe in beauty. Wear Elaré.
            </p>
            <p
              style={{
                margin: '0 0 14px',
                color: 'var(--color-muted-text)',
                fontSize: '0.9rem',
                maxWidth: 300,
              }}
            >
              Your curated beauty sanctuary for gentle botanical skincare,
              luminous complexion pigments, and timeless elegance.
            </p>
            <div style={{ display: 'flex', gap: 12, fontSize: '0.84rem', fontWeight: 600 }}>
              <a
                href="https://instagram.com"
                target="_blank"
                rel="noreferrer"
                style={{ color: 'var(--color-deep-rose)' }}
              >
                Instagram
              </a>
              <span>&bull;</span>
              <a
                href="https://tiktok.com"
                target="_blank"
                rel="noreferrer"
                style={{ color: 'var(--color-deep-rose)' }}
              >
                TikTok
              </a>
              <span>&bull;</span>
              <a
                href="https://pinterest.com"
                target="_blank"
                rel="noreferrer"
                style={{ color: 'var(--color-deep-rose)' }}
              >
                Pinterest
              </a>
            </div>
          </div>

          <div>
            <h3 className="footer-heading">Shopping</h3>
            <ul className="footer-links">
              <li>
                <Link to="/shop">Shop All</Link>
              </li>
              <li>
                <Link to="/shop?newArrival=true">New Arrivals</Link>
              </li>
              <li>
                <Link to="/shop?bestseller=true">Best Sellers</Link>
              </li>
              <li>
                <Link to="/categories">Categories</Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="footer-heading">Customer Account</h3>
            <ul className="footer-links">
              <li>
                <Link to="/account">My Account</Link>
              </li>
              <li>
                <Link to="/orders">My Orders</Link>
              </li>
              <li>
                <Link to="/wishlist">My Wishlist</Link>
              </li>
              <li>
                <Link to="/tracking">Order Tracking</Link>
              </li>
              <li>
                <Link to="/addresses">My Addresses</Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="footer-heading">Customer Support</h3>
            <ul className="footer-links">
              <li>
                <Link to="/contact">Contact Us</Link>
              </li>
              <li>
                <Link to="/help">Frequently Asked Questions</Link>
              </li>
              <li>
                <Link to="/privacy">Privacy Policy</Link>
              </li>
              <li>
                <Link to="/terms">Terms and Conditions</Link>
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
