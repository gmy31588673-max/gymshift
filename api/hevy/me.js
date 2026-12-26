import {
  SESSION_COOKIE,
  clearCookie,
  ensureFresh,
  getSession,
  json,
  refreshSession,
  sessionCookie,
} from '../_lib.js';

async function fetchMe(accessToken) {
  return fetch('https://api.hevyapp.com/v1/user/info', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

// GET /api/hevy/me -> proxies Hevy GET /v1/user/info with the session's
// access token. Refreshes (single-flight, rotating the cookie) when the
// access token is expired or Hevy answers 401 once.
export default async function handler(req, res) {
  let session = getSession(req);
  if (!session) {
    return json(res, 401, { connected: false, error: 'not_connected' });
  }
  const cookies = [];
  try {
    const fresh = await ensureFresh(session);
    session = fresh.session;
    if (fresh.refreshed) cookies.push(sessionCookie(session));
    let upstream = await fetchMe(session.a);
    if (upstream.status === 401 && !fresh.refreshed) {
      session = await refreshSession(session);
      cookies.push(sessionCookie(session));
      upstream = await fetchMe(session.a);
    }
    if (!upstream.ok) {
      const status = upstream.status === 401 ? 401 : 502;
      if (status === 401) cookies.push(clearCookie(SESSION_COOKIE));
      return json(
        res,
        status,
        { connected: status !== 401, error: 'hevy_api_error', hevy_status: upstream.status },
        cookies
      );
    }
    const data = await upstream.json();
    return json(res, 200, { connected: true, user: data }, cookies);
  } catch (err) {
    console.error('Hevy /me proxy failed:', err.message);
    return json(
      res,
      401,
      { connected: false, error: 'session_expired' },
      [clearCookie(SESSION_COOKIE)]
    );
  }
}
