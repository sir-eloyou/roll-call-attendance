'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  signIn,
  loginMember,
  readSession,
  readMemberSession
} from '../lib/supabase-client.js';

export default function LoginScreen() {
  const router = useRouter();
  const [mode, setMode] = useState('teacher'); // 'teacher' | 'member'

  // teacher
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // member
  const [code, setCode] = useState('');
  const [memberPassword, setMemberPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [memberNeedsPassword, setMemberNeedsPassword] = useState(false);
  const [memberAwaitingPassword, setMemberAwaitingPassword] = useState(false);

  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const session = readSession();
    if (session) {
      router.replace('/admin');
      return;
    }
    const member = readMemberSession();
    if (member) {
      router.replace('/');
    }
  }, [router]);

  function toggleTheme() {
    const root = document.documentElement;
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    root.dataset.theme = next;
    root.style.colorScheme = next;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', next === 'dark' ? '#1a1625' : '#f7f2e8');
    try {
      window.localStorage.setItem('rollcall-theme-v1', next);
    } catch (error) {
      // The theme still changes on this page.
    }
  }

  async function onTeacherSubmit(event) {
    event.preventDefault();
    setError('');
    setMessage('');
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

  function resetMemberPasswordState() {
    setMemberNeedsPassword(false);
    setMemberAwaitingPassword(false);
    setMemberPassword('');
    setConfirm('');
  }

  function onCodeChange(value) {
    setCode(value.toUpperCase());
    if (memberNeedsPassword || memberAwaitingPassword) {
      resetMemberPasswordState();
      setError('');
      setMessage('');
    }
  }

  async function onMemberSubmit(event) {
    event.preventDefault();
    setError('');
    setMessage('');
    const cleanCode = code.trim();
    if (!cleanCode) {
      setError('Enter your member access code.');
      return;
    }
    if (memberNeedsPassword) {
      if (!memberPassword) {
        setError('Create a password for your account.');
        return;
      }
      if (memberPassword.length < 6) {
        setError('Use at least 6 characters for your password.');
        return;
      }
      if (memberPassword !== confirm) {
        setError('The passwords do not match.');
        return;
      }
    } else if (memberAwaitingPassword && !memberPassword) {
      setError('Enter your password.');
      return;
    }
    setBusy(true);
    try {
      const result = await loginMember(
        cleanCode,
        memberNeedsPassword || memberAwaitingPassword ? memberPassword : ''
      );
      if (result === 'needs_password') {
        setMemberNeedsPassword(true);
        setMemberAwaitingPassword(false);
        setMemberPassword('');
        setConfirm('');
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

  const memberSubmitLabel = memberNeedsPassword
    ? (busy ? 'Saving your password…' : 'Save password and sign in')
    : (busy ? 'Opening your record…' : 'Open my record');

  function switchToMember() {
    setMode('member');
    setError('');
    setMessage('');
    resetMemberPasswordState();
    setCode('');
  }

  function switchToTeacher() {
    setMode('teacher');
    setError('');
    setMessage('');
    resetMemberPasswordState();
    setCode('');
  }

  return (
    <main className="auth-screen">
      <button
        className="btn btn-outline theme-toggle theme-toggle-auth"
        type="button"
        onClick={toggleTheme}
        aria-label="Switch theme"
        title="Switch theme"
      >
        <span className="theme-toggle-label">
          {typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark'
            ? 'Light mode'
            : 'Dark mode'}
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

          {mode === 'teacher' ? (
            <>
              <p className="eyebrow">Welcome back</p>
              <h1 id="authTitle">Sign in to Roll Call</h1>
              <p className="lede">Use your email and password to open your classes.</p>

              <div className="auth-social" style={{ marginBottom: 8 }}>
                <a className="btn btn-outline btn-block auth-oauth" href="/" style={{ textDecoration: 'none' }}>
                  <span>Use the full sign-in page (Google)</span>
                </a>
              </div>
              <p className="auth-divider"><span>or use email</span></p>

              <form onSubmit={onTeacherSubmit} noValidate>
                <div className="field">
                  <label htmlFor="login-email">Email</label>
                  <input
                    id="login-email"
                    type="email"
                    autoComplete="username"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="you@example.com"
                    maxLength={120}
                  />
                </div>
                <div className="field">
                  <label htmlFor="login-password">Password</label>
                  <div className="password-wrap">
                    <input
                      id="login-password"
                      type="password"
                      autoComplete="current-password"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder="At least 6 characters"
                      maxLength={72}
                    />
                  </div>
                </div>
                {error ? <p className="form-error" role="alert">{error}</p> : null}
                {message ? <p className="auth-message" role="status">{message}</p> : null}
                <button className="btn btn-primary btn-block auth-submit" type="submit" disabled={busy}>
                  {busy ? 'Signing in…' : 'Sign in'}
                </button>
              </form>

              <p className="auth-switch">
                <span>New to Roll Call?</span>{' '}
                <a href="/signup" style={{ color: 'var(--red)', fontWeight: 600 }}>Create an account</a>
              </p>
              <p className="auth-member-switch">
                <button
                  className="btn btn-outline btn-block auth-member-cta"
                  type="button"
                  onClick={switchToMember}
                >
                  Sign in with member access code
                </button>
              </p>
            </>
          ) : (
            <>
              <p className="eyebrow">Member access</p>
              <h1 id="authTitle">Open your attendance record</h1>
              <p className="lede">Enter your access code. On your first visit, you will create a password.</p>

              <form onSubmit={onMemberSubmit} noValidate>
                <div className="field">
                  <label htmlFor="member-code">Member access code</label>
                  <input
                    id="member-code"
                    type="text"
                    value={code}
                    onChange={(event) => onCodeChange(event.target.value)}
                    placeholder="e.g. ABCD-EFGH"
                    maxLength={20}
                    autoComplete="one-time-code"
                    autoCapitalize="characters"
                    spellCheck={false}
                  />
                </div>

                {memberNeedsPassword || memberAwaitingPassword ? (
                  <div className="field">
                    <label htmlFor="member-password">
                      {memberNeedsPassword ? 'Create a password' : 'Password'}
                    </label>
                    <div className="password-wrap">
                      <input
                        id="member-password"
                        type="password"
                        autoComplete={memberNeedsPassword ? 'new-password' : 'current-password'}
                        value={memberPassword}
                        onChange={(event) => setMemberPassword(event.target.value)}
                        placeholder={memberNeedsPassword ? 'At least 6 characters' : 'Enter your password'}
                        maxLength={72}
                      />
                    </div>
                  </div>
                ) : null}

                {memberNeedsPassword ? (
                  <div className="field">
                    <label htmlFor="member-confirm">Confirm new password</label>
                    <input
                      id="member-confirm"
                      type="password"
                      autoComplete="new-password"
                      value={confirm}
                      onChange={(event) => setConfirm(event.target.value)}
                      placeholder="Type the new password again"
                      maxLength={72}
                    />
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
                <button
                  type="button"
                  onClick={switchToTeacher}
                  style={{ color: 'var(--red)', fontWeight: 600, background: 'transparent', border: 0, padding: 0, cursor: 'pointer' }}
                >
                  Sign in with email
                </button>
              </p>
            </>
          )}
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