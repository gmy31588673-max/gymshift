# GymShift — Hevy Labs submission pack

Prepared 2026-12-26. This file is the copy/paste source for the submission form; it is not the submission itself.

## Links

- Live app: https://gymshift-five.vercel.app/
- Repository: https://github.com/gmy31588673-max/gymshift
- Privacy: https://gymshift-five.vercel.app/privacy.html
- Terms: https://gymshift-five.vercel.app/terms.html

## One-liner

GymShift connects to Hevy and shifts your training into gear: see your real routines and workouts, seed starter routines into an empty account, then progress, deload or add volume and write the change straight back to Hevy.

## Short description (form-ready)

Most training apps stop at displaying your data. GymShift closes the loop. Connect your Hevy account with OAuth and GymShift shows your real routines and recent workouts. If your Hevy account is empty, one click seeds two starter routines (Upper Strength and Lower + Core) directly into Hevy. From there, pick a shift — Progress (add weight), Deload (-10%) or Volume (+1 set per exercise) — confirm, and GymShift updates the routine in Hevy via the API and reads it back to verify. No copy-pasting numbers between apps.

## What to try (judge path, ~2 minutes)

1. Open the live app. Without connecting you see clearly labelled Sandbox example data.
2. Click "Connect Hevy" and approve the OAuth consent screen.
3. Your real routines and workouts load. If the account has no routines, click "Generate demo routines in Hevy" twice (two-step confirm) to seed Upper Strength + Lower + Core into Hevy.
4. In the "Write back to Hevy" panel, choose Progress / Deload / Volume for a routine and click "Write back to Hevy" twice to confirm.
5. The page reloads with a green confirmation, the routine volume changes, and the routine in the Hevy app shows the new weights plus a "GymShift … applied" note.

## Verified on production (2026-12-26)

- OAuth connect + real routines/workouts read (empty account correctly showed 0 / 0).
- Seed created "GymShift · Upper Strength" (6 exercises, 16 sets) and "GymShift · Lower + Core" (6 exercises, 15 sets) in Hevy.
- Progress writeback updated 16 sets on Upper Strength; planned volume moved 5,880 kg → 6,297 kg and the result was read back from Hevy for verification.
- Seed is idempotent: running it again does not duplicate routines, and it refuses to seed accounts that already have 3+ routines.

## Screenshots to attach (in order)

1. `01-connected-overview.png` — Connected state: real routines (Upper/Lower) with volume, Hevy connected badge.
2. `02-writeback-panel.png` — "Write back to Hevy" panel with Progress/Deload/Volume selectors plus the green "Wrote back to Hevy … verified by reading back from Hevy" confirmation.
3. `03-routine-detail.png` — Routine detail expanded: exercises, sets, weights after the progress shift.
4. Optional `04-sandbox.png` — Pre-connect Sandbox view for judges who do not connect an account.

Capture notes: desktop width, hide bookmarks bar, keep the green confirmation visible in shot 2, do not show email addresses or tokens.

## How it works

- OAuth 2.0 authorization code + PKCE against Hevy; tokens are sealed (AES-GCM) in an HttpOnly cookie and never exposed to the browser. Client secret lives only in server environment variables.
- Serverless API routes proxy Hevy: `/api/hevy/bootstrap` (routines + workouts), `/api/hevy/routines` (seed + apply writeback), `/api/auth/*` (OAuth).
- Scopes used: read-user, read-routine, modify-routine, read-workout, read-exercise.
- Writeback re-reads the routine fresh before updating, preserves exercise order/supersets/rest/notes, stamps the routine notes, then reads back to verify.
- Every write needs a two-step in-page confirm; same-origin checks guard the write endpoint.

## Known limits / honest notes

- UI copy is in English (shipped 2026-12-26 for Hevy Labs judging).
- Workout history is read-only; writeback targets routines.
- Seed weights are conservative starter values meant to be adjusted in Hevy.
- If Hevy consent was granted before the modify-routine scope existed, reconnect once to refresh consent; the app surfaces a clear scope error instead of failing silently.

## Submission checklist

- [ ] Paste one-liner + short description into the form
- [ ] Attach screenshots 01–03 (04 optional)
- [ ] Confirm live URL loads and Connect Hevy reaches the consent screen
- [ ] Confirm privacy/terms URLs load
- [ ] Submit before the deadline and save the confirmation
## Review addendum (2026-12-26, overrides above where they differ)

Testing instructions by account state:
- 0–2 routines: connect, seed the two GymShift starter routines, then try Progress / Deload / Volume writeback on a seeded routine.
- 3+ routines: seed is intentionally locked so GymShift never crowds out your own routines (Hevy free accounts are limited). Create a temporary test routine in Hevy, or run Deload on any routine: writeback only changes weights/sets and appends one timestamp line to the notes; exercise order, supersets, rest seconds and original notes are preserved, and the result is read back to verify.

Screenshot order (3 required, writeback first):
1. `01-writeback-verified.png` — Seed + Writeback panel after a verified writeback, green confirmation visible.
2. `02-routine-detail.png` — Upper Strength detail after Progress (62.5 kg bench etc.), metadata preserved.
3. `03-connected-overview-seed.png` — Connected overview / one-click seed for empty accounts.

Before submitting: English UI shipped 2026-12-26; submit the OAuth app for Integration Review in the Hevy Developer Portal (unreviewed apps are capped at 10 connected accounts), re-check refresh-after-expiry and logout/reconnect, and decide on English UI copy for screenshots (current production UI is Chinese-first).
