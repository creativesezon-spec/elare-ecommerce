import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff, Lock, Mail, ShieldCheck } from 'lucide-react';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useToast } from '../../context/ToastContext';
import { adminService } from '../../services/adminService';
import { useLockoutTimer } from '../../hooks/useLockoutTimer';
import { formatCountdown } from '../../utils/formatters';
import ElareLogo from '../../components/common/ElareLogo';

export default function AdminLogin() {
  const { adminUser, adminLogin } = useAdminAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const [lockedUntil, setLockedUntil] = useState(null);

  const [showForgot, setShowForgot] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotStatus, setForgotStatus] = useState('');

  const { remainingSeconds, isLocked } = useLockoutTimer(lockedUntil);

  useEffect(() => {
    if (adminUser) {
      navigate(location.state?.from || '/admin/dashboard', { replace: true });
    }
  }, [adminUser, navigate, location.state]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (busy || isLocked) return;
    setError('');
    setWarning('');
    setBusy(true);
    try {
      await adminLogin({ email: email.trim(), password, rememberMe });
      showToast('Signed in to Elaré Admin Management.', 'success');
      navigate('/admin/dashboard', { replace: true });
    } catch (err) {
      const data = err.data || {};
      if (err.status === 423 || data.locked) {
        setLockedUntil(
          data.lockedUntil ||
            new Date(Date.now() + (data.retryAfterSeconds || 180) * 1000).toISOString()
        );
      } else if (data.warning) {
        setWarning(data.warning);
      }
      setError(err.message || 'Invalid administrator credentials.');
    } finally {
      setBusy(false);
    }
  };

  const handleForgot = async (e) => {
    e.preventDefault();
    setForgotStatus('');
    try {
      const res = await adminService.forgotPassword(forgotEmail.trim());
      setForgotStatus(res.message);
    } catch (err) {
      setForgotStatus(err.message || 'Could not process request.');
    }
  };

  return (
    <div className="admin-login-page">
      <div style={{ width: 'min(880px, 100%)' }}>
        <div style={{ marginBottom: 14 }}>
          <Link to="/" className="elare-back-btn" style={{ marginBottom: 0 }}>
            <ArrowLeft size={16} /> Return to Elaré Storefront
          </Link>
        </div>

        <section className="admin-login-card" aria-label="Administrator Sign In">
          <div className="admin-login-aside">
            <div>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '5px 12px',
                  borderRadius: 'var(--radius-pill)',
                  background: 'rgba(255,255,255,0.16)',
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  letterSpacing: '0.12em',
                  textTransform: 'uppercase',
                  marginBottom: 18,
                }}
              >
                <ShieldCheck size={14} /> Protected Operations Portal
              </span>
              <h1 style={{ fontFamily: 'var(--font-display)', fontSize: '2.2rem', margin: '0 0 12px', lineHeight: 1.1 }}>
                Elaré Admin Management System
              </h1>
              <p style={{ margin: 0, opacity: 0.9, fontSize: '0.92rem', lineHeight: 1.6 }}>
                Centralized command portal for catalog curation, inventory replenishment,
                PHP order reconciliation, CMS publishing, and role-based team operations.
              </p>
            </div>

            <div style={{ fontSize: '0.82rem', opacity: 0.85, borderTop: '1px solid rgba(255,255,255,0.22)', paddingTop: 16 }}>
              <strong>Notice:</strong> Public administrator registration is disabled. Staff accounts
              are provisioned exclusively by a Super Administrator.
            </div>
          </div>

          <div className="admin-login-form-wrap">
            <div style={{ marginBottom: 18 }}>
              <ElareLogo size="sm" />
            </div>

            {!showForgot ? (
              <>
                <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.85rem', margin: '0 0 4px' }}>
                  Administrator Sign In
                </h2>
                <p style={{ margin: '0 0 18px', fontSize: '0.86rem', color: 'var(--color-muted-text)' }}>
                  Enter your provisioned Elaré staff credentials to continue.
                </p>

                {error && (
                  <div className={`auth-alert ${isLocked ? 'auth-alert--locked' : 'auth-alert--error'}`} role="alert">
                    <div>
                      <div>{error}</div>
                      {isLocked && (
                        <span className="auth-lockout-timer">
                          Retry in {formatCountdown(remainingSeconds)}
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {warning && !isLocked && (
                  <div className="auth-alert auth-alert--warning" role="status">
                    <span>{warning}</span>
                  </div>
                )}

                <form onSubmit={handleSubmit} noValidate>
                  <div className="auth-input-group">
                    <label className="auth-input-label" htmlFor="admin-email">
                      Administrator Email
                    </label>
                    <div className="auth-input-wrap">
                      <Mail size={16} className="auth-input-icon" />
                      <input
                        id="admin-email"
                        type="email"
                        className="auth-input"
                        placeholder="admin@elarebeauty.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        required
                      />
                    </div>
                  </div>

                  <div className="auth-input-group">
                    <label className="auth-input-label" htmlFor="admin-pw">
                      Password
                    </label>
                    <div className="auth-input-wrap">
                      <Lock size={16} className="auth-input-icon" />
                      <input
                        id="admin-pw"
                        type={showPw ? 'text' : 'password'}
                        className="auth-input"
                        placeholder="Enter password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required
                      />
                      <button
                        type="button"
                        className="auth-eye-btn"
                        onClick={() => setShowPw((s) => !s)}
                        aria-label={showPw ? 'Hide password' : 'Show password'}
                      >
                        {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </div>

                  <div className="auth-options-row">
                    <label className="auth-checkbox-label">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                      />
                      <span>Remember admin session</span>
                    </label>

                    <button
                      type="button"
                      className="auth-link-btn"
                      onClick={() => setShowForgot(true)}
                    >
                      Forgot Password?
                    </button>
                  </div>

                  <button
                    type="submit"
                    className="btn btn-primary auth-submit-btn"
                    disabled={busy || isLocked}
                  >
                    {busy ? 'Authenticating...' : 'Sign In to Admin Portal'}
                  </button>
                </form>
              </>
            ) : (
              <div>
                <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.75rem', margin: '0 0 6px' }}>
                  Reset Staff Credentials
                </h2>
                <p style={{ margin: '0 0 16px', fontSize: '0.86rem', color: 'var(--color-muted-text)' }}>
                  Enter your administrator email to submit a verified password reset request.
                </p>
                {forgotStatus && (
                  <div className="auth-alert auth-alert--warning" role="status">
                    <span>{forgotStatus}</span>
                  </div>
                )}
                <form onSubmit={handleForgot}>
                  <div className="auth-input-group">
                    <label className="auth-input-label" htmlFor="forgot-admin-email">
                      Administrator Email
                    </label>
                    <input
                      id="forgot-admin-email"
                      type="email"
                      className="form-input"
                      value={forgotEmail}
                      onChange={(e) => setForgotEmail(e.target.value)}
                      required
                    />
                  </div>
                  <div style={{ display: 'flex', gap: 10 }}>
                    <button type="submit" className="btn btn-primary">
                      Request Reset
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => {
                        setShowForgot(false);
                        setForgotStatus('');
                      }}
                    >
                      Back to Login
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
