import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  ShieldAlert,
  Sparkles,
  User,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { authService } from '../../services/authService';
import { useLockoutTimer } from '../../hooks/useLockoutTimer';
import { formatCountdown } from '../../utils/formatters';
import ElareLogo from '../../components/common/ElareLogo';

export default function AuthPanel({ initialMode = 'login' }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, login, register } = useAuth();
  const { showToast } = useToast();

  const routeMode = location.pathname === '/register' ? 'register' : 'login';
  const [mode, setMode] = useState(initialMode || routeMode);
  const [showForgot, setShowForgot] = useState(false);

  // Login form state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [securityWarning, setSecurityWarning] = useState('');
  const [lockedUntil, setLockedUntil] = useState(null);

  // Register form state
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirm, setRegConfirm] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [showRegConfirm, setShowRegConfirm] = useState(false);
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [regBusy, setRegBusy] = useState(false);
  const [regError, setRegError] = useState('');

  // Forgot password state
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotBusy, setForgotBusy] = useState(false);
  const [forgotStatus, setForgotStatus] = useState('');

  const { remainingSeconds, isLocked } = useLockoutTimer(lockedUntil);

  useEffect(() => {
    setMode(routeMode);
  }, [routeMode]);

  useEffect(() => {
    if (lockedUntil && !isLocked && remainingSeconds === 0) {
      setLockedUntil(null);
      setLoginError('');
      setSecurityWarning(
        'Lockout period has expired. You may attempt to sign in again.'
      );
    }
  }, [lockedUntil, isLocked, remainingSeconds]);

  useEffect(() => {
    if (user) {
      const redirectTo = location.state?.from || '/';
      navigate(redirectTo, { replace: true });
    }
  }, [user, navigate, location.state]);

  const switchMode = (targetMode) => {
    setShowForgot(false);
    setMode(targetMode);
    const targetPath = targetMode === 'register' ? '/register' : '/login';
    if (location.pathname !== targetPath) {
      navigate(targetPath, { replace: false, state: location.state });
    }
  };

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    if (isLocked || loginBusy) return;

    setLoginError('');
    setSecurityWarning('');
    setLoginBusy(true);

    try {
      await login({
        email: loginEmail.trim(),
        password: loginPassword,
        rememberMe,
      });
      showToast('Welcome back to Elaré.', 'success');
      const redirectTo = location.state?.from || '/';
      navigate(redirectTo, { replace: true });
    } catch (err) {
      const data = err.data || {};
      if (err.status === 423 || data.locked) {
        setLockedUntil(
          data.lockedUntil ||
          new Date(Date.now() + (data.retryAfterSeconds || 180) * 1000).toISOString()
        );
        setLoginError(err.message);
        setSecurityWarning('');
      } else {
        setLoginError(err.message || 'Invalid email or password.');
        if (data.warning) {
          setSecurityWarning(data.warning);
        }
      }
    } finally {
      setLoginBusy(false);
    }
  };

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    if (regBusy) return;

    setRegError('');
    if (regPassword !== regConfirm) {
      setRegError('Passwords do not match.');
      return;
    }
    if (!agreeTerms) {
      setRegError('Please agree to the Terms and Conditions to continue.');
      return;
    }

    setRegBusy(true);
    try {
      await register({
        fullName: regName.trim(),
        email: regEmail.trim(),
        password: regPassword,
        confirmPassword: regConfirm,
        agreeTerms,
      });
      showToast('Welcome to Elaré! Your account is ready.', 'success');
      navigate('/', { replace: true });
    } catch (err) {
      setRegError(err.message || 'Could not complete registration.');
    } finally {
      setRegBusy(false);
    }
  };

  const handleForgotSubmit = async (e) => {
    e.preventDefault();
    if (forgotBusy) return;
    setForgotBusy(true);
    setForgotStatus('');
    try {
      const res = await authService.forgotPassword(forgotEmail.trim());
      setForgotStatus(res.message);
    } catch (err) {
      setForgotStatus(err.message || 'Unable to process reset request.');
    } finally {
      setForgotBusy(false);
    }
  };

  const isRegister = mode === 'register';

  return (
    <section
      className={`auth-glass-card ${isRegister ? 'is-register' : 'is-login'}`}
      aria-label="Elaré Authentication"
    >
      {/* LEFT SIDE — WELCOME PANEL */}
      <div className="auth-welcome-viewport">
        <div className="auth-slide-track">
          {/* Login Welcome Slide */}
          <div
            className="auth-welcome-slide auth-welcome-slide--login"
            aria-hidden={isRegister}
          >
            <div className="auth-welcome-top">
              <div className="auth-decor-cluster">
                <span className="auth-pearl animate-float-slow">
                  <Sparkles size={18} />
                </span>
                <span className="auth-decor-pill">Maison Elaré</span>
              </div>
              <h1 className="auth-welcome-title">Welcome Back to Elaré</h1>
              <p className="auth-welcome-copy">
                Your beauty journey continues. Sign in to rediscover your
                favorite beauty essentials.
              </p>

              <div className="auth-welcome-visual">
                <img
                  src="/images/banners/hero-cosmetics.png"
                  alt="Elaré luxury cosmetics studio collection"
                />
                <span className="auth-visual-caption">
                  Breathe in beauty. Wear Elaré.
                </span>
              </div>

              <ul className="auth-welcome-highlights">
                <li>
                  <CheckCircle2 size={15} color="var(--color-deep-rose)" />
                  <span>Saved beauty bag, wishlist &amp; order tracking</span>
                </li>
                <li>
                  <CheckCircle2 size={15} color="var(--color-deep-rose)" />
                  <span>Early access to rose-infused collections</span>
                </li>
              </ul>
            </div>

            <div className="auth-welcome-switch">
              <p>New to Elaré Cosmetics?</p>
              <button
                type="button"
                className="auth-glass-btn"
                onClick={() => switchMode('register')}
                tabIndex={isRegister ? -1 : 0}
              >
                Create an Account
                <ArrowRight size={15} />
              </button>
            </div>
          </div>

          {/* Registration Welcome Slide */}
          <div
            className="auth-welcome-slide auth-welcome-slide--register"
            aria-hidden={!isRegister}
          >
            <div className="auth-welcome-top">
              <div className="auth-decor-cluster">
                <span className="auth-pearl animate-float-slow">
                  <Sparkles size={18} />
                </span>
                <span className="auth-decor-pill">Elaré Circle</span>
              </div>
              <h1 className="auth-welcome-title">Begin Your Elaré Journey</h1>
              <p className="auth-welcome-copy">
                Discover beauty, embrace elegance, and become part of the Elaré
                community.
              </p>

              <div className="auth-welcome-visual">
                <img
                  src="/images/banners/promo-collection.png"
                  alt="Elaré skincare and rose makeup flat-lay"
                />
                <span className="auth-visual-caption">
                  Breathe in beauty. Wear Elaré.
                </span>
              </div>

              <ul className="auth-welcome-highlights">
                <li>
                  <CheckCircle2 size={15} color="var(--color-deep-rose)" />
                  <span>Curated wishlist &amp; synced beauty bag</span>
                </li>
                <li>
                  <CheckCircle2 size={15} color="var(--color-deep-rose)" />
                  <span>Member-only privileges &amp; shade edits</span>
                </li>
              </ul>
            </div>

            <div className="auth-welcome-switch">
              <p>Already part of Elaré?</p>
              <button
                type="button"
                className="auth-glass-btn"
                onClick={() => switchMode('login')}
                tabIndex={isRegister ? 0 : -1}
              >
                Sign In to Your Account
                <ArrowRight size={15} />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* RIGHT SIDE — AUTHENTICATION FORM */}
      <div className="auth-form-viewport">
        <div className="auth-slide-track">
          {/* Login Form Slide */}
          <div
            className="auth-form-slide auth-form-slide--login"
            aria-hidden={isRegister}
          >
            <div className="auth-form-brand">
              <ElareLogo size="sm" />
              <div className="auth-mode-tabs" role="tablist" aria-label="Authentication mode">
                <button
                  type="button"
                  role="tab"
                  aria-selected={!isRegister}
                  className={`auth-mode-tab ${!isRegister ? 'active' : ''}`}
                  onClick={() => switchMode('login')}
                  tabIndex={isRegister ? -1 : 0}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={isRegister}
                  className={`auth-mode-tab ${isRegister ? 'active' : ''}`}
                  onClick={() => switchMode('register')}
                  tabIndex={isRegister ? -1 : 0}
                >
                  Sign Up
                </button>
              </div>
            </div>

            {showForgot ? (
              <div className="animate-fade-in">
                <h2 className="auth-form-title">Reset Password</h2>
                <p className="auth-form-subtitle">
                  Enter your email address and we will prepare a secure reset
                  link.
                </p>

                <form onSubmit={handleForgotSubmit}>
                  <div className="auth-input-group">
                    <label className="auth-input-label" htmlFor="forgot-email">
                      Email Address
                    </label>
                    <div className="auth-input-wrap">
                      <Mail size={17} className="auth-input-icon" />
                      <input
                        id="forgot-email"
                        type="email"
                        className="auth-input"
                        placeholder="you@example.com"
                        value={forgotEmail}
                        onChange={(e) => setForgotEmail(e.target.value)}
                        required
                      />
                    </div>
                  </div>

                  {forgotStatus && (
                    <div className="auth-alert auth-alert--warning" role="status">
                      <span>{forgotStatus}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    className="btn btn-primary auth-submit-btn"
                    disabled={forgotBusy}
                  >
                    {forgotBusy ? 'Preparing Link...' : 'Request Reset Link'}
                  </button>
                </form>

                <p className="auth-switch-footer">
                  Remembered your password?{' '}
                  <button
                    type="button"
                    className="auth-link-btn"
                    onClick={() => {
                      setShowForgot(false);
                      setForgotStatus('');
                    }}
                  >
                    Return to Sign In
                  </button>
                </p>
              </div>
            ) : (
              <>
                <h2 className="auth-form-title">Welcome Back!</h2>
                <p className="auth-form-subtitle">
                  Sign in with your email and password to continue.
                </p>

                {isLocked && (
                  <div
                    className="auth-alert auth-alert--locked"
                    role="alert"
                    aria-live="assertive"
                  >
                    <ShieldAlert size={20} style={{ flexShrink: 0, marginTop: 2 }} />
                    <div>
                      <strong>Account Temporarily Locked</strong>
                      <div>
                        Too many failed attempts. Login is disabled until the
                        security timer expires.
                      </div>
                      <span className="auth-lockout-timer">
                        Try again in {formatCountdown(remainingSeconds)}
                      </span>
                    </div>
                  </div>
                )}

                {!isLocked && securityWarning && (
                  <div className="auth-alert auth-alert--warning" role="alert">
                    <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                    <span>{securityWarning}</span>
                  </div>
                )}

                {!isLocked && loginError && (
                  <div className="auth-alert auth-alert--error" role="alert">
                    <span>{loginError}</span>
                  </div>
                )}

                <form onSubmit={handleLoginSubmit} noValidate>
                  <div className="auth-input-group">
                    <label className="auth-input-label" htmlFor="login-email">
                      Email Address
                    </label>
                    <div className="auth-input-wrap">
                      <Mail size={17} className="auth-input-icon" />
                      <input
                        id="login-email"
                        type="email"
                        className="auth-input"
                        placeholder="claire@elarebeauty.com"
                        autoComplete="email"
                        value={loginEmail}
                        onChange={(e) => setLoginEmail(e.target.value)}
                        required
                        tabIndex={isRegister ? -1 : 0}
                      />
                    </div>
                  </div>

                  <div className="auth-input-group">
                    <label className="auth-input-label" htmlFor="login-password">
                      Password
                    </label>
                    <div className="auth-input-wrap">
                      <Lock size={17} className="auth-input-icon" />
                      <input
                        id="login-password"
                        type={showLoginPassword ? 'text' : 'password'}
                        className="auth-input"
                        placeholder="Enter your password"
                        autoComplete="current-password"
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        required
                        tabIndex={isRegister ? -1 : 0}
                      />
                      <button
                        type="button"
                        className="auth-eye-btn"
                        onClick={() => setShowLoginPassword((prev) => !prev)}
                        aria-label={
                          showLoginPassword ? 'Hide password' : 'Show password'
                        }
                        tabIndex={isRegister ? -1 : 0}
                      >
                        {showLoginPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                      </button>
                    </div>
                  </div>

                  <div className="auth-options-row">
                    <label className="auth-checkbox-label">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        tabIndex={isRegister ? -1 : 0}
                      />
                      <span>Remember Me</span>
                    </label>

                    <button
                      type="button"
                      className="auth-link-btn"
                      onClick={() => {
                        setForgotEmail(loginEmail);
                        setShowForgot(true);
                      }}
                      tabIndex={isRegister ? -1 : 0}
                    >
                      Forgot Password?
                    </button>
                  </div>

                  <button
                    type="submit"
                    className="btn btn-primary auth-submit-btn"
                    disabled={isLocked || loginBusy}
                    tabIndex={isRegister ? -1 : 0}
                  >
                    {isLocked
                      ? `Locked (${formatCountdown(remainingSeconds)})`
                      : loginBusy
                        ? 'Signing In...'
                        : 'Login'}
                  </button>
                </form>

                <p className="auth-switch-footer">
                  Don&apos;t have an account?{' '}
                  <button
                    type="button"
                    className="auth-link-btn"
                    onClick={() => switchMode('register')}
                    tabIndex={isRegister ? -1 : 0}
                  >
                    Sign Up
                  </button>
                </p>
              </>
            )}
          </div>

          {/* Registration Form Slide */}
          <div
            className="auth-form-slide auth-form-slide--register"
            aria-hidden={!isRegister}
          >
            <div className="auth-form-brand">
              <ElareLogo size="sm" />
              <div className="auth-mode-tabs" role="tablist" aria-label="Authentication mode">
                <button
                  type="button"
                  role="tab"
                  aria-selected={!isRegister}
                  className={`auth-mode-tab ${!isRegister ? 'active' : ''}`}
                  onClick={() => switchMode('login')}
                  tabIndex={isRegister ? 0 : -1}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={isRegister}
                  className={`auth-mode-tab ${isRegister ? 'active' : ''}`}
                  onClick={() => switchMode('register')}
                  tabIndex={isRegister ? 0 : -1}
                >
                  Sign Up
                </button>
              </div>
            </div>

            <h2 className="auth-form-title">Create Your Account</h2>
            <p className="auth-form-subtitle">
              Begin your luxury skincare &amp; beauty experience with Elaré.
            </p>

            {regError && (
              <div className="auth-alert auth-alert--error" role="alert">
                <span>{regError}</span>
              </div>
            )}

            <form onSubmit={handleRegisterSubmit} noValidate>
              <div className="auth-input-group">
                <label className="auth-input-label" htmlFor="reg-name">
                  Full Name
                </label>
                <div className="auth-input-wrap">
                  <User size={17} className="auth-input-icon" />
                  <input
                    id="reg-name"
                    type="text"
                    className="auth-input"
                    placeholder="Claire Laurent"
                    autoComplete="name"
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    required
                    tabIndex={isRegister ? 0 : -1}
                  />
                </div>
              </div>

              <div className="auth-input-group">
                <label className="auth-input-label" htmlFor="reg-email">
                  Email Address
                </label>
                <div className="auth-input-wrap">
                  <Mail size={17} className="auth-input-icon" />
                  <input
                    id="reg-email"
                    type="email"
                    className="auth-input"
                    placeholder="you@example.com"
                    autoComplete="email"
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    required
                    tabIndex={isRegister ? 0 : -1}
                  />
                </div>
              </div>

              <div className="auth-password-pair">
                <div className="auth-input-group">
                  <label className="auth-input-label" htmlFor="reg-password">
                    Password
                  </label>
                  <div className="auth-input-wrap">
                    <Lock size={17} className="auth-input-icon" />
                    <input
                      id="reg-password"
                      type={showRegPassword ? 'text' : 'password'}
                      className="auth-input"
                      placeholder="8+ chars, upper &amp; number"
                      autoComplete="new-password"
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      required
                      tabIndex={isRegister ? 0 : -1}
                    />
                    <button
                      type="button"
                      className="auth-eye-btn"
                      onClick={() => setShowRegPassword((prev) => !prev)}
                      aria-label={
                        showRegPassword ? 'Hide password' : 'Show password'
                      }
                      tabIndex={isRegister ? 0 : -1}
                    >
                      {showRegPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </div>
                </div>

                <div className="auth-input-group">
                  <label className="auth-input-label" htmlFor="reg-confirm">
                    Confirm Password
                  </label>
                  <div className="auth-input-wrap">
                    <Lock size={17} className="auth-input-icon" />
                    <input
                      id="reg-confirm"
                      type={showRegConfirm ? 'text' : 'password'}
                      className="auth-input"
                      placeholder="Repeat password"
                      autoComplete="new-password"
                      value={regConfirm}
                      onChange={(e) => setRegConfirm(e.target.value)}
                      required
                      tabIndex={isRegister ? 0 : -1}
                    />
                    <button
                      type="button"
                      className="auth-eye-btn"
                      onClick={() => setShowRegConfirm((prev) => !prev)}
                      aria-label={
                        showRegConfirm
                          ? 'Hide confirm password'
                          : 'Show confirm password'
                      }
                      tabIndex={isRegister ? 0 : -1}
                    >
                      {showRegConfirm ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </div>
                </div>
              </div>
              <div className="password-strength-hint" style={{ marginTop: -6, marginBottom: 12 }}>
                Use 8+ characters with uppercase, lowercase, and a number.
              </div>

              <div className="auth-options-row">
                <label className="auth-checkbox-label">
                  <input
                    type="checkbox"
                    checked={agreeTerms}
                    onChange={(e) => setAgreeTerms(e.target.checked)}
                    tabIndex={isRegister ? 0 : -1}
                  />
                  <span>
                    I agree to the Elaré Terms &amp; Conditions and Privacy Policy.
                  </span>
                </label>
              </div>

              <button
                type="submit"
                className="btn btn-primary auth-submit-btn"
                disabled={regBusy}
                tabIndex={isRegister ? 0 : -1}
              >
                {regBusy ? 'Creating Account...' : 'Create Account'}
              </button>
            </form>

            <p className="auth-switch-footer">
              Already have an account?{' '}
              <button
                type="button"
                className="auth-link-btn"
                onClick={() => switchMode('login')}
                tabIndex={isRegister ? 0 : -1}
              >
                Sign In
              </button>
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
