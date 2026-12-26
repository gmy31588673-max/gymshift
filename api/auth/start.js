import crypto from 'node:crypto';
import {
  CLIENT_ID,
  STATE_COOKIE,
  isConfigured,
  makeCookie,
  redirect,
  redirectUri,
} from '../_lib.js';

// GET /api/auth/start -> set a one-time state cookie, then send the user
// to Hevy's authorize page. Scopes are preset on the Hevy OAuth app.
export default function handler(req, res) {
  if (!isConfigured()) {
    return redirect(res, '/?error=not_configured');
  }
  const state = crypto.randomBytes(24).toString('base64url');
  const url = new URL('https://hevy.com/oauth/authorize');
  url.searchParams.set('client_id', CLIENT_ID);
  url.searchParams.set('redirect_uri', redirectUri(req));
  url.searchParams.set('state', state);
  return redirect(res, url.toString(), [
    makeCookie(STATE_COOKIE, state, 600),
  ]);
}
