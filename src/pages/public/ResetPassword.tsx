import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import AuthLayout from '../../components/auth/AuthLayout';
import { PasswordField, PasswordRules } from '../../components/auth/AuthFields';
import { passwordResetApi } from '../../api/passwordResetApi';
import { isStrongPassword } from '../../utils/passwordPolicy';
import { useFieldErrors } from '../../utils/fieldErrors';

// AGF-S2-13A: opened from the emailed link /auth/reset-password#token=…  The token lives in the URL fragment (never
// sent to a server); it is kept in memory only and removed from the address bar straight away.

function tokenFrom(hash: string): string {
  const match = /(?:^#|&)token=([^&]+)/.exec(hash);
  return match ? decodeURIComponent(match[1]) : '';
}

export default function ResetPassword() {
  const location = useLocation();
  const navigate = useNavigate();
  const [token] = useState(() => tokenFrom(location.hash));
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);
  const [state, setState] = useState<'form' | 'done' | 'invalid'>(() => (tokenFrom(location.hash) ? 'form' : 'invalid'));
  const [error, setError] = useState('');
  const serverErrors = useFieldErrors(); // AGF-S2-11

  // Take the token out of the address bar and history
  useEffect(() => {
    if (location.hash) navigate(location.pathname, { replace: true });
  }, [location.hash, location.pathname, navigate]);

  const mismatch = confirm.length > 0 && confirm !== password;
  const ready = isStrongPassword(password) && confirm === password && !saving;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    setSaving(true);
    setError('');
    try {
      await passwordResetApi.reset(token, password);
      setState('done');
    } catch (err) {
      const code = (err as { response?: { data?: { code?: string } } })?.response?.data?.code;
      if (code === 'RESET_LINK_INVALID') {
        setState('invalid');
      } else {
        setError(serverErrors.apply(err, { newPassword: password }, "Couldn't change the password. Please try again.") ?? '');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <AuthLayout>
      <h1>Set a new password</h1>

      {state === 'done' && (
        <div className="au-stack">
          <p role="status" className="au-note au-good">Your password has been changed. Sign in with your new password.</p>
          <Link to="/auth/login" className="au-button au-wide">Sign in</Link>
        </div>
      )}

      {state === 'invalid' && (
        <div className="au-stack">
          <p className="au-note au-warn">This reset link is invalid or has expired.</p>
          <p className="au-text">Links work once and expire after 30 minutes.</p>
          <Link to="/auth/forgot-password" className="au-button au-wide">Request a new link</Link>
        </div>
      )}

      {state === 'form' && (
        <form onSubmit={submit} className="au-stack">
          {error && <p role="alert" className="au-note au-bad">{error}</p>}
          <PasswordField
            label="New password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={serverErrors.errorFor('newPassword', password)}
            help={<PasswordRules password={password} />}
          />
          <PasswordField
            label="Confirm new password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            error={mismatch ? "Passwords don't match" : undefined}
          />
          <button type="submit" className="au-button au-wide" disabled={!ready}>
            {saving ? 'Set new password…' : 'Set new password'}
          </button>
        </form>
      )}
    </AuthLayout>
  );
}
