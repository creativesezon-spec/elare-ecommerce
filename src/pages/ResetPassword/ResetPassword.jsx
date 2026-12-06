import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff, Lock } from 'lucide-react';
import AuthLayout from '../../layouts/AuthLayout/AuthLayout';
import { authService } from '../../services/authService';
import { useToast } from '../../context/ToastContext';
import ElareLogo from '../../components/common/ElareLogo';

export default function ResetPassword() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await authService.resetPassword({
        token,
        newPassword,
        confirmPassword,
      });
      showToast(res.message, 'success');
      navigate('/login');
    } catch (err) {
      setError(err.message || 'Unable to reset password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout>
      <div
        className="auth-glass-card"
        style={{
          gridTemplateColumns: '1fr',
          maxWidth: 480,
          padding: '38px 34px',
          position: 'relative',
          zIndex: 2,
        }}
      >
        <div style={{ position: 'relative', zIndex: 1 }}>
          <div style={{ marginBottom: 18 }}>
            <ElareLogo size="sm" />
          </div>
          <h1 className="auth-form-title">Set New Password</h1>
          <p className="auth-form-subtitle">
            Choose a strong new password for your Elaré account.
          </p>

          {error && (
            <div className="auth-alert auth-alert--error" role="alert">
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit}>
            <div className="auth-input-group">
              <label className="auth-input-label" htmlFor="reset-new-pw">
                New Password
              </label>
              <div className="auth-input-wrap">
                <Lock size={17} className="auth-input-icon" />
                <input
                  id="reset-new-pw"
                  type={showPw ? 'text' : 'password'}
                  className="auth-input"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  className="auth-eye-btn"
                  onClick={() => setShowPw((p) => !p)}
                  aria-label="Toggle password visibility"
                >
                  {showPw ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>

            <div className="auth-input-group">
              <label className="auth-input-label" htmlFor="reset-confirm-pw">
                Confirm New Password
              </label>
              <div className="auth-input-wrap">
                <Lock size={17} className="auth-input-icon" />
                <input
                  id="reset-confirm-pw"
                  type={showPw ? 'text' : 'password'}
                  className="auth-input"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                />
              </div>
            </div>

            <button
              type="submit"
              className="btn btn-primary auth-submit-btn"
              disabled={busy || !token}
            >
              {busy ? 'Updating...' : 'Update Password'}
            </button>
          </form>

          <p className="auth-switch-footer">
            <Link to="/login" className="auth-link-btn">
              Back to Sign In
            </Link>
          </p>
        </div>
      </div>
    </AuthLayout>
  );
}
