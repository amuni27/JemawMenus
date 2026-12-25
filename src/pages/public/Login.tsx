import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import AuthLayout from '../../components/auth/AuthLayout';
import { PasswordField, TextField } from '../../components/auth/AuthFields';
import { useAuth } from '../../app/context/AuthContext';
import { safeNextPath } from '../../services/session';
import { landingAfterSignIn } from '../../services/planSelection';

// Why the owner was sent here (AGF-S1-11)
const REASON_MESSAGES: Record<string, string> = {
  expired: 'Your session expired, please sign in again.',
  inactive: 'Your account is not active. Contact support.',
};

export default function Login() {
  const { login, loading } = useAuth();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const reasonMessage = REASON_MESSAGES[params.get('reason') ?? ''];
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [routing, setRouting] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const session = await login(email, password);
      const businessId = session.business?.id;
      // Return to the page the owner was on, if it is one of their own admin pages
      const next = safeNextPath(params.get('next'), businessId);
      if (!businessId) {
        nav('/');
        return;
      }
      if (next) {
        nav(next, { replace: true });
        return;
      }
      // AGF FE-2: a new restaurant that must still choose lands on Subscription & Plans (backend signal; never blocks sign-in)
      setRouting(true);
      nav(await landingAfterSignIn(businessId), { replace: true });
    } catch (err: any) {
      const msg = err?.response?.data?.message || "Sign in failed. Please try again.";
      setError(msg);
    }
  };
  return (
    <AuthLayout>
      <form onSubmit={submit}>
        <h1>Welcome back.</h1>
        <p className="au-lead">Sign in to look after your menu.</p>
        <div className="au-stack">
          {reasonMessage && !error && <p role="status" className="au-note au-warn">{reasonMessage}</p>}
          {error && <p role="alert" className="au-note au-bad">{error}</p>}
          <TextField
            label="Email"
            type="email"
            autoComplete="username"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <PasswordField
            label="Password"
            autoComplete="current-password"
            placeholder="********"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          {/* AGF-S2-13A */}
          <p className="au-forgot">
            <Link className="au-link" to="/auth/forgot-password">Forgot password?</Link>
          </p>
          <button type="submit" className="au-button au-wide" disabled={loading || routing}>
            {loading || routing ? 'Signing in…' : 'Sign in'}
          </button>
        </div>
        <p className="au-switch">
          New to Agafari? <Link className="au-link" to="/auth/register">Create an account</Link>
        </p>
      </form>
    </AuthLayout>
  );
}
