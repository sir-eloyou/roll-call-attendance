// Small Supabase client for the Next.js pages.
// It uses the same session key and shape as the legacy app, so one sign-in
// opens both.

export const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL ||
  'https://vmtkhhotqbtgzcgkppqp.supabase.co').replace(/\/+$/, '');

export const SUPABASE_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_KEY ||
  'sb_publishable_pXeuvBNtKqVS1MERoW1BvQ_6OFxOx9-';

const SESSION_KEY = 'rollcall-session-v1';

export function readSession() {
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || typeof data.access_token !== 'string' || !data.user || !data.user.id) return null;
    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token || '',
      expiresAt: Number(data.expires_at) || 0,
      user: { id: data.user.id, email: data.user.email || '' }
    };
  } catch (error) {
    return null;
  }
}

function writeSession(data) {
  const stored = {
    access_token: data.access_token,
    refresh_token: data.refresh_token || '',
    expires_at: Number(data.expires_at) || Math.floor(Date.now() / 1000) + (Number(data.expires_in) || 3600),
    user: { id: data.user.id, email: data.user.email || '' }
  };
  try {
    window.localStorage.setItem(SESSION_KEY, JSON.stringify(stored));
  } catch (error) {
    // The session lives in memory only.
  }
  return readSession();
}

export function clearSession() {
  try {
    window.localStorage.removeItem(SESSION_KEY);
  } catch (error) {
    // Nothing to clear.
  }
}

function messageForAuth(data, status) {
  const raw = String((data && (data.error_description || data.msg || data.message || data.error)) || '').toLowerCase();
  if (raw.includes('invalid') && raw.includes('credential')) return 'Email or password is wrong.';
  if (raw.includes('invalid login')) return 'Email or password is wrong.';
  if (raw.includes('email not confirmed')) return 'Confirm your email first. Open the link we sent you.';
  if (raw.includes('rate') || raw.includes('too many')) return 'Too many tries. Wait a minute.';
  if (status >= 500) return 'The server is busy. Try again.';
  return 'Could not sign in. Check your email and password.';
}

export async function signIn(email, password) {
  let response;
  try {
    response = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
  } catch (error) {
    throw new Error('Could not reach the server. Check your connection.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data || !data.access_token || !data.user) {
    throw new Error(messageForAuth(data, response.status));
  }
  return writeSession(data);
}

async function refreshSession(current) {
  if (!current.refreshToken) throw new Error('SESSION_ENDED');
  const response = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh_token: current.refreshToken })
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data || !data.access_token) throw new Error('SESSION_ENDED');
  return writeSession(data);
}

async function accessToken() {
  const current = readSession();
  if (!current) throw new Error('SESSION_ENDED');
  const now = Math.floor(Date.now() / 1000);
  if (current.expiresAt && now > current.expiresAt - 30) {
    const next = await refreshSession(current);
    return next.accessToken;
  }
  return current.accessToken;
}

async function request(path, options = {}) {
  const token = await accessToken();
  const headers = {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${token}`,
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(options.headers || {})
  };
  let response;
  try {
    response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
      method: options.method || 'GET',
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined
    });
  } catch (error) {
    throw new Error('Could not reach the database. Check your connection.');
  }
  if (response.status === 401) {
    clearSession();
    throw new Error('SESSION_ENDED');
  }
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`Database error ${response.status}${detail ? ': ' + detail.slice(0, 200) : ''}`);
  }
  if (response.status === 204) return null;
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

export const api = {
  get: (path) => request(path),
  insert: (path, body) => request(path, {
    method: 'POST',
    body,
    headers: { Prefer: 'return=representation' }
  }),
  update: (path, body) => request(path, {
    method: 'PATCH',
    body,
    headers: { Prefer: 'return=representation' }
  }),
  remove: (path) => request(path, {
    method: 'DELETE',
    headers: { Prefer: 'return=representation' }
  }),
  upsert: (path, body) => request(path, {
    method: 'POST',
    body,
    headers: { Prefer: 'resolution=merge-duplicates,return=representation' }
  })
};

export function makeId() {
  if (window.crypto && typeof window.crypto.randomUUID === 'function') {
    return window.crypto.randomUUID();
  }
  return 'id-' + Date.now() + '-' + Math.random().toString(16).slice(2, 10);
}

export function makeAccessCode(taken) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const bytes = new Uint8Array(8);
    window.crypto.getRandomValues(bytes);
    let code = '';
    for (const byte of bytes) code += alphabet[byte % alphabet.length];
    if (!taken.has(code)) return code;
  }
  return '';
}

export function formatCode(code) {
  const clean = String(code || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  return clean.length === 8 ? `${clean.slice(0, 4)}-${clean.slice(4)}` : clean;
}

// The legacy app keeps its open class in this cache. Update it so the
// class pages open the class the teacher picked here.
export function rememberActiveClass(classId) {
  try {
    const raw = window.localStorage.getItem('rollcall-attendance-v2');
    if (!raw) return;
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object') return;
    data.activeClassId = classId;
    window.localStorage.setItem('rollcall-attendance-v2', JSON.stringify(data));
  } catch (error) {
    // The class pages pick the first class instead.
  }
}

export function readActiveClassId() {
  try {
    const raw = window.localStorage.getItem('rollcall-attendance-v2');
    if (!raw) return '';
    const data = JSON.parse(raw);
    return data && data.activeClassId ? data.activeClassId : '';
  } catch (error) {
    return '';
  }
}

// Member access-code sign-in. Stores the member session under the same key
// the legacy app reads, so a successful sign-in opens the member portal.
export const MEMBER_SESSION_KEY = 'rollcall-member-session-v1';

export function readMemberSession() {
  try {
    const raw = window.localStorage.getItem(MEMBER_SESSION_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || typeof data.token !== 'string' || !data.token) return null;
    return { token: data.token, expiresAt: data.expiresAt || '' };
  } catch (error) {
    return null;
  }
}

export function clearMemberSession() {
  try {
    window.localStorage.removeItem(MEMBER_SESSION_KEY);
  } catch (error) {
    // Nothing to clear.
  }
}

export async function loginMember(rawCode, password) {
  const code = String(rawCode || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  if (code.length !== 8) throw new Error('Enter your 8-character member access code.');
  let response;
  try {
    response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/member_login`, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_code: code, p_password: password || '' })
    });
  } catch (error) {
    throw new Error('Could not reach the server. Check your connection.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const raw = (data && (data.message || data.error_description || data.error || data.msg)) || '';
    throw new Error(raw || `Request failed (${response.status}).`);
  }
  if (data && !data.session_token && data.code === 'password_required') return 'password_required';
  if (data && !data.session_token && data.needs_password) {
    if (data.error) throw new Error(data.error);
    return 'needs_password';
  }
  if (!data || data.error || !data.session_token) {
    throw new Error((data && data.error) || 'Could not open your member record. Try again.');
  }
  try {
    window.localStorage.setItem(
      MEMBER_SESSION_KEY,
      JSON.stringify({ token: data.session_token, expiresAt: data.expires_at || '' })
    );
  } catch (error) {
    // The session stays in memory only.
  }
  return 'ok';
}

// Extra auth flows (signup, reset, Google OAuth) so the React login page
// can stand in for the legacy auth screen.
export const OAUTH_KEY = 'rollcall-oauth-v1';

export async function signUp(email, password) {
  let response;
  try {
    response = await fetch(`${SUPABASE_URL}/auth/v1/signup`, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
  } catch (error) {
    throw new Error('Could not reach the server. Check your connection.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const raw = (data && (data.error_description || data.msg || data.message || data.error)) || '';
    const error = new Error(raw || `Request failed (${response.status}).`);
    error.status = response.status;
    error.code = (data && (data.error_code || data.error)) || '';
    throw error;
  }
  return data;
}

export async function requestPasswordReset(email) {
  const redirect = `${window.location.origin}/login`;
  let response;
  try {
    response = await fetch(`${SUPABASE_URL}/auth/v1/recover?redirect_to=${encodeURIComponent(redirect)}`, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email })
    });
  } catch (error) {
    throw new Error('Could not reach the server. Check your connection.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const raw = (data && (data.error_description || data.msg || data.message || data.error)) || '';
    const error = new Error(raw || `Request failed (${response.status}).`);
    error.status = response.status;
    throw error;
  }
  return data;
}

export async function getUser(accessToken) {
  let response;
  try {
    response = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      method: 'GET',
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${accessToken}` }
    });
  } catch (error) {
    throw new Error('Could not reach the server. Check your connection.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const raw = (data && (data.error_description || data.msg || data.message || data.error)) || '';
    throw new Error(raw || `Request failed (${response.status}).`);
  }
  return data;
}

export async function updateUserPassword(password, accessToken) {
  let response;
  try {
    response = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      method: 'PUT',
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ password })
    });
  } catch (error) {
    throw new Error('Could not reach the server. Check your connection.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const raw = (data && (data.error_description || data.msg || data.message || data.error)) || '';
    const error = new Error(raw || `Request failed (${response.status}).`);
    error.status = response.status;
    throw error;
  }
  return data;
}

export function writeSessionFromData(data) {
  if (!data || typeof data.access_token !== 'string' || !data.user || typeof data.user.id !== 'string') {
    return null;
  }
  const stored = {
    access_token: data.access_token,
    refresh_token: data.refresh_token || '',
    expires_at: Number(data.expires_at) || Math.floor(Date.now() / 1000) + (Number(data.expires_in) || 3600),
    user: { id: data.user.id, email: data.user.email || '' }
  };
  try {
    window.localStorage.setItem('rollcall-session-v1', JSON.stringify(stored));
  } catch (error) {
    // The session stays in memory only.
  }
  return {
    accessToken: stored.access_token,
    refreshToken: stored.refresh_token,
    expiresAt: stored.expires_at,
    user: { id: stored.user.id, email: stored.user.email }
  };
}

export function clearStoredSession() {
  try {
    window.localStorage.removeItem('rollcall-session-v1');
  } catch (error) {
    // Nothing to clear.
  }
}

export async function rpc(name, body = {}, options = {}) {
  const headers = { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' };
  let token = '';
  if (options.auth === 'teacher') token = await accessToken();
  else if (options.token) token = options.token;
  if (token) headers.Authorization = `Bearer ${token}`;
  let response;
  try {
    response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body || {})
    });
  } catch (error) {
    throw new Error('Could not reach the server. Check your internet connection.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const raw = (data && (data.message || data.error_description || data.error || data.msg)) || '';
    const err = new Error(raw || `Request failed (${response.status}).`);
    err.status = response.status;
    if (response.status === 401 && options.auth === 'teacher') err.isAuth = true;
    throw err;
  }
  return data;
}

export function readAuthRedirect() {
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
  if (code || error || errorCode) {
    return { params: { code, error, errorCode, type: redirectType } };
  }
  return null;
}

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

export async function startGoogleOAuth() {
  if (!window.crypto || !window.crypto.subtle || typeof TextEncoder === 'undefined') {
    throw new Error('Could not start Google sign in in this browser. Use your email instead.');
  }
  const verifier = randomVerifier();
  const challenge = await codeChallenge(verifier);
  try {
    window.localStorage.setItem(OAUTH_KEY, JSON.stringify({ provider: 'google', verifier, createdAt: Date.now() }));
  } catch (error) {
    throw new Error('storage');
  }
  const redirect = `${window.location.origin}/login`;
  const scopes = 'email profile';
  const url = `${SUPABASE_URL}/auth/v1/authorize?provider=google`
    + `&redirect_to=${encodeURIComponent(redirect)}`
    + `&scopes=${encodeURIComponent(scopes)}`
    + `&code_challenge=${encodeURIComponent(challenge)}`
    + `&code_challenge_method=s256`;
  window.location.href = url;
}

export function readPendingOAuth() {
  try {
    const raw = window.localStorage.getItem(OAUTH_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || typeof data.verifier !== 'string' || !data.verifier) return null;
    if (!data.createdAt || Date.now() - Number(data.createdAt) > 10 * 60 * 1000) return null;
    return data;
  } catch (error) {
    return null;
  }
}

export function clearPendingOAuth() {
  try {
    window.localStorage.removeItem(OAUTH_KEY);
  } catch (error) {
    // Nothing to clear.
  }
}
