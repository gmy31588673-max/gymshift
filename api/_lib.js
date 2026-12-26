import crypto from 'node:crypto';

// GymShift backend helpers (Vercel serverless, stateless, no database).
// The Hevy client secret lives only in the HEVY_CLIENT_SECRET env var.
// Tokens are never sent to the browser in plaintext: they are AES-256-GCM
// encrypted into an httpOnly cookie, keyed by a key derived from the secret.
// Rotating the client secret therefore invalidates existing sessions,
// which is intentional (users simply reconnect).

export const CLIENT_ID =
  process.env.HEVY_CLIENT_ID || '6612c3a937463801a4ce754402de7ac3';
const CLIENT_SECRET = process.env.HEVY_CLIENT_SECRET || '';

export const SESSION_COOKIE = 'gymshift_session';
export const STATE_COOKIE = 'gymshift_oauth_state';
const SESSION_MAX_AGE = 30 * 24 * 60 * 60; // 30 days, refresh token rotates

export function isConfigured() {
  return Boolean(CLIENT_ID && CLIENT_SECRET);
}

export function redirectUri(req) {
  if (process.env.HEVY_REDIRECT_URI) return process.env.HEVY_REDIRECT_URI;
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  return `https://${host}/api/auth/callback`;
}

export function parseCookies(req) {
  const out = {};
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    if (k) out[k] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function makeCookie(name, value, maxAge) {
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

export function clearCookie(name) {
  return makeCookie(name, '', 0);
}

function sessionKey() {
  return crypto
    .createHash('sha256')
    .update(`${CLIENT_SECRET}:gymshift-session-v1`)
    .digest();
}

function encryptSession(data) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', sessionKey(), iv);
  const ct = Buffer.concat([
    cipher.update(JSON.stringify(data), 'utf8'),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), ct]).toString('base64url');
}

function decryptSession(value) {
  try {
    const buf = Buffer.from(value, 'base64url');
    const iv = buf.subarray(0, 12);
    const tag = buf.subarray(12, 28);
    const ct = buf.subarray(28);
    const decipher = crypto.createDecipheriv('aes-256-gcm', sessionKey(), iv);
    decipher.setAuthTag(tag);
    const data = JSON.parse(
      Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8')
    );
    if (!data || typeof data.a !== 'string' || typeof data.r !== 'string') {
      return null;
    }
    return data;
  } catch {
    return null;
  }
}

export function getSession(req) {
  if (!isConfigured()) return null;
  const value = parseCookies(req)[SESSION_COOKIE];
  return value ? decryptSession(value) : null;
}

export function sessionCookie(data) {
  return makeCookie(SESSION_COOKIE, encryptSession(data), SESSION_MAX_AGE);
}

export function json(res, status, obj, cookies = []) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  if (cookies.length) res.setHeader('Set-Cookie', cookies);
  res.end(JSON.stringify(obj));
}

export function redirect(res, location, cookies = []) {
  res.statusCode = 302;
  res.setHeader('Location', location);
  res.setHeader('Cache-Control', 'no-store');
  if (cookies.length) res.setHeader('Set-Cookie', cookies);
  res.end();
}

export function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

// POST https://hevy.com/api/token (form-encoded), per Hevy developer docs.
async function hevyToken(params) {
  const res = await fetch('https://hevy.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      ...params,
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
    }),
  });
  if (!res.ok) {
    // Never log the response body or credentials; status only.
    throw new Error(`hevy_token_http_${res.status}`);
  }
  const data = await res.json();
  if (!data.access_token || !data.refresh_token) {
    throw new Error('hevy_token_missing_fields');
  }
  return data;
}

function sessionFromToken(token, prev = {}) {
  return {
    a: token.access_token,
    r: token.refresh_token,
    exp: Date.now() + (Number(token.expires_in) || 3600) * 1000,
    uid: token.user_id ?? prev.uid ?? null,
    username: token.username ?? prev.username ?? null,
    pic: token.profile_pic ?? prev.pic ?? null,
  };
}

export async function exchangeCode(code) {
  const token = await hevyToken({
    grant_type: 'authorization_code',
    code,
  });
  return sessionFromToken(token);
}

// Hevy refresh tokens are single-use and rotate on every refresh, so
// concurrent refreshes with the same token must collapse into one call
// (single-flight within this serverless instance).
const inflightRefreshes = new Map();

export function refreshSession(session) {
  const key = crypto.createHash('sha256').update(session.r).digest('hex');
  const existing = inflightRefreshes.get(key);
  if (existing) return existing;
  const promise = (async () => {
    try {
      const token = await hevyToken({
        grant_type: 'refresh_token',
        refresh_token: session.r,
      });
      return sessionFromToken(token, session);
    } finally {
      inflightRefreshes.delete(key);
    }
  })();
  inflightRefreshes.set(key, promise);
  return promise;
}

export async function ensureFresh(session) {
  if (session.exp && session.exp > Date.now() + 60_000) {
    return { session, refreshed: false };
  }
  return { session: await refreshSession(session), refreshed: true };
}
