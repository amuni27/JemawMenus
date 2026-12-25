import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ADMIN_TOKEN_KEY, adminApi } from '../../api/adminApi';
import { PasswordField, TextField } from '../../components/auth/AuthFields';
import AuthLayout from '../../components/auth/AuthLayout';
import { errorMessage } from '../../utils/errorMessage';

// AGF E4-M1: Super Admin sign-in. Not linked from public or owner pages; stores only the admin token (SC5).
// AGF-S2-50: the owner sign-in's look. No password recovery or registration link: neither exists for administrators.

const TABLE_CARDS = ['Selam Kitchen', 'Gonder House']; // made-up names

export default function SuperAdminLogin() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await adminApi.login(email, password);
      localStorage.setItem(ADMIN_TOKEN_KEY, res.data.token);
      navigate('/super-admin', { replace: true });
    } catch (err) {
      setError(errorMessage(err, "Couldn't sign in. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout cards={TABLE_CARDS}>
      <form onSubmit={submit}>
        <h1>Super Admin sign-in</h1>
        <p className="au-lead">For the Agafari team.</p>
        <div className="au-stack">
          {error && <p role="alert" className="au-note au-bad">{error}</p>}
          <TextField label="Email" type="email" autoComplete="username" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <PasswordField label="Password" autoComplete="current-password" placeholder="********" value={password} onChange={(e) => setPassword(e.target.value)} required />
          <button type="submit" className="au-button au-wide" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        </div>
      </form>
    </AuthLayout>
  );
}
