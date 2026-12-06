import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  ChevronDown,
  LogOut,
  Menu,
  Package,
  ShoppingBag,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { useToast } from '../../context/ToastContext';
import SearchBar from '../SearchBar/SearchBar';
import ElareLogo from '../common/ElareLogo';

export default function Navbar() {
  const { user, logout } = useAuth();
  const { itemCount, openDrawer } = useCart();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const accountMenuRef = useRef(null);

  const closeMobile = () => setMobileOpen(false);

  useEffect(() => {
    if (!mobileOpen) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleEsc = (e) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', handleEsc);
    };
  }, [mobileOpen]);

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target)) {
        setAccountMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const handleLogout = async () => {
    setAccountMenuOpen(false);
    closeMobile();
    await logout();
    showToast('You have signed out of your Elaré account.', 'info');
    navigate('/');
  };

  return (
    <>
      <header className="navbar">
        <div className="container navbar-inner">
          {/* Left Section: Mobile Menu Trigger + Official Elaré Logo */}
          <div className="navbar-left">
            <button
              type="button"
              className="icon-btn mobile-menu-btn"
              onClick={() => setMobileOpen(true)}
              aria-expanded={mobileOpen}
              aria-label="Open navigation menu"
            >
              <Menu size={20} />
            </button>
            <Link to="/" className="brand-link" aria-label="Elaré Home">
              <ElareLogo size="md" className="brand-logo-img" />
            </Link>
          </div>

          {/* Center Section: Spacious Navigation Links */}
          <nav className="navbar-center" aria-label="Primary navigation">
            <ul className="nav-links">
              <li>
                <NavLink to="/" end className="nav-link">
                  Home
                </NavLink>
              </li>
              <li>
                <NavLink to="/shop" className="nav-link">
                  Shop
                </NavLink>
              </li>
              <li>
                <NavLink to="/categories" className="nav-link">
                  Categories
                </NavLink>
              </li>
              <li>
                <NavLink to="/about" className="nav-link">
                  Our Philosophy
                </NavLink>
              </li>
              <li>
                <NavLink to="/contact" className="nav-link">
                  Contact
                </NavLink>
              </li>
            </ul>
          </nav>

          {/* Right Section: Search + (Authenticated: Bag & Account Menu | Public: Combined Sign In / Sign Up) */}
          <div className="nav-actions">
            <SearchBar className="nav-desktop-search" />

            {user ? (
              <>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={openDrawer}
                  aria-label={`Shopping bag with ${itemCount} items`}
                  title="Shopping Bag"
                >
                  <ShoppingBag size={19} />
                  {itemCount > 0 && <span className="cart-badge">{itemCount}</span>}
                </button>

                <div className="nav-account-wrap" ref={accountMenuRef}>
                  <button
                    type="button"
                    className="icon-btn nav-account-trigger"
                    onClick={() => setAccountMenuOpen((prev) => !prev)}
                    aria-expanded={accountMenuOpen}
                    aria-haspopup="menu"
                    aria-label="Account menu"
                    title={user.fullName}
                  >
                    <User size={18} />
                    <ChevronDown size={13} className="nav-account-caret" />
                  </button>

                  {accountMenuOpen && (
                    <div className="nav-account-dropdown" role="menu">
                      <div className="nav-account-header">
                        <strong>{user.fullName}</strong>
                        <span>{user.email}</span>
                      </div>
                      <Link
                        to="/account"
                        className="nav-dropdown-item"
                        role="menuitem"
                        onClick={() => setAccountMenuOpen(false)}
                      >
                        <User size={15} />
                        My Account
                      </Link>
                      <Link
                        to="/account?tab=orders"
                        className="nav-dropdown-item"
                        role="menuitem"
                        onClick={() => setAccountMenuOpen(false)}
                      >
                        <Package size={15} />
                        My Orders
                      </Link>
                      <button
                        type="button"
                        className="nav-dropdown-item nav-dropdown-logout"
                        role="menuitem"
                        onClick={handleLogout}
                      >
                        <LogOut size={15} />
                        Logout
                      </button>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <Link to="/login" className="nav-auth-combined-btn">
                Sign In / Sign Up
              </Link>
            )}
          </div>
        </div>
      </header>

      {mobileOpen && (
        <div
          className="mobile-nav-drawer"
          onClick={closeMobile}
          role="dialog"
          aria-modal="true"
          aria-label="Mobile Navigation"
        >
          <div
            className="mobile-nav-panel"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <span className="footer-brand-wordmark" style={{ fontSize: '1.5rem' }}>
                Elaré
              </span>
              <button
                type="button"
                className="icon-btn"
                onClick={closeMobile}
                aria-label="Close navigation menu"
              >
                <X size={18} />
              </button>
            </div>

            <SearchBar onSearchComplete={closeMobile} />

            <ul className="mobile-nav-list">
              <li>
                <NavLink to="/" end onClick={closeMobile}>
                  Home
                </NavLink>
              </li>
              <li>
                <NavLink to="/shop" onClick={closeMobile}>
                  Shop
                </NavLink>
              </li>
              <li>
                <NavLink to="/categories" onClick={closeMobile}>
                  Categories
                </NavLink>
              </li>
              <li>
                <NavLink to="/about" onClick={closeMobile}>
                  Our Philosophy
                </NavLink>
              </li>
              <li>
                <NavLink to="/contact" onClick={closeMobile}>
                  Contact
                </NavLink>
              </li>
              {user && (
                <li>
                  <NavLink to="/cart" onClick={closeMobile}>
                    Shopping Bag ({itemCount})
                  </NavLink>
                </li>
              )}
            </ul>

            <div className="mobile-nav-auth">
              {user ? (
                <>
                  <Link
                    to="/account"
                    className="btn btn-secondary btn-sm"
                    onClick={closeMobile}
                  >
                    My Account
                  </Link>
                  <Link
                    to="/account?tab=orders"
                    className="btn btn-soft btn-sm"
                    onClick={closeMobile}
                  >
                    My Orders
                  </Link>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    style={{ gridColumn: '1 / -1' }}
                    onClick={handleLogout}
                  >
                    Logout
                  </button>
                </>
              ) : (
                <Link
                  to="/login"
                  className="nav-auth-combined-btn"
                  style={{ gridColumn: '1 / -1', textAlign: 'center' }}
                  onClick={closeMobile}
                >
                  Sign In / Sign Up
                </Link>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
