import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bell,
  Boxes,
  CheckCheck,
  ExternalLink,
  LogOut,
  Menu,
  Plus,
  ShoppingBag,
  Tag,
} from 'lucide-react';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useToast } from '../../context/ToastContext';
import { adminService } from '../../services/adminService';

export default function AdminHeader({ onOpenMobileNav }) {
  const {
    adminUser,
    adminNotifications,
    unreadAdminCount,
    hasPermission,
    adminLogout,
    refreshAdminNotifications,
  } = useAdminAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [notifOpen, setNotifOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const notifRef = useRef(null);
  const quickRef = useRef(null);

  useEffect(() => {
    const closeOutside = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) setNotifOpen(false);
      if (quickRef.current && !quickRef.current.contains(e.target)) setQuickOpen(false);
    };
    document.addEventListener('mousedown', closeOutside);
    return () => document.removeEventListener('mousedown', closeOutside);
  }, []);

  const todayLabel = new Date().toLocaleDateString('en-PH', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  const handleMarkRead = async (n) => {
    if (!n.isRead) {
      await adminService.markNotificationRead(n.id).catch(() => {});
      await refreshAdminNotifications();
    }
    setNotifOpen(false);
    if (n.linkUrl) navigate(n.linkUrl);
  };

  const handleMarkAll = async () => {
    await adminService.markAllNotificationsRead().catch(() => {});
    await refreshAdminNotifications();
  };

  const handleLogout = async () => {
    await adminLogout();
    showToast('Signed out of Elaré Admin.', 'info');
    navigate('/admin/login');
  };

  return (
    <header className="admin-header">
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <button
          type="button"
          className="icon-btn admin-mobile-toggle"
          onClick={onOpenMobileNav}
          aria-label="Open admin menu"
        >
          <Menu size={19} />
        </button>

        <div className="admin-header-welcome">
          <h1>Welcome back, Administrator!</h1>
          <p>
            Here&apos;s what&apos;s happening with your Elaré store today &bull;{' '}
            <strong>{adminUser?.fullName}</strong> ({adminUser?.roleLabel})
          </p>
        </div>
      </div>

      <div className="admin-header-actions">
        <span className="admin-date-chip">{todayLabel}</span>

        <div style={{ position: 'relative' }} ref={quickRef}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setQuickOpen((o) => !o)}
          >
            <Plus size={15} /> Quick Actions
          </button>
          {quickOpen && (
            <div className="account-dropdown" style={{ minWidth: 220, zIndex: 55 }}>
              {hasPermission('products.write') && (
                <Link to="/admin/products/new" onClick={() => setQuickOpen(false)}>
                  <Plus size={15} /> Add New Product
                </Link>
              )}
              {hasPermission('inventory.write') && (
                <Link to="/admin/inventory" onClick={() => setQuickOpen(false)}>
                  <Boxes size={15} /> Add Stock
                </Link>
              )}
              {hasPermission('orders.read') && (
                <Link to="/admin/orders" onClick={() => setQuickOpen(false)}>
                  <ShoppingBag size={15} /> View Orders
                </Link>
              )}
              {hasPermission('promotions.write') && (
                <Link to="/admin/promotions" onClick={() => setQuickOpen(false)}>
                  <Tag size={15} /> Create Promotion
                </Link>
              )}
              <Link to="/" onClick={() => setQuickOpen(false)}>
                <ExternalLink size={15} /> View Storefront
              </Link>
            </div>
          )}
        </div>

        {/* Admin Notifications */}
        <div style={{ position: 'relative' }} ref={notifRef}>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setNotifOpen((o) => !o)}
            aria-label={`Admin Notifications (${unreadAdminCount} unread)`}
          >
            <Bell size={18} />
            {unreadAdminCount > 0 && <span className="cart-count-pill">{unreadAdminCount}</span>}
          </button>

          {notifOpen && (
            <div className="account-dropdown" style={{ width: 320, maxHeight: 380, overflowY: 'auto', zIndex: 55 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 10px 8px' }}>
                <strong style={{ fontSize: '0.84rem' }}>Admin Alerts ({unreadAdminCount})</strong>
                {unreadAdminCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAll}
                    style={{
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--color-deep-rose)',
                      fontSize: '0.76rem',
                      fontWeight: 600,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                    }}
                  >
                    <CheckCheck size={14} /> Mark all read
                  </button>
                )}
              </div>
              {adminNotifications.length === 0 ? (
                <p style={{ margin: 0, padding: 12, fontSize: '0.82rem', color: 'var(--color-muted-text)' }}>
                  No alerts yet.
                </p>
              ) : (
                adminNotifications.slice(0, 12).map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => handleMarkRead(n)}
                    style={{
                      width: '100%',
                      textAlign: 'left',
                      display: 'block',
                      padding: '8px 10px',
                      borderRadius: 8,
                      border: 'none',
                      background: n.isRead ? 'transparent' : 'var(--color-light-pink)',
                      marginBottom: 4,
                    }}
                  >
                    <div style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--color-dark-text)' }}>
                      {n.title}
                    </div>
                    <div style={{ fontSize: '0.76rem', color: 'var(--color-muted-text)' }}>
                      {n.message}
                    </div>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          className="btn btn-soft btn-sm"
          onClick={handleLogout}
          title="Sign out of Admin Portal"
        >
          <LogOut size={15} /> Sign Out
        </button>
      </div>
    </header>
  );
}
