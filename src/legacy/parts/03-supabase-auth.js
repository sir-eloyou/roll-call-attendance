  /* ---------- Supabase auth ---------- */

  function readStoredSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (
        !data ||
        typeof data.access_token !== 'string' ||
        typeof data.refresh_token !== 'string' ||
        !data.user ||
        typeof data.user.id !== 'string'
      ) {
        return null;
      }
      return {
        accessToken: data.access_token,
        refreshToken: data.refresh_token,
        expiresAt: Number(data.expires_at) || 0,
        user: { id: data.user.id, email: data.user.email || '' }
      };
    } catch (error) {
      return null;
    }
  }

  function writeStoredSession() {
    if (!session) return;
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify({
        access_token: session.accessToken,
        refresh_token: session.refreshToken,
        expires_at: session.expiresAt,
        user: { id: session.user.id, email: session.user.email }
      }));
    } catch (error) {
      // The session stays in memory.
    }
  }

  function forgetSession() {
    session = null;
    currentUser = null;
    try {
      localStorage.removeItem(SESSION_KEY);
    } catch (error) {
      // Nothing else to clear.
    }
  }

  function authError(message) {
    const error = new Error(message);
    error.isAuth = true;
    return error;
  }

  async function authRequest(path, options = {}) {
    const headers = {
      apikey: apiKey,
      'Content-Type': 'application/json',
      ...(options.headers || {})
    };
    if (options.token) headers.Authorization = `Bearer ${options.token}`;

    let response;
    try {
      response = await fetch(`${authBase}/${path}`, {
        method: options.method || 'POST',
        headers,
        body: options.body ? JSON.stringify(options.body) : undefined
      });
    } catch (error) {
      throw new Error('Could not reach the server. Check your internet connection.');
    }

    let data = null;
    try {
      const text = await response.text();
      data = text ? JSON.parse(text) : null;
    } catch (error) {
      data = null;
    }

    if (!response.ok) {
      const raw = (data && (data.error_description || data.msg || data.message || data.error)) || '';
      const error = authError(raw || `Request failed (${response.status}).`);
      error.status = response.status;
      error.code = (data && (data.error_code || data.error)) || '';
      throw error;
    }

    return data;
  }

  function setSessionFromAuth(data) {
    if (!data || typeof data.access_token !== 'string' || !data.user || typeof data.user.id !== 'string') {
      return false;
    }
    session = {
      accessToken: data.access_token,
      refreshToken: data.refresh_token || (session ? session.refreshToken : ''),
      expiresAt: Number(data.expires_at) || Math.floor(Date.now() / 1000) + (Number(data.expires_in) || 3600),
      user: { id: data.user.id, email: data.user.email || '' }
    };
    currentUser = session.user;
    writeStoredSession();
    return true;
  }

  async function refreshSession() {
    if (!session || !session.refreshToken) {
      throw authError('Your session has ended. Sign in again.');
    }
    if (refreshPromise) return refreshPromise;

    refreshPromise = (async () => {
      try {
        const data = await authRequest('token?grant_type=refresh_token', {
          body: { refresh_token: session.refreshToken }
        });
        if (!setSessionFromAuth(data)) {
          throw authError('Your session has ended. Sign in again.');
        }
      } catch (error) {
        error.isAuth = true;
        throw error;
      } finally {
        refreshPromise = null;
      }
    })();

    return refreshPromise;
  }

  async function ensureFreshSession() {
    if (!session) throw authError('Sign in to continue.');
    const now = Math.floor(Date.now() / 1000);
    if (session.expiresAt && now > session.expiresAt - 30) {
      await refreshSession();
    }
    return session.accessToken;
  }

  function authErrorMessage(error) {
    const raw = String((error && error.message) || '').toLowerCase();
    const code = String((error && error.code) || '').toLowerCase();

    if (raw.includes('invalid login') || raw.includes('invalid credentials') || code === 'invalid_credentials') {
      return 'Email or password is wrong.';
    }
    if (raw.includes('email not confirmed') || code === 'email_not_confirmed') {
      return 'Please confirm your email first. Open the link we sent you, then sign in to Roll Call.';
    }
    if (
      (raw.includes('already') && raw.includes('registered')) ||
      code === 'user_already_exists' ||
      code === 'email_exists'
    ) {
      return 'This email already has an account. Sign in instead.';
    }
    if (raw.includes('password') && (raw.includes('6') || raw.includes('least') || raw.includes('weak') || raw.includes('short'))) {
      return 'Use a password with at least 6 characters.';
    }
    if (raw.includes('rate') || raw.includes('too many') || raw.includes('security purposes')) {
      return 'Too many tries. Wait a minute and try again.';
    }
    if (raw.includes('expired') || code === 'otp_expired') {
      return 'That link is old or already used. Request a new one.';
    }
    if (raw.includes('could not reach')) return error.message;
    if (error && error.isAuth) return 'Sign in failed. Check your email and password.';
    return 'Something went wrong. Check your connection and try again.';
  }

