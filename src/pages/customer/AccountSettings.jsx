import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, Lock, LogOut, Mail, User } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { customerService } from '../../services/customerService';
import BackButton from '../../components/common/BackButton';

export default function AccountSettings() {
  const { user, updateUser, logout, refreshNotifications } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  // Profile & notification prefs
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [notifyOrders, setNotifyOrders] = useState(user?.notifyOrders ?? true);
  const [notifyPromos, setNotifyPromos] = useState(user?.notifyPromos ?? true);
  const [savingProfile, setSavingProfile] = useState(false);

  // Change password
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPw, setSavingPw] = useState(false);

  // Change email
  const [newEmail, setNewEmail] = useState('');
  const [emailPassword, setEmailPassword] = useState('');
  const [savingEmail, setSavingEmail] = useState(false);

  useEffect(() => {
    setFullName(user?.fullName || '');
    setPhone(user?.phone || '');
    setNotifyOrders(user?.notifyOrders ?? true);
    setNotifyPromos(user?.notifyPromos ?? true);
  }, [user]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await customerService.updateProfile({
        fullName: fullName.trim(),
        phone: phone.trim(),
        notifyOrders,
        notifyPromos,
      });
      updateUser(res.user);
      showToast(res.message, 'success');
    } catch (err) {
      showToast(err.message || 'Could not update settings.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setSavingPw(true);
    try {
      const res = await customerService.changePassword({
        currentPassword,
        newPassword,
        confirmPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      await refreshNotifications();
      showToast(res.message, 'success');
    } catch (err) {
      showToast(err.message || 'Unable to change password.', 'error');
    } finally {
      setSavingPw(false);
    }
  };

  const handleChangeEmail = async (e) => {
    e.preventDefault();
    setSavingEmail(true);
    try {
      const res = await customerService.changeEmail({
        newEmail: newEmail.trim(),
        password: emailPassword,
      });
      updateUser(res.user);
      setNewEmail('');
      setEmailPassword('');
      await refreshNotifications();
      showToast(res.message, 'success');
    } catch (err) {
      showToast(err.message || 'Unable to update email.', 'error');
    } finally {
      setSavingEmail(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    showToast('Signed out of Elaré.', 'info');
    navigate('/');
  };

  return (
    <section className="section section-blush">
      <div className="container">
        <BackButton fallbackTo="/account" fallbackLabel="Back to My Account" />
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 14,
            marginBottom: 28,
          }}
        >
          <div>
            <span className="section-eyebrow">Security &amp; Preferences</span>
            <h1 className="section-title">Account Settings</h1>
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleLogout}
          >
            <LogOut size={16} /> Sign Out
          </button>
        </div>

        <div className="two-col-detail">
          <form className="surface-card" onSubmit={handleSaveProfile}>
            <h2 className="settings-card-title">
              <User size={18} color="var(--color-deep-rose)" />
              Profile &amp; Contact Preferences
            </h2>
            <div className="form-field">
              <label className="form-label" htmlFor="set-name">
                Full Name
              </label>
              <input
                id="set-name"
                className="form-input"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
              />
            </div>
            <div className="form-field">
              <label className="form-label" htmlFor="set-phone">
                Contact Number
              </label>
              <input
                id="set-phone"
                className="form-input"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>

            <div
              style={{
                borderTop: '1px solid var(--color-subtle-border)',
                paddingTop: 14,
                marginTop: 14,
                marginBottom: 18,
                display: 'grid',
                gap: 10,
              }}
            >
              <strong
                style={{
                  fontSize: '0.88rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <Bell size={15} color="var(--color-deep-rose)" />
                Notification Preferences
              </strong>
              <label className="auth-checkbox-label">
                <input
                  type="checkbox"
                  checked={notifyOrders}
                  onChange={(e) => setNotifyOrders(e.target.checked)}
                />
                <span>Order confirmation and delivery status updates</span>
              </label>
              <label className="auth-checkbox-label">
                <input
                  type="checkbox"
                  checked={notifyPromos}
                  onChange={(e) => setNotifyPromos(e.target.checked)}
                />
                <span>New Elaré collection announcements</span>
              </label>
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              disabled={savingProfile}
            >
              {savingProfile ? 'Saving...' : 'Save Preferences'}
            </button>
          </form>

          <div style={{ display: 'grid', gap: 24 }}>
            <form className="surface-card" onSubmit={handleChangePassword}>
              <h2 className="settings-card-title">
                <Lock size={18} color="var(--color-deep-rose)" />
                Change Password
              </h2>
              <div className="form-field">
                <label className="form-label" htmlFor="set-cur-pw">
                  Current Password
                </label>
                <input
                  id="set-cur-pw"
                  type="password"
                  className="form-input"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                />
              </div>
              <div className="form-field">
                <label className="form-label" htmlFor="set-new-pw">
                  New Password
                </label>
                <input
                  id="set-new-pw"
                  type="password"
                  className="form-input"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                />
              </div>
              <div className="form-field">
                <label className="form-label" htmlFor="set-conf-pw">
                  Confirm New Password
                </label>
                <input
                  id="set-conf-pw"
                  type="password"
                  className="form-input"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                />
              </div>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={savingPw}
              >
                {savingPw ? 'Updating...' : 'Update Password'}
              </button>
            </form>

            <form className="surface-card" onSubmit={handleChangeEmail}>
              <h2 className="settings-card-title">
                <Mail size={18} color="var(--color-deep-rose)" />
                Update Email Address
              </h2>
              <p
                style={{
                  fontSize: '0.84rem',
                  color: 'var(--color-muted-text)',
                  marginTop: 0,
                }}
              >
                Current email: <strong>{user?.email}</strong>
              </p>
              <div className="form-field">
                <label className="form-label" htmlFor="set-new-email">
                  New Email Address
                </label>
                <input
                  id="set-new-email"
                  type="email"
                  className="form-input"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  required
                />
              </div>
              <div className="form-field">
                <label className="form-label" htmlFor="set-email-pw">
                  Confirm with Password
                </label>
                <input
                  id="set-email-pw"
                  type="password"
                  className="form-input"
                  value={emailPassword}
                  onChange={(e) => setEmailPassword(e.target.value)}
                  required
                />
              </div>
              <button
                type="submit"
                className="btn btn-secondary"
                disabled={savingEmail}
              >
                {savingEmail ? 'Verifying...' : 'Update Email'}
              </button>
            </form>
          </div>
        </div>
      </div>
    </section>
  );
}
