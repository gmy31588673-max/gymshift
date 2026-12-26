import { isConfigured, json, redirectUri } from './_lib.js';

// GET /api/health -> deployment check. Reports only whether the
// server-side secret is configured, never any credential value.
export default function handler(req, res) {
  return json(res, 200, {
    ok: true,
    service: 'gymshift-backend',
    configured: isConfigured(),
    redirect_uri: redirectUri(req),
  });
}
