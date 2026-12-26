// GymShift writeback: seed starter routines + apply a shift to one routine.
// Scopes required (already on the Hevy OAuth app): modify-routine, read-routine,
// read-exercise. Tokens stay server-side in the sealed session cookie.
import { getSession, ensureFresh, refreshSession, sessionCookie, json } from '../_lib.js';

const API = 'https://api.hevy.com';
const roundHalf = (n) => Math.round(n * 2) / 2;

const SEED_PLANS = [
  {
    title: 'GymShift · Upper Strength',
    notes: 'Created by GymShift as a starter routine. Adjust the weights to your level, then use GymShift to progress, deload or add volume.',
    exercises: [
      { names: ['Bench Press (Barbell)'], rest: 120, sets: [[60, 8], [60, 8], [60, 8]] },
      { names: ['Bent Over Row (Barbell)', 'Barbell Row', 'Bent Over Row'], rest: 120, sets: [[50, 10], [50, 10], [50, 10]] },
      { names: ['Overhead Press (Barbell)', 'Shoulder Press (Barbell)'], rest: 90, sets: [[30, 8], [30, 8], [30, 8]] },
      { names: ['Lat Pulldown (Cable)', 'Lat Pulldown'], rest: 90, sets: [[45, 12], [45, 12], [45, 12]] },
      { names: ['Incline Bench Press (Dumbbell)'], rest: 90, sets: [[20, 10], [20, 10]] },
      { names: ['Bicep Curl (Dumbbell)', 'Biceps Curl (Dumbbell)'], rest: 60, sets: [[12, 12], [12, 12]] },
    ],
  },
  {
    title: 'GymShift · Lower + Core',
    notes: 'Created by GymShift as a starter routine. Adjust the weights to your level, then use GymShift to progress, deload or add volume.',
    exercises: [
      { names: ['Squat (Barbell)'], rest: 150, sets: [[70, 6], [70, 6], [70, 6]] },
      { names: ['Romanian Deadlift (Barbell)'], rest: 120, sets: [[60, 10], [60, 10], [60, 10]] },
      { names: ['Leg Press (Machine)', 'Leg Press'], rest: 120, sets: [[100, 12], [100, 12], [100, 12]] },
      { names: ['Seated Leg Curl (Machine)', 'Leg Curl (Machine)', 'Lying Leg Curl (Machine)'], rest: 90, sets: [[35, 12], [35, 12]] },
      { names: ['Standing Calf Raise (Machine)', 'Standing Calf Raise', 'Calf Raise (Machine)'], rest: 60, sets: [[40, 15], [40, 15]] },
      { names: ['Plank'], rest: 60, sets: [[null, null, 45], [null, null, 45]] },
    ],
  },
];

function cleanSet(s) {
  const out = { type: s.type || 'normal' };
  for (const k of ['weight_kg', 'reps', 'distance_meters', 'duration_seconds', 'custom_metric', 'rpe']) {
    if (k in s) out[k] = s[k];
  }
  return out;
}

function shiftSet(s, mode) {
  const out = cleanSet(s);
  if (out.type === 'warmup') return { set: out, changed: false };
  let changed = false;
  if (mode === 'progress') {
    if (typeof out.weight_kg === 'number' && out.weight_kg > 0) {
      out.weight_kg = roundHalf(out.weight_kg + (out.weight_kg >= 30 ? 2.5 : 1));
      changed = true;
    } else if (typeof out.reps === 'number' && out.reps > 0) {
      out.reps += 1; changed = true;
    } else if (typeof out.duration_seconds === 'number' && out.duration_seconds > 0) {
      out.duration_seconds += 5; changed = true;
    }
  } else if (mode === 'deload') {
    if (typeof out.weight_kg === 'number' && out.weight_kg > 0) {
      out.weight_kg = Math.max(0, roundHalf(out.weight_kg * 0.9));
      changed = true;
    } else if (typeof out.reps === 'number' && out.reps > 1) {
      out.reps -= 2; changed = true;
    }
  }
  return { set: out, changed };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return json(res, 405, { ok: false, error: 'method_not_allowed' });
  const origin = req.headers.origin;
  const host = req.headers.host;
  if (origin && host) {
    try {
      if (new URL(origin).host !== host) return json(res, 403, { ok: false, error: 'bad_origin' });
    } catch { return json(res, 403, { ok: false, error: 'bad_origin' }); }
  }
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
  body = body || {};
  const raw = getSession(req);
  if (!raw) return json(res, 401, { ok: false, error: 'not_connected' });
  let session = raw;
  const cookies = [];
  try {
    const fresh = await ensureFresh(raw);
    session = fresh.session;
    if (fresh.refreshed) cookies.push(sessionCookie(session));
  } catch {
    return json(res, 401, { ok: false, error: 'session_expired' });
  }
  const call = async (path, opts = {}) => {
    const send = () => fetch(API + path, {
      ...opts,
      headers: { Authorization: 'Bearer ' + session.a, 'Content-Type': 'application/json', Accept: 'application/json' },
    });
    let r = await send();
    if (r.status === 401) {
      try {
        session = await refreshSession(session);
        cookies.push(sessionCookie(session));
        r = await send();
      } catch { /* keep the 401 */ }
    }
    const text = await r.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { /* non-JSON */ }
    return { status: r.status, ok: r.ok, data };
  };
  const fail = (up, extra = {}) => json(res, up.status === 403 ? 403 : 502, {
    ok: false,
    error: up.status === 403 ? 'scope_missing' : 'hevy_error',
    upstream_status: up.status,
    detail: String((up.data && (up.data.message || up.data.error)) || '').slice(0, 200) || undefined,
    ...extra,
  }, cookies);
  try {
    if (body.action === 'seed') {
      const existingRes = await call('/v1/routines?page=1&pageSize=10');
      if (!existingRes.ok) return fail(existingRes);
      const existing = (existingRes.data && existingRes.data.routines) || [];
      const mine = existing.filter((r) => typeof r.title === 'string' && r.title.startsWith('GymShift ·'));
      if (mine.length >= SEED_PLANS.length) {
        return json(res, 200, { ok: true, action: 'seed', already_seeded: true, created: [], routines: mine.map((r) => ({ id: r.id, title: r.title })) }, cookies);
      }
      if (existing.length >= 3) {
        return json(res, 409, { ok: false, error: 'routine_limit_guard', message: 'This account already has ' + existing.length + ' routines. GymShift only seeds near-empty accounts so it never crowds out your own routines.' }, cookies);
      }
      const templates = [];
      for (let page = 1; page <= 6; page++) {
        const t = await call('/v1/exercise_templates?page=' + page + '&pageSize=100');
        if (!t.ok) return fail(t);
        templates.push(...((t.data && t.data.exercise_templates) || []));
        if (!t.data || page >= (t.data.page_count || 1)) break;
      }
      const find = (names) => {
        for (const n of names) {
          const hit = templates.find((t) => (t.title || '').toLowerCase() === n.toLowerCase());
          if (hit) return hit;
        }
        for (const n of names) {
          const hit = templates.find((t) => (t.title || '').toLowerCase().includes(n.toLowerCase()));
          if (hit) return hit;
        }
        return null;
      };
      const created = [];
      for (const plan of SEED_PLANS) {
        if (mine.some((r) => r.title === plan.title)) continue;
        const exercises = [];
        for (const ex of plan.exercises) {
          const tpl = find(ex.names);
          if (!tpl) continue;
          exercises.push({
            exercise_template_id: tpl.id,
            superset_id: null,
            rest_seconds: ex.rest,
            notes: '',
            sets: ex.sets.map(([w, reps, dur]) => ({ type: 'normal', weight_kg: w, reps: reps, duration_seconds: dur || null })),
          });
        }
        if (!exercises.length) return json(res, 502, { ok: false, error: 'no_templates_matched', created }, cookies);
        const made = await call('/v1/routines', {
          method: 'POST',
          body: JSON.stringify({ routine: { title: plan.title, folder_id: null, notes: plan.notes, exercises } }),
        });
        if (!made.ok) return fail(made, { created });
        const r = (made.data && made.data.routine) || {};
        created.push({ id: r.id || null, title: plan.title, exercises: exercises.length });
      }
      return json(res, 200, { ok: true, action: 'seed', already_seeded: created.length === 0, created }, cookies);
    }
    if (body.action === 'apply') {
      const routineId = String(body.routineId || '');
      const mode = String(body.mode || '');
      if (!/^[A-Za-z0-9-]+$/.test(routineId)) return json(res, 400, { ok: false, error: 'bad_routine_id' }, cookies);
      if (!['progress', 'deload', 'volume'].includes(mode)) return json(res, 400, { ok: false, error: 'bad_mode' }, cookies);
      const got = await call('/v1/routines/' + encodeURIComponent(routineId));
      if (!got.ok) return fail(got);
      const routine = (got.data && got.data.routine) || got.data;
      if (!routine || !Array.isArray(routine.exercises)) return json(res, 502, { ok: false, error: 'unexpected_routine_shape' }, cookies);
      let changedSets = 0;
      let addedSets = 0;
      const exercises = routine.exercises.map((ex) => {
        let sets = (ex.sets || []).map((s) => {
          const r = shiftSet(s, mode);
          if (r.changed) changedSets++;
          return r.set;
        });
        if (mode === 'volume' && sets.length > 0 && sets.length < 6) {
          const last = [...sets].reverse().find((s) => s.type !== 'warmup') || sets[sets.length - 1];
          sets = [...sets, { ...last }];
          addedSets++;
        }
        return {
          exercise_template_id: ex.exercise_template_id,
          superset_id: ex.superset_id ?? null,
          rest_seconds: ex.rest_seconds ?? 90,
          notes: ex.notes || '',
          sets,
        };
      });
      const stamp = new Date().toISOString().slice(0, 10);
      const notes = ((routine.notes ? routine.notes + '\n' : '') + 'GymShift ' + mode + ' applied ' + stamp + '.').slice(-500);
      const put = await call('/v1/routines/' + encodeURIComponent(routineId), {
        method: 'PUT',
        body: JSON.stringify({ routine: { title: routine.title, notes, exercises } }),
      });
      if (!put.ok) return fail(put, { routine: routine.title });
      const verify = await call('/v1/routines/' + encodeURIComponent(routineId));
      const after = verify.ok ? ((verify.data && verify.data.routine) || verify.data) : null;
      return json(res, 200, {
        ok: true, action: 'apply', mode,
        routine: { id: routineId, title: routine.title },
        changed_sets: changedSets, added_sets: addedSets,
        verified: Boolean(after),
        updated_at: (after && after.updated_at) || null,
      }, cookies);
    }
    return json(res, 400, { ok: false, error: 'bad_action' }, cookies);
  } catch (e) {
    return json(res, 500, { ok: false, error: 'server_error', detail: String((e && e.message) || e).slice(0, 200) }, cookies);
  }
}
