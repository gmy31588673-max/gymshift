# GymShift

GymShift — connect your Hevy account and shift your training into gear.



- Requested Hevy scopes: `read-workout`, `modify-workout`, `read-routine`, `modify-routine`, `read-exercise`, `read-profile`
- Backend: Vercel Hobby (free) serverless functions in `api/`, same domain as the static page. No database, no paid services.
- Legacy static mirror: https://gmy31588673-max.github.io/gymshift/ (GitHub Pages cannot run the backend; use the Vercel deployment to connect Hevy.)

## Backend endpoints

| Endpoint | Purpose |
| --- | --- |
| `GET /api/health` | Deployment check; reports only whether the secret is configured |
| `GET /api/auth/start` | Sets a one-time `state` cookie, redirects to Hevy authorize |
| `GET /api/auth/callback` | Verifies `state`, exchanges the code at `POST https://hevy.com/api/token`, stores tokens AES-256-GCM-encrypted in an httpOnly cookie |
| `GET /api/auth/session` | Connection status only, never tokens |
| `POST /api/auth/logout` | Clears the session cookie |
| `GET /api/hevy/me` | Proxies Hevy `GET /v1/user/info`; refreshes single-flight when expired (refresh tokens are single-use and rotate) |

## Deploy (free)

1. Import this repository into Vercel (Hobby plan). Framework preset: Other. No build command, no output directory.
2. In Vercel Project Settings → Environment Variables, add `HEVY_CLIENT_SECRET` (Production). Optionally override `HEVY_CLIENT_ID` and `HEVY_REDIRECT_URI`.
3. Redeploy, then open `/api/health` and confirm `"configured": true` and the `redirect_uri` value.
4. In the Hevy developer dashboard, set the app redirect URI to that exact `redirect_uri` (`https://<your-vercel-domain>/api/auth/callback`).
5. Open the site, click Connect, authorize on Hevy, and verify `/api/auth/session` shows `connected: true`.

## Security notes

- The Hevy client secret must stay on the server: never commit it, never ship it to the browser, never log it. `.env*` files are git-ignored.
- Access/refresh tokens never appear in URLs or `localStorage`; they live encrypted in an httpOnly, Secure, SameSite=Lax cookie.
- Rotating the Hevy client secret invalidates existing sessions (the cookie key is derived from it); users simply reconnect.
- Hevy documents no token-revocation endpoint, so logout is local; users can also disconnect the app in Hevy settings.
Production (free, Vercel Hobby): https://gymshift-five.vercel.app/

## Training data UI (readonly)

- `GET /api/hevy/bootstrap` aggregates Hevy `GET /v1/user/info`, `GET /v1/routines` (paginated, up to 5 pages), `GET /v1/workouts?page=1&pageSize=10` and `GET /v1/workouts/count`, normalized for the UI. It never writes to Hevy.
- The home page shows real routines/workouts when connected; when disconnected, empty, or the API fails it falls back to a clearly labelled Sandbox. Local day selection is a preview only and does not write back.
## Seed routines + writeback

- `POST /api/hevy/routines` with `{action:"seed"}` creates two starter routines (Upper Strength, Lower + Core) in a near-empty Hevy account. It is idempotent and refuses accounts with 3+ routines.
- `POST /api/hevy/routines` with `{action:"apply", routineId, mode}` writes a shift back to Hevy: `progress` adds weight, `deload` cuts weight 10%, `volume` adds one set per exercise. The routine is re-read fresh, updated, stamped in its notes, then read back to verify.
- The homepage "写回 Hevy" panel drives both actions with a two-step confirm.
- Hevy Labs submission copy, screenshot list and judge path: see `SUBMISSION.md`.
