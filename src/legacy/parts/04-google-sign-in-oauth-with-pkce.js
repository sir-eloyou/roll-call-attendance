  /* ---------- Google sign in (OAuth with PKCE) ---------- */

  function base64Url(bytes) {
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function randomVerifier() {
    const bytes = new Uint8Array(32);
    window.crypto.getRandomValues(bytes);
    return base64Url(bytes);
  }

  async function codeChallenge(verifier) {
    const digest = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    return base64Url(new Uint8Array(digest));
  }

  function oauthRedirectUrl() {
    if (window.AndroidApp && typeof window.AndroidApp.startOAuth === 'function') {
      return OAUTH_REDIRECT;
    }
    return `${window.location.origin}${window.location.pathname}`;
  }

  function readOAuthParams(search) {
    const params = new URLSearchParams(search || '');
    const code = params.get('code');
    const error = params.get('error_description') || params.get('error');
    const errorCode = params.get('error_code') || '';
    return (code || error || errorCode) ? { code, error, errorCode } : null;
  }

  function readAuthRedirect() {
    const query = new URLSearchParams(window.location.search);
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const accessToken = query.get('access_token') || hash.get('access_token');
    const refreshToken = query.get('refresh_token') || hash.get('refresh_token');
    const redirectType = query.get('type') || hash.get('type') || '';
    if (accessToken && refreshToken) {
      return {
        tokens: {
          access_token: accessToken,
          refresh_token: refreshToken,
          expires_in: query.get('expires_in') || hash.get('expires_in'),
          type: redirectType
        }
      };
    }

    const params = new URLSearchParams(query);
    for (const [key, value] of hash) params.set(key, value);
    const code = params.get('code');
    const error = params.get('error_description') || params.get('error');
    const errorCode = params.get('error_code') || '';
    if (code || error || errorCode) return { params: { code, error, errorCode, type: redirectType } };
    return null;
  }

  function readPendingOAuth() {
    try {
      const raw = localStorage.getItem(OAUTH_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data || typeof data.verifier !== 'string' || !data.verifier) return null;
      if (!data.createdAt || Date.now() - Number(data.createdAt) > 10 * 60 * 1000) return null;
      return data;
    } catch (error) {
      return null;
    }
  }

  function clearPendingOAuth() {
    try {
      localStorage.removeItem(OAUTH_KEY);
    } catch (error) {
      // Nothing else to clear.
    }
  }

  function resetOAuthBusy() {
    oauthBusy = false;
    if (els.oauthGoogle) els.oauthGoogle.disabled = false;
  }

  async function startOAuth(provider) {
    if (!isRemote || oauthBusy || authBusy) return;
    const label = 'Google';
    setAuthError('');
    setAuthMessage('');

    if (!window.crypto || !window.crypto.subtle || typeof TextEncoder === 'undefined') {
      setAuthError(`Could not start ${label} sign in in this browser. Use your email instead.`);
      return;
    }

    oauthBusy = true;
    els.oauthGoogle.disabled = true;

    try {
      const verifier = randomVerifier();
      const challenge = await codeChallenge(verifier);
      try {
        localStorage.setItem(OAUTH_KEY, JSON.stringify({
          provider,
          verifier,
          createdAt: Date.now()
        }));
      } catch (error) {
        // The redirect cannot finish without the verifier.
        throw new Error('storage');
      }

      const scopes = 'email profile';
      const url = `${authBase}/authorize?provider=${encodeURIComponent(provider)}`
        + `&redirect_to=${encodeURIComponent(oauthRedirectUrl())}`
        + `&scopes=${encodeURIComponent(scopes)}`
        + `&code_challenge=${encodeURIComponent(challenge)}`
        + `&code_challenge_method=s256`;

      if (window.AndroidApp && typeof window.AndroidApp.startOAuth === 'function') {
        window.AndroidApp.startOAuth(url);
        return;
      }
      window.location.href = url;
    } catch (error) {
      resetOAuthBusy();
      clearPendingOAuth();
      setAuthError(`Could not start ${label} sign in. Try again or use your email.`);
    }
  }

  async function completeOAuth(params) {
    const pending = readPendingOAuth();
    const label = 'Google';
    clearPendingOAuth();
    resetOAuthBusy();
    showAuth('signin');

    const rawError = `${params.error || ''} ${params.errorCode || ''}`.toLowerCase();
    if (rawError.trim()) {
      const cancelled = rawError.includes('denied') || rawError.includes('cancel');
      const linkProblem = rawError.includes('expired') || rawError.includes('invalid') || rawError.includes('otp');
      if (linkProblem) {
        setAuthError('That link is old or already used. Sign in, or sign up again for a new link.');
      } else if (cancelled) {
        setAuthError('Sign in was cancelled. Try again.');
      } else if (pending) {
        setAuthError(`Could not sign in with ${label}. Try again or use your email.`);
      } else {
        setAuthError('Could not confirm your email. Sign in, or sign up again for a new link.');
      }
      return false;
    }

    if (!pending || !params.code) {
      setAuthError('That sign in link expired. Click the button again.');
      return false;
    }

    setAuthMessage(`Signing you in with ${label}…`);
    try {
      const data = await authRequest('token?grant_type=pkce', {
        body: { auth_code: params.code, code_verifier: pending.verifier }
      });
      if (!setSessionFromAuth(data)) throw new Error('Could not sign in. Try again.');
      setAuthMessage('');
      await enterApp();
      showToast(`Signed in with ${label}. Welcome back.`);
      return true;
    } catch (error) {
      setAuthMessage('');
      const message = error && String(error.message || '').includes('Could not reach')
        ? error.message
        : `Could not finish ${label} sign in. Try again or use your email.`;
      setAuthError(message);
      return false;
    }
  }

  async function completeEmailConfirmation(tokens) {
    resetOAuthBusy();
    showAuth('signin');
    setAuthMessage('Checking your email confirmation…');
    try {
      const user = await authRequest('user', { method: 'GET', token: tokens.access_token });
      if (!user || typeof user.id !== 'string') throw new Error('Could not confirm your email.');
      if (!setSessionFromAuth({
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token,
        expires_in: tokens.expires_in,
        user
      })) {
        throw new Error('Could not confirm your email.');
      }
      setAuthMessage('');
      await enterApp();
      showToast('Email confirmed. Welcome to Roll Call.');
      return true;
    } catch (error) {
      setAuthMessage('');
      setAuthError('That confirmation link is old or already used. Sign in with your email and password.');
      return false;
    }
  }

  async function completePasswordRecovery(tokens) {
    resetOAuthBusy();
    showAuth('reset');
    setAuthMessage('Checking your reset link…');
    try {
      const user = await authRequest('user', { method: 'GET', token: tokens.access_token });
      if (!user || typeof user.id !== 'string') throw new Error('Could not check the reset link.');
      if (!setSessionFromAuth({
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token,
        expires_in: tokens.expires_in,
        user
      })) {
        throw new Error('Could not check the reset link.');
      }
      setAuthMessage('');
      els.authEmail.value = user.email || '';
      els.authPassword.focus();
      return true;
    } catch (error) {
      setAuthMessage('');
      showAuth('signin');
      setAuthError('That reset link is old or already used. Request a new one.');
      return false;
    }
  }

  window.onNativeOAuthCallback = async function (url) {
    if (session) return;
    let params = null;
    try {
      const parsed = new URL(String(url));
      if (parsed.protocol !== 'rollcall:' || parsed.hostname !== 'auth-callback') return;
      params = readOAuthParams(parsed.search);
    } catch (error) {
      params = null;
    }
    if (!params) {
      resetOAuthBusy();
      showAuth('signin');
      setAuthError('Could not finish sign in. Try again.');
      return;
    }
    await completeOAuth(params);
  };

  window.onNativeOAuthError = function (message) {
    resetOAuthBusy();
    clearPendingOAuth();
    if (!els.authScreen.hidden) setAuthError(message || 'Could not open the sign-in page.');
  };

