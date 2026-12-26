import { SESSION_COOKIE, clearCookie, json } from '../_lib.js';

// POST /api/auth/logout -> drop the encrypted session cookie.
// (Hevy documents no token-revocation endpoint, so this is local only;
// users can also disconnect the app in Hevy settings.)
export default function handler(req, res) {
  if (req.method !== 'POST') {
    return json(res, 405, { error: 'method_not_allowed' });
  }
  const origin = req.headers.origin;
  if (origin) {
    try {
      if (new URL(origin).host !== req.headers.host) {
        return json(res, 403, { error: 'bad_origin' });
      }
    } catch {
      return json(res, 403, { error: 'bad_origin' });
    }
  }
  return json(res, 200, { connected: false }, [clearCookie(SESSION_COOKIE)]);
}
