import { getSession, ensureFresh, refreshSession, sessionCookie, json } from '../_lib.js';

const BASE = 'https://hevy.com/api/public';

function num(v) { return typeof v === 'number' && Number.isFinite(v) ? v : null; }
function str(v) { return typeof v === 'string' ? v : null; }

function normSet(s = {}) {
  return {
    type: str(s.type) || 'normal',
    weight_kg: num(s.weight_kg),
    reps: num(s.reps),
    distance_meters: num(s.distance_meters),
    duration_seconds: num(s.duration_seconds),
    rpe: num(s.rpe),
  };
}

function normExercise(e = {}) {
  return {
    exercise_template_id: str(e.exercise_template_id),
    title: str(e.title) || '未命名动作',
    notes: str(e.notes),
    rest_seconds: num(e.rest_seconds),
    superset_id: num(e.superset_id),
    sets: Array.isArray(e.sets) ? e.sets.map(normSet) : [],
  };
}

function normRoutine(r = {}) {
  return {
    id: str(r.id),
    title: str(r.title) || '未命名课表',
    folder_id: num(r.folder_id),
    updated_at: str(r.updated_at),
    created_at: str(r.created_at),
    exercises: Array.isArray(r.exercises) ? r.exercises.map(normExercise) : [],
  };
}

function normWorkout(w = {}) {
  return {
    id: str(w.id),
    title: str(w.title) || '未命名训练',
    description: str(w.description),
    start_time: str(w.start_time),
    end_time: str(w.end_time),
    updated_at: str(w.updated_at),
    exercises: Array.isArray(w.exercises) ? w.exercises.map(normExercise) : [],
  };
}

async function hevy(path, state) {
  const call = () => fetch(BASE + path, {
    headers: { authorization: 'Bearer ' + state.session.access_token },
  });
  let res = await call();
  if (res.status === 401 && !state.retried) {
    state.retried = true;
    try {
      state.session = await refreshSession(state.session);
      state.cookie = sessionCookie(state.session);
      res = await call();
    } catch { /* fall through with the original 401 */ }
  }
  const data = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, data };
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return json(res, 405, { error: 'method_not_allowed' });
  const session = getSession(req);
  if (!session) return json(res, 401, { connected: false, error: 'not_connected' });

  const fresh = await ensureFresh(session);
  const state = {
    session: fresh.session,
    cookie: fresh.refreshed ? sessionCookie(fresh.session) : null,
    retried: false,
  };
  const warnings = [];

  try {
    const [userRes, routinesRes, workoutsRes, countRes] = await Promise.all([
      hevy('/user/info', state),
      hevy('/routines?page=1&pageSize=10', state),
      hevy('/workouts?page=1&pageSize=10', state),
      hevy('/workouts/count', state),
    ]);

    let routines = [];
    if (routinesRes.ok && Array.isArray(routinesRes.data?.routines)) {
      routines = routinesRes.data.routines.map(normRoutine);
      const pages = Math.min(Number(routinesRes.data.page_count) || 1, 5);
      for (let page = 2; page <= pages; page++) {
        const more = await hevy('/routines?page=' + page + '&pageSize=10', state);
        if (more.ok && Array.isArray(more.data?.routines)) {
          routines = routines.concat(more.data.routines.map(normRoutine));
        } else {
          warnings.push('routines_page_' + page + '_failed');
          break;
        }
      }
    } else {
      warnings.push('routines_failed_' + routinesRes.status);
    }

    let workouts = [];
    if (workoutsRes.ok && Array.isArray(workoutsRes.data?.workouts)) {
      workouts = workoutsRes.data.workouts.map(normWorkout);
    } else {
      warnings.push('workouts_failed_' + workoutsRes.status);
    }

    if (!routinesRes.ok && !workoutsRes.ok) {
      const status = routinesRes.status === 401 || workoutsRes.status === 401 ? 401 : 502;
      return json(res, status, {
        connected: status !== 401,
        error: status === 401 ? 'session_expired' : 'hevy_upstream_error',
        warnings,
      }, state.cookie);
    }

    const u = userRes.ok ? userRes.data?.data : null;
    return json(res, 200, {
      connected: true,
      source: 'hevy',
      readonly: true,
      user: u ? { id: str(u.id), name: str(u.name), url: str(u.url) } : null,
      routines,
      workouts,
      counts: {
        routines: routines.length,
        workouts_total: countRes.ok ? num(countRes.data?.workout_count) : null,
        workouts_recent: workouts.length,
      },
      warnings,
      fetched_at: new Date().toISOString(),
    }, state.cookie);
  } catch (e) {
    return json(res, 502, { connected: true, error: 'hevy_fetch_failed', detail: String(e) }, state.cookie);
  }
}
