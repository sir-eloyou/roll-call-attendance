'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { signIn } from '../lib/supabase-client.js';

export default function LoginScreen() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(event) {
    event.preventDefault();
    setError('');
    const clean = email.trim();
    if (!clean || !password) {
      setError('Enter your email and password.');
      return;
    }
    setBusy(true);
    try {
      await signIn(clean, password);
      router.replace('/admin');
    } catch (err) {
      setError(err.message === 'SESSION_ENDED' ? 'Sign in again.' : err.message);
      setBusy(false);
    }
  }

  return (
    <main className="page-inner" style={{ maxWidth: 420, padding: '32px 16px 64px' }}>
      <p className="eyebrow">Roll Call</p>
      <h1 style={{ margin: '6px 0 10px', fontSize: '1.9rem' }}>Sign in</h1>
      <p className="lede" style={{ marginBottom: 20 }}>
        Use your email and password to open your admin page.
      </p>
      <form className="panel" onSubmit={onSubmit} noValidate style={{ padding: 20 }}>
        <label htmlFor="login-email" style={{ display: 'block', fontSize: 13, marginBottom: 6 }}>
          Email
        </label>
        <input
          id="login-email"
          type="email"
          autoComplete="username"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          style={{ width: '100%' }}
        />
        <label htmlFor="login-password" style={{ display: 'block', fontSize: 13, margin: '14px 0 6px' }}>
          Password
        </label>
        <input
          id="login-password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          style={{ width: '100%' }}
        />
        {error ? (
          <p role="alert" style={{ color: 'var(--destructive)', fontSize: 13, margin: '12px 0 0' }}>
            {error}
          </p>
        ) : null}
        <button className="btn btn-primary" type="submit" disabled={busy} style={{ width: '100%', marginTop: 16 }}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
      <p style={{ marginTop: 16, fontSize: 13, color: 'var(--text-muted)' }}>
        <a href="/#login">Member? Sign in with your access code</a>
      </p>
      <p style={{ marginTop: 6, fontSize: 13, color: 'var(--text-muted)' }}>
        <a href="/">Do not have an account here? Use the main sign-in page</a>
      </p>
    </main>
  );
}
