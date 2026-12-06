import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bell,
  Heart,
  HelpCircle,
  LogOut,
  MapPin,
  MessageSquare,
  Package,
  Settings,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { customerService } from '../../services/customerService';
import { formatDate } from '../../utils/formatters';
import BackButton from '../../components/common/BackButton';

function getInitials(name) {
  const parts = String(name || 'E').trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export default function Account() {
  const { user, logout, updateUser, wishlistIds, unreadNotifications } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setFullName(user?.fullName || '');
    setPhone(user?.phone || '');
  }, [user]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await customerService.updateProfile({
        fullName: fullName.trim(),
        phone: phone.trim(),
      });
      updateUser(res.user);
      showToast('Your Elaré profile has been updated.', 'success');
    } catch (err) {
      showToast(err.message || 'Could not update profile.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    showToast('You have been signed out.', 'info');
    navigate('/');
  };

  return (
    <section className="section section-blush">
      <div className="container">
        <BackButton fallbackTo="/" fallbackLabel="Back to Home" />
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 16,
            marginBottom: 32,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <div className="account-avatar-badge">{getInitials(user?.fullName)}</div>
            <div>
              <span className="section-eyebrow">My Account</span>
              <h1 className="section-title" style={{ margin: 0 }}>
                {user?.fullName}
              </h1>
              <p style={{ margin: '2px 0 0', fontSize: '0.86rem', color: 'var(--color-muted-text)' }}>
                {user?.email} &bull; Member since {formatDate(user?.createdAt)}
              </p>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleLogout}
          >
            <LogOut size={16} />
            Sign Out
          </button>
        </div>

        <div className="two-col-detail">
          <form className="surface-card" onSubmit={handleSave}>
            <h2
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: '1.6rem',
                margin: '0 0 18px',
              }}
            >
              Personal Information
            </h2>
            <div className="form-field">
              <label className="form-label" htmlFor="acc-name">
                Full Name
              </label>
              <input
                id="acc-name"
                className="form-input"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
              />
            </div>
            <div className="form-field">
              <label className="form-label" htmlFor="acc-email">
                Email Address
              </label>
              <input
                id="acc-email"
                className="form-input"
                value={user?.email || ''}
                disabled
              />
              <span style={{ fontSize: '0.78rem', color: 'var(--color-muted-text)' }}>
                To change your email or password, visit{' '}
                <Link
                  to="/settings"
                  style={{ color: 'var(--color-deep-rose)', fontWeight: 600 }}
                >
                  Account Settings
                </Link>
                .
              </span>
            </div>
            <div className="form-field">
              <label className="form-label" htmlFor="acc-phone">
                Contact Number
              </label>
              <input
                id="acc-phone"
                type="tel"
                className="form-input"
                placeholder="+1 (555) 000-0000"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={saving}
            >
              {saving ? 'Saving...' : 'Save Personal Info'}
            </button>
          </form>

          <div className="account-hub-grid">
            <Link to="/orders" className="account-hub-card">
              <Package size={22} color="var(--color-deep-rose)" />
              <strong>My Orders</strong>
              <span>View order history &amp; track deliveries</span>
            </Link>
            <Link to="/wishlist" className="account-hub-card">
              <Heart size={22} color="var(--color-deep-rose)" />
              <strong>My Wishlist ({wishlistIds.length})</strong>
              <span>Saved beauty favorites</span>
            </Link>
            <Link to="/addresses" className="account-hub-card">
              <MapPin size={22} color="var(--color-deep-rose)" />
              <strong>My Addresses</strong>
              <span>Manage delivery addresses</span>
            </Link>
            <Link to="/reviews" className="account-hub-card">
              <MessageSquare size={22} color="var(--color-deep-rose)" />
              <strong>My Reviews</strong>
              <span>Manage your product feedback</span>
            </Link>
            <Link to="/notifications" className="account-hub-card">
              <Bell size={22} color="var(--color-deep-rose)" />
              <strong>Notifications ({unreadNotifications})</strong>
              <span>Order updates &amp; account alerts</span>
            </Link>
            <Link to="/settings" className="account-hub-card">
              <Settings size={22} color="var(--color-deep-rose)" />
              <strong>Account Settings</strong>
              <span>Password, email &amp; preferences</span>
            </Link>
            <Link to="/help" className="account-hub-card" style={{ gridColumn: '1 / -1' }}>
              <HelpCircle size={22} color="var(--color-deep-rose)" />
              <strong>Help Center &amp; Customer Support</strong>
              <span>FAQs and direct concierge support</span>
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
