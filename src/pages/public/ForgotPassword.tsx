import { useState } from 'react';
import { Link } from 'react-router-dom';
import AuthLayout from '../../components/auth/AuthLayout';
import { TextField } from '../../components/auth/AuthFields';
import { passwordResetApi } from '../../api/passwordResetApi';
import { errorMessage } from '../../utils/errorMessage';

// AGF-S2-13A: the confirmation is the same whether or not the email has an account (no enumeration)
const SENT_MESSAGE =
  "If an account exists for that email, we've sent a link to reset the password. The link expires in 30 minutes.";

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setError('');
    try {
      await passwordResetApi.request(email.trim());
      setSent(true);
    } catch (err) {
      setError(errorMessage(err, "Couldn't send the request. Please try again."));
    } finally {
      setSending(false);
    }
  };

  return (
    <AuthLayout>
      <form onSubmit={submit}>
        <h1>Reset your password</h1>
        {sent ? (
          <div className="au-stack"><p role="status" className="au-note au-good">{SENT_MESSAGE}</p></div>
        ) : (
          <>
            <p className="au-lead">Enter the email you sign in with and we'll send you a link to set a new password.</p>
            <div className="au-stack">
              {error && <p role="alert" className="au-note au-bad">{error}</p>}
              <TextField
                label="Email"
                type="email"
                autoComplete="email"
                required
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <button type="submit" className="au-button au-wide" disabled={sending || !email.trim()}>
                {sending ? 'Send reset link…' : 'Send reset link'}
              </button>
            </div>
          </>
        )}
        <p className="au-switch">
          <Link className="au-link" to="/auth/login">Back to sign in</Link>
        </p>
      </form>
    </AuthLayout>
  );
}
