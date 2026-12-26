import {
  STATE_COOKIE,
  clearCookie,
  exchangeCode,
  isConfigured,
  parseCookies,
  redirect,
  safeEqual,
  sessionCookie,
} from '../_lib.js';

// GET /api/auth/callback?code=...&state=...
// Verifies the one-time state cookie, exchanges the code for tokens on
// the server, stores them encrypted in an httpOnly cookie, and returns
// to the home page. Tokens never appear in the URL or localStorage.
export default async function handler(req, res) {
  const clearState = clearCookie(STATE_COOKIE);
  if (!isConfigured()) {
    return redirect(res, '/?error=not_configured', [clearState]);
  }
  const url = new URL(req.url, 'https://gymshift.invalid');
  const error = url.searchParams.get('error');
  if (error) {
    const reason = error === 'access_denied' ? 'access_denied' : 'oauth_error';
    return redirect(res, `/?error=${reason}`, [clearState]);
  }
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const expected = parseCookies(req)[STATE_COOKIE];
  if (!code || !safeEqual(state, expected)) {
    return redirect(res, '/?error=state_mismatch', [clearState]);
  }
  try {
    const session = await exchangeCode(code);
    return redirect(res, '/?connected=1', [
      clearState,
      sessionCookie(session),
    ]);
  } catch (err) {
    console.error('Hevy token exchange failed:', err.message);
    return redirect(res, '/?error=token_exchange', [clearState]);
  }
}
