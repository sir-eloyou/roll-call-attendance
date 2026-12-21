'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  signIn,
  signUp,
  requestPasswordReset,
  getUser,
  updateUserPassword,
  startGoogleOAuth,
  readPendingOAuth,
  clearPendingOAuth,
  writeSessionFromData,
  clearStoredSession,
  readSession,
  readMemberSession,
  loginMember,
  SUPABASE_URL,
  SUPABASE_KEY
} from '../lib/supabase-client.js';
import { readAuthRedirect } from '../lib/supabase-client.js';

function messageForAuth(error) {
  const raw = String((error && error.message) || '').toLowerCase();
  const code = String((error && error.code) || '').toLowerCase();
  if (raw.includes('invalid login') || raw.includes('invalid credentials') || code === 'invalid_credentials') return 'Email or password is wrong.';
  if (raw.includes('email not confirmed') || code === 'email_not_confirmed') return 'Please confirm your email first. Open the link we sent you, then sign in.';
  if ((raw.includes('already') && raw.includes('registered')) || code === 'user_already_exists' || code === 'email_exists') return 'This email already has an account. Sign in instead.';
  if (raw.includes('password') && (raw.includes('6') || raw.includes('least') || raw.includes('weak') || raw.includes('short'))) return 'Use a password with at least 6 characters.';
  if (raw.includes('rate') || raw.includes('too many') || raw.includes('security purposes')) return 'Too many tries. Wait a minute and try again.';
  if (raw.includes('expired') || code === 'otp_expired') return 'That link is old or already used. Request a new one.';
  if (raw.includes('could not reach')) return error.message;
  return 'Something went wrong. Check your connection and try again.';
}

export default function LoginScreen() {
  const router = useRouter();
  const [view, setView] = useState('signin'); // signin | signup | reset | member

  // teacher
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');

  // member
  const [code, setCode] = useState('');
  const [memberPassword, setMemberPassword] = useState('');
  const [memberConfirm, setMemberConfirm] = useState('');
  const [memberNeedsPassword, setMemberNeedsPassword] = useState(false);
  const [memberAwaitingPassword, setMemberAwaitingPassword] = useState(false);

  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [isRecovery, setIsRecovery] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function init() {
      // Handle recovery / confirmation / OAuth callbacks in the URL.
      const redirect = readAuthRedirect();
      if (redirect && redirect.tokens) {
        const tokens = redirect.tokens;
        try {
          const user = await getUser(tokens.access_token);
          if (user && typeof user.id === 'string') {
            writeSessionFromData({
              access_token: tokens.access_token,
              refresh_token: tokens.refresh_token,
              expires_in: tokens.expires_in,
              user
            });
            if (tokens.type === 'recovery') {
              if (!cancelled) {
                setIsRecovery(true);
                setView('reset');
                setEmail(user.email || '');
                setMessage('Choose a new password for your account.');
              }
            } else {
              if (!cancelled) {
                setMessage('Email confirmed. Welcome to Roll Call.');
              }
              // Clean URL then go to app.
              try { window.history.replaceState({}, '', window.location.pathname); } catch (e) {}
              router.replace('/admin');
              return;
            }
          }
        } catch (e) {
          if (!cancelled) setError('That link is old or already used. Request a new one.');
        }
        try { window.history.replaceState({}, '', window.location.pathname); } catch (e) {}
      } else if (redirect && redirect.params) {
        const p = redirect.params;
        const rawError = `${p.error || ''} ${p.errorCode || ''}`.toLowerCase();
        const pending = readPendingOAuth();
        clearPendingOAuth();
        if (rawError.trim()) {
          const cancelledO = rawError.includes('denied') || rawError.includes('cancel');
          const linkProblem = rawError.includes('expired') || rawError.includes('invalid') || rawError.includes('otp');
          if (!cancelled) {
            if (linkProblem) setError('That link is old or already used. Sign in, or sign up again for a new link.');
            else if (cancelledO) setError('Sign in was cancelled. Try again.');
            else setError('Could not finish Google sign in. Try again or use your email.');
          }
        } else if (pending && p.code) {
          try {
            const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=pkce`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY },
              body: JSON.stringify({ auth_code: p.code, code_verifier: pending.verifier })
            });
            const data = await res.json().catch(() => null);
            if (res.ok && data && data.access_token && data.user) {
              writeSessionFromData(data);
              try { window.history.replaceState({}, '', window.location.pathname); } catch (e) {}
              router.replace('/admin');
              return;
            }
            if (!cancelled) setError('Could not finish Google sign in. Try again or use your email.');
          } catch (e) {
            if (!cancelled) setError('Could not finish Google sign in. Try again or use your email.');
          }
        } else {
          if (!cancelled) setError('That sign in link expired. Click the button again.');
        }
        try { window.history.replaceState({}, '', window.location.pathname); } catch (e) {}
      }

      // Already signed in?
      const session = readSession();
      if (session) {
        router.replace('/admin');
        return;
      }
      const member = readMemberSession();
      if (member) {
        router.replace('/');
        return;
      }
      if (!cancelled) setReady(true);
    }
    init();
    return () => { cancelled = true; };
  }, [router]);

  function toggleTheme() {
    const root = document.documentElement;
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    root.dataset.theme = next;
    root.style.colorScheme = next;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', next === 'dark' ? '#1a1625' : '#f7f2e8');
    try { window.localStorage.setItem('rollcall-theme-v1', next); } catch (e) {}
  }

  // --- Teacher signin ---
  async function onSignIn(e) {
    e.preventDefault();
    setError(''); setMessage('');
    const clean = email.trim();
    if (!clean || !password) { setError('Enter your email and password.'); return; }
    setBusy(true);
    try {
      await signIn(clean, password);
      router.replace('/admin');
    } catch (err) {
      setError(err.message === 'SESSION_ENDED' ? 'Sign in again.' : messageForAuth(err));
      setBusy(false);
    }
  }

  // --- Signup ---
  async function onSignUp(e) {
    e.preventDefault();
    setError(''); setMessage('');
    const clean = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) { setError('Please enter a valid email address.'); return; }
    if (password.length < 6) { setError('Use a password with at least 6 characters.'); return; }
    setBusy(true);
    try {
      const data = await signUp(clean, password);
      if (data && data.access_token && data.user) {
        writeSessionFromData(data);
        router.replace('/admin');
        return;
      }
      setPassword('');
      setView('signin');
      setEmail(clean);
      setMessage('Account created. Open the link in your email to confirm your account, then sign in here.');
    } catch (err) {
      setError(messageForAuth(err));
    } finally {
      setBusy(false);
    }
  }

  // --- Reset request ---
  async function onRequestReset(e) {
    e.preventDefault();
    setError(''); setMessage('');
    const clean = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) { setError('Enter your email first, then choose Forgot password.'); return; }
    setBusy(true);
    try {
      await requestPasswordReset(clean);
      setMessage('If this email has an account, a reset link is on its way. Open it to set a new password.');
    } catch (err) {
      setError(messageForAuth(err));
    } finally {
      setBusy(false);
    }
  }

  // --- Reset new password ---
  async function onResetPassword(e) {
    e.preventDefault();
    setError(''); setMessage('');
    if (password.length < 6) { setError('Your password needs at least 6 characters.'); return; }
    if (password !== confirm) { setError('The two passwords do not match.'); return; }
    const session = readSession();
    if (!session) { setError('That link is old or already used. Request a new one.'); return; }
    setBusy(true);
    try {
      await updateUserPassword(password, session.accessToken);
      setPassword(''); setConfirm('');
      router.replace('/admin');
    } catch (err) {
      setError(messageForAuth(err));
      setBusy(false);
    }
  }

  // --- Google ---
  async function onGoogle() {
    setError(''); setMessage('');
    setBusy(true);
    try {
      await startGoogleOAuth();
    } catch (err) {
      setError(messageForAuth(err));
      setBusy(false);
    }
  }

  // --- Member ---
  function resetMemberPasswordState() {
    setMemberNeedsPassword(false);
    setMemberAwaitingPassword(false);
    setMemberPassword('');
    setMemberConfirm('');
  }
  function onCodeChange(value) {
    setCode(value.toUpperCase());
    if (memberNeedsPassword || memberAwaitingPassword) {
      resetMemberPasswordState();
      setError('');
      setMessage('');
    }
  }
  async function onMemberSubmit(e) {
    e.preventDefault();
    setError(''); setMessage('');
    const cleanCode = code.trim();
    if (!cleanCode) { setError('Enter your member access code.'); return; }
    if (memberNeedsPassword) {
      if (!memberPassword) { setError('Create a password for your account.'); return; }
      if (memberPassword.length < 6) { setError('Use at least 6 characters for your password.'); return; }
      if (memberPassword !== memberConfirm) { setError('The passwords do not match.'); return; }
    } else if (memberAwaitingPassword && !memberPassword) {
      setError('Enter your password.'); return;
    }
    setBusy(true);
    try {
      const result = await loginMember(cleanCode, memberNeedsPassword || memberAwaitingPassword ? memberPassword : '');
      if (result === 'needs_password') {
        setMemberNeedsPassword(true);
        setMemberAwaitingPassword(false);
        setMemberPassword('');
        setMemberConfirm('');
        setMessage('First time here? Create a password for your account.');
        return;
      }
      if (result === 'password_required') {
        setMemberAwaitingPassword(true);
        setMemberNeedsPassword(false);
        setMemberPassword('');
        setMessage('Enter your password to continue.');
        return;
      }
      setCode('');
      resetMemberPasswordState();
      setMessage('');
      router.replace('/');
    } catch (err) {
      setError(err.message || 'Could not open your member record. Try again.');
    } finally {
      setBusy(false);
    }
  }

  if (!ready && view !== 'reset') {
    return (
      <main className="auth-screen">
        <div className="auth-shell">
          <section className="auth-card panel" aria-labelledby="authTitle">
            <p className="lede">Loading…</p>
          </section>
        </div>
      </main>
    );
  }

  const memberSubmitLabel = memberNeedsPassword
    ? (busy ? 'Saving your password…' : 'Save password and sign in')
    : (busy ? 'Opening your record…' : 'Open my record');

  return (
    <main className="auth-screen">
      <button className="btn btn-outline theme-toggle theme-toggle-auth" type="button" onClick={toggleTheme} aria-label="Switch theme" title="Switch theme">
        <span className="theme-toggle-label">
          {typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark' ? 'Light mode' : 'Dark mode'}
        </span>
      </button>
      <div className="auth-shell">
        <section className="auth-card panel" aria-labelledby="authTitle">
          <div className="brand auth-brand">
            <img className="brand-mark" src="/icon.png" alt="" aria-hidden="true" />
            <div className="brand-copy">
              <span className="brand-name">Roll Call</span>
            </div>
          </div>

          {view === 'signin' ? (
            <>
              <p className="eyebrow">Welcome back</p>
              <h1 id="authTitle">Sign in to Roll Call</h1>
              <p className="lede">Use your email and password to open your classes.</p>

              <div className="auth-social" style={{ marginBottom: 8 }}>
                <button className="btn btn-outline btn-block auth-oauth" type="button" onClick={onGoogle} disabled={busy}>
                  <span>Continue with Google</span>
                </button>
              </div>
              <p className="auth-divider"><span>or use email</span></p>

              <form onSubmit={onSignIn} noValidate>
                <div className="field">
                  <label htmlFor="login-email">Email</label>
                  <input id="login-email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" maxLength={120} />
                </div>
                <div className="field">
                  <label htmlFor="login-password">Password</label>
                  <div className="password-wrap">
                    <input id="login-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 6 characters" maxLength={72} />
                  </div>
                </div>
                {error ? <p className="form-error" role="alert">{error}</p> : null}
                {message ? <p className="auth-message" role="status">{message}</p> : null}
                <button className="btn btn-primary btn-block auth-submit" type="submit" disabled={busy}>
                  {busy ? 'Signing in…' : 'Sign in'}
                </button>
              </form>

              <p className="auth-forgot" style={{ textAlign: 'center', marginTop: 10 }}>
                <button type="button" onClick={() => { setView('reset'); setError(''); setMessage(''); setPassword(''); setConfirm(''); }} style={{ background: 'transparent', border: 0, color: 'var(--red)', fontWeight: 600, cursor: 'pointer', padding: 0 }}>
                  Forgot password?
                </button>
              </p>
              <p className="auth-switch">
                <span>New to Roll Call?</span>{' '}
                <button type="button" onClick={() => { setView('signup'); setError(''); setMessage(''); setPassword(''); setConfirm(''); }} style={{ background: 'transparent', border: 0, color: 'var(--red)', fontWeight: 600, cursor: 'pointer', padding: 0 }}>
                  Create an account
                </button>
              </p>
              <p className="auth-member-switch">
                <button className="btn btn-outline btn-block auth-member-cta" type="button" onClick={() => { setView('member'); setError(''); setMessage(''); resetMemberPasswordState(); setCode(''); }}>
                  Sign in with member access code
                </button>
              </p>
            </>
          ) : null}

          {view === 'signup' ? (
            <>
              <p className="eyebrow">Create your account</p>
              <h1 id="authTitle">Start your attendance book</h1>
              <p className="lede">Use your email to make an account. Your classes stay private to you.</p>

              <form onSubmit={onSignUp} noValidate>
                <div className="field">
                  <label htmlFor="signup-email">Email</label>
                  <input id="signup-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" maxLength={120} />
                </div>
                <div className="field">
                  <label htmlFor="signup-password">Password</label>
                  <div className="password-wrap">
                    <input id="signup-password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 6 characters" maxLength={72} />
                  </div>
                </div>
                {error ? <p className="form-error" role="alert">{error}</p> : null}
                {message ? <p className="auth-message" role="status">{message}</p> : null}
                <button className="btn btn-primary btn-block auth-submit" type="submit" disabled={busy}>
                  {busy ? 'Creating account…' : 'Create account'}
                </button>
              </form>

              <p className="auth-switch">
                <span>Already have an account?</span>{' '}
                <button type="button" onClick={() => { setView('signin'); setError(''); setMessage(''); }} style={{ background: 'transparent', border: 0, color: 'var(--red)', fontWeight: 600, cursor: 'pointer', padding: 0 }}>
                  Sign in
                </button>
              </p>
            </>
          ) : null}

          {view === 'reset' ? (
            // If recovery session exists, show new password form; else show request form.
            isRecovery ? (
              <>
                <p className="eyebrow">Reset password</p>
                <h1 id="authTitle">Choose a new password</h1>
                <p className="lede">Enter a new password for your Roll Call account.</p>
                <form onSubmit={onResetPassword} noValidate>
                  <div className="field">
                    <label htmlFor="reset-password">New password</label>
                    <div className="password-wrap">
                      <input id="reset-password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 6 characters" maxLength={72} />
                    </div>
                  </div>
                  <div className="field">
                    <label htmlFor="reset-confirm">Confirm new password</label>
                    <input id="reset-confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Type the new password again" maxLength={72} />
                  </div>
                  {error ? <p className="form-error" role="alert">{error}</p> : null}
                  {message ? <p className="auth-message" role="status">{message}</p> : null}
                  <button className="btn btn-primary btn-block auth-submit" type="submit" disabled={busy}>
                    {busy ? 'Updating password…' : 'Update password'}
                  </button>
                </form>
              </>
            ) : (
              <>
                <p className="eyebrow">Reset password</p>
                <h1 id="authTitle">Reset your password</h1>
                <p className="lede">Enter your email and we will send a reset link.</p>
                <form onSubmit={onRequestReset} noValidate>
                  <div className="field">
                    <label htmlFor="reset-email">Email</label>
                    <input id="reset-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" maxLength={120} />
                  </div>
                  {error ? <p className="form-error" role="alert">{error}</p> : null}
                  {message ? <p className="auth-message" role="status">{message}</p> : null}
                  <button className="btn btn-primary btn-block auth-submit" type="submit" disabled={busy}>
                    {busy ? 'Sending…' : 'Send reset link'}
                  </button>
                </form>
                <p className="auth-switch">
                  <button type="button" onClick={() => { setView('signin'); setError(''); setMessage(''); }} style={{ background: 'transparent', border: 0, color: 'var(--red)', fontWeight: 600, cursor: 'pointer', padding: 0 }}>
                    Back to sign in
                  </button>
                </p>
              </>
            )
          ) : null}

          {view === 'member' ? (
            <>
              <p className="eyebrow">Member access</p>
              <h1 id="authTitle">Open your attendance record</h1>
              <p className="lede">Enter your access code. On your first visit, you will create a password.</p>

              <form onSubmit={onMemberSubmit} noValidate>
                <div className="field">
                  <label htmlFor="member-code">Member access code</label>
                  <input id="member-code" type="text" value={code} onChange={(e) => onCodeChange(e.target.value)} placeholder="e.g. ABCD-EFGH" maxLength={20} autoComplete="one-time-code" autoCapitalize="characters" spellCheck={false} />
                </div>
                {memberNeedsPassword || memberAwaitingPassword ? (
                  <div className="field">
                    <label htmlFor="member-password">{memberNeedsPassword ? 'Create a password' : 'Password'}</label>
                    <div className="password-wrap">
                      <input id="member-password" type="password" autoComplete={memberNeedsPassword ? 'new-password' : 'current-password'} value={memberPassword} onChange={(e) => setMemberPassword(e.target.value)} placeholder={memberNeedsPassword ? 'At least 6 characters' : 'Enter your password'} maxLength={72} />
                    </div>
                  </div>
                ) : null}
                {memberNeedsPassword ? (
                  <div className="field">
                    <label htmlFor="member-confirm">Confirm new password</label>
                    <input id="member-confirm" type="password" autoComplete="new-password" value={memberConfirm} onChange={(e) => setMemberConfirm(e.target.value)} placeholder="Type the new password again" maxLength={72} />
                  </div>
                ) : null}
                {error ? <p className="form-error" role="alert">{error}</p> : null}
                {message ? <p className="auth-message" role="status">{message}</p> : null}
                <button className="btn btn-primary btn-block auth-submit" type="submit" disabled={busy}>
                  {memberSubmitLabel}
                </button>
              </form>

              <p className="auth-switch">
                <span>Teacher or leader?</span>{' '}
                <button type="button" onClick={() => { setView('signin'); setError(''); setMessage(''); resetMemberPasswordState(); setCode(''); }} style={{ background: 'transparent', border: 0, color: 'var(--red)', fontWeight: 600, cursor: 'pointer', padding: 0 }}>
                  Sign in with email
                </button>
              </p>
            </>
          ) : null}
        </section>

        <section className="quote-band" aria-label="Thoughts on counting and accounting">
          <div className="quote-head">
            <span className="quote-kicker">Thoughts on counting and accounting</span>
          </div>
          <div className="quote-carousel">
            <figure className="quote-slide is-active">
              <blockquote>“In my case, counting sheep doesn’t make me sleepy. I worry about missing or losing one, and that keeps me awake.”</blockquote>
              <figcaption>Elder Gerrit W. Gong · April 2019 general conference</figcaption>
            </figure>
          </div>
        </section>
      </div>
    </main>
  );
}