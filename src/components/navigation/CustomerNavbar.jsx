import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Bell,
  ChevronDown,
  Heart,
  HelpCircle,
  LogOut,
  MapPin,
  Menu,
  Package,
  Settings,
  ShoppingBag,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { useToast } from '../../context/ToastContext';
import { customerService } from '../../services/customerService';
import SearchBar from '../SearchBar/SearchBar';
import ElareLogo from '../common/ElareLogo';

function getInitials(fullName) {
  const parts = String(fullName || 'E').trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export default function CustomerNavbar() {
  const {
    user,
    wishlistIds,
    notifications,
    unreadNotifications,
    refreshNotifications,
    logout,
  } = useAuth();
  const { itemCount, openDrawer } = useCart();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);

  const accountRef = useRef(null);
  const notifRef = useRef(null);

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
    const handleOutside = (e) => {
      if (accountRef.current && !accountRef.current.contains(e.target)) {
        setAccountOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const handleConfirmLogout = async () => {
    setConfirmLogout(false);
    setAccountOpen(false);
    closeMobile();
    await logout();
    showToast('You have been signed out. See you soon.', 'info');
    navigate('/');
  };

  const handleMarkRead = async (n) => {
    if (!n.isRead) {
      await customerService.markNotificationRead(n.id).catch(() => {});
      await refreshNotifications();
    }
    setNotifOpen(false);
    if (n.linkUrl) navigate(n.linkUrl);
  };

  return (
    <>
      <header className="navbar customer-navbar">
        <div className="container navbar-inner">
          {/* Left: Mobile Menu + Official Elaré Logo */}
          <div className="navbar-left">
            <button
              type="button"
              className="icon-btn mobile-menu-btn"
              onClick={() => setMobileOpen(true)}
              aria-expanded={mobileOpen}
              aria-label="Open customer navigation"
            >
              <Menu size={20} />
            </button>
            <Link to="/" className="brand-link" aria-label="Elaré Customer Home">
              <ElareLogo size="md" className="brand-logo-img" />
            </Link>
          </div>

          {/* Center: Authenticated Shopping Navigation */}
          <nav className="navbar-center" aria-label="Customer navigation">
            <ul className="nav-links customer-nav-links">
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
                <Link to="/shop?newArrival=true" className="nav-link">
                  New Arrivals
                </Link>
              </li>
              <li>
                <Link to="/shop?bestseller=true" className="nav-link">
                  Best Sellers
                </Link>
              </li>
              <li>
                <NavLink to="/about" className="nav-link">
                  Our Philosophy
                </NavLink>
              </li>
            </ul>
          </nav>

          {/* Right: Search, Wishlist, Shopping Bag, Notifications, Profile Dropdown */}
          <div className="nav-actions">
            <SearchBar
              className="nav-desktop-search"
              placeholder="Search beauty essentials..."
            />

            <Link
              to="/wishlist"
              className="icon-btn customer-nav-secondary-icon"
              aria-label={`Wishlist (${wishlistIds.length} saved)`}
              title="My Wishlist"
            >
              <Heart size={18} />
              {wishlistIds.length > 0 && (
                <span className="cart-badge">{wishlistIds.length}</span>
              )}
            </Link>

            <button
              type="button"
              className="icon-btn"
              onClick={openDrawer}
              aria-label={`Shopping bag with ${itemCount} items`}
              title="Shopping Bag"
            >
              <ShoppingBag size={18} />
              {itemCount > 0 && <span className="cart-badge">{itemCount}</span>}
            </button>

            {/* Notifications Dropdown */}
            <div className="nav-account-wrap customer-nav-secondary-icon" ref={notifRef}>
              <button
                type="button"
                className="icon-btn"
                onClick={() => {
                  setNotifOpen((p) => !p);
                  setAccountOpen(false);
                }}
                aria-expanded={notifOpen}
                aria-label={`Notifications (${unreadNotifications} unread)`}
                title="Notifications"
              >
                <Bell size={18} />
                {unreadNotifications > 0 && (
                  <span className="cart-badge">{unreadNotifications}</span>
                )}
              </button>

              {notifOpen && (
                <div className="nav-account-dropdown nav-notif-dropdown" role="menu">
                  <div
                    className="nav-account-header"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    <strong>Notifications</strong>
                    <Link
                      to="/notifications"
                      onClick={() => setNotifOpen(false)}
                      style={{
                        fontSize: '0.76rem',
                        color: 'var(--color-deep-rose)',
                        fontWeight: 600,
                      }}
                    >
                      View All
                    </Link>
                  </div>
                  {notifications.length === 0 ? (
                    <p
                      style={{
                        padding: '12px',
                        margin: 0,
                        fontSize: '0.84rem',
                        color: 'var(--color-muted-text)',
                      }}
                    >
                      You&apos;re all caught up.
                    </p>
                  ) : (
                    notifications.slice(0, 4).map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        className="nav-dropdown-item"
                        style={{
                          flexDirection: 'column',
                          alignItems: 'flex-start',
                          gap: 2,
                          background: n.isRead ? 'transparent' : 'var(--color-light-pink)',
                          marginBottom: 4,
                        }}
                        onClick={() => handleMarkRead(n)}
                      >
                        <strong style={{ fontSize: '0.82rem' }}>{n.title}</strong>
                        <span
                          style={{
                            fontSize: '0.75rem',
                            color: 'var(--color-muted-text)',
                            lineHeight: 1.35,
                          }}
                        >
                          {n.message}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            {/* Customer Profile Dropdown */}
            <div className="nav-account-wrap" ref={accountRef}>
              <button
                type="button"
                className="icon-btn nav-avatar-trigger"
                onClick={() => {
                  setAccountOpen((p) => !p);
                  setNotifOpen(false);
                }}
                aria-expanded={accountOpen}
                aria-haspopup="menu"
                aria-label="Customer profile menu"
                title={user?.fullName}
              >
                <span className="nav-avatar-initials">
                  {getInitials(user?.fullName)}
                </span>
                <ChevronDown size={13} />
              </button>

              {accountOpen && (
                <div className="nav-account-dropdown" role="menu">
                  <div className="nav-account-header">
                    <strong>{user?.fullName}</strong>
                    <span>{user?.email}</span>
                  </div>
                  <Link
                    to="/account"
                    className="nav-dropdown-item"
                    role="menuitem"
                    onClick={() => setAccountOpen(false)}
                  >
                    <User size={15} />
                    My Account
                  </Link>
                  <Link
                    to="/orders"
                    className="nav-dropdown-item"
                    role="menuitem"
                    onClick={() => setAccountOpen(false)}
                  >
                    <Package size={15} />
                    My Orders
                  </Link>
                  <Link
                    to="/wishlist"
                    className="nav-dropdown-item"
                    role="menuitem"
                    onClick={() => setAccountOpen(false)}
                  >
                    <Heart size={15} />
                    My Wishlist
                  </Link>
                  <Link
                    to="/addresses"
                    className="nav-dropdown-item"
                    role="menuitem"
                    onClick={() => setAccountOpen(false)}
                  >
                    <MapPin size={15} />
                    My Addresses
                  </Link>
                  <Link
                    to="/settings"
                    className="nav-dropdown-item"
                    role="menuitem"
                    onClick={() => setAccountOpen(false)}
                  >
                    <Settings size={15} />
                    Account Settings
                  </Link>
                  <Link
                    to="/help"
                    className="nav-dropdown-item"
                    role="menuitem"
                    onClick={() => setAccountOpen(false)}
                  >
                    <HelpCircle size={15} />
                    Help Center
                  </Link>
                  <button
                    type="button"
                    className="nav-dropdown-item nav-dropdown-logout"
                    role="menuitem"
                    onClick={() => {
                      setAccountOpen(false);
                      setConfirmLogout(true);
                    }}
                  >
                    <LogOut size={15} />
                    Logout
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          className="mobile-nav-drawer"
          onClick={closeMobile}
          role="dialog"
          aria-modal="true"
          aria-label="Customer Mobile Navigation"
        >
          <div className="mobile-nav-panel" onClick={(e) => e.stopPropagation()}>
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

            <SearchBar
              onSearchComplete={closeMobile}
              placeholder="Search beauty essentials..."
            />

            <ul className="mobile-nav-list" style={{ overflowY: 'auto' }}>
              <li>
                <NavLink to="/" end onClick={closeMobile}>
                  Home
                </NavLink>
              </li>
              <li>
                <NavLink to="/shop" onClick={closeMobile}>
                  Shop All
                </NavLink>
              </li>
              <li>
                <NavLink to="/categories" onClick={closeMobile}>
                  Categories
                </NavLink>
              </li>
              <li>
                <Link to="/shop?newArrival=true" onClick={closeMobile}>
                  New Arrivals
                </Link>
              </li>
              <li>
                <Link to="/shop?bestseller=true" onClick={closeMobile}>
                  Best Sellers
                </Link>
              </li>
              <li>
                <NavLink to="/about" onClick={closeMobile}>
                  Our Philosophy
                </NavLink>
              </li>
              <li>
                <NavLink to="/wishlist" onClick={closeMobile}>
                  My Wishlist ({wishlistIds.length})
                </NavLink>
              </li>
              <li>
                <NavLink to="/cart" onClick={closeMobile}>
                  Shopping Bag ({itemCount})
                </NavLink>
              </li>
              <li>
                <NavLink to="/orders" onClick={closeMobile}>
                  My Orders
                </NavLink>
              </li>
              <li>
                <NavLink to="/addresses" onClick={closeMobile}>
                  My Addresses
                </NavLink>
              </li>
              <li>
                <NavLink to="/notifications" onClick={closeMobile}>
                  Notifications ({unreadNotifications})
                </NavLink>
              </li>
              <li>
                <NavLink to="/settings" onClick={closeMobile}>
                  Account Settings
                </NavLink>
              </li>
              <li>
                <NavLink to="/help" onClick={closeMobile}>
                  Help Center
                </NavLink>
              </li>
            </ul>

            <div className="mobile-nav-auth">
              <Link
                to="/account"
                className="btn btn-secondary btn-sm"
                onClick={closeMobile}
              >
                My Account
              </Link>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  closeMobile();
                  setConfirmLogout(true);
                }}
              >
                Logout
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Logout Confirmation Modal */}
      {confirmLogout && (
        <div
          className="modal-backdrop"
          onClick={() => setConfirmLogout(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Confirm Logout"
        >
          <div
            className="modal-card"
            style={{ maxWidth: 420, textAlign: 'center' }}
            onClick={(e) => e.stopPropagation()}
          >
            <h2
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: '1.8rem',
                margin: '0 0 10px',
              }}
            >
              Sign Out of Elaré?
            </h2>
            <p style={{ color: 'var(--color-muted-text)', marginBottom: 24 }}>
              Your saved wishlist, addresses, and shopping bag remain safely
              stored in your account.
            </p>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 12 }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setConfirmLogout(false)}
              >
                Stay Signed In
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleConfirmLogout}
              >
                Confirm Logout
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
