import { getSession, isConfigured, json } from '../_lib.js';

// GET /api/auth/session -> connection status only, never tokens.
// Deliberately does not refresh: refresh is single-use, so only the
// data proxy (/api/hevy/me) triggers it, avoiding refresh races.
export default function handler(req, res) {
  const session = getSession(req);
  if (!session) {
    return json(res, 200, {
      connected: false,
      configured: isConfigured(),
    });
  }
  return json(res, 200, {
    connected: true,
    configured: true,
    username: session.username,
    profile_pic: session.pic,
    access_token_expires_at: session.exp
      ? new Date(session.exp).toISOString()
      : null,
  });
}
