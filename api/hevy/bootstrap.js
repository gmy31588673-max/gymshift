import { getSession, ensureFresh, refreshSession, sessionCookie, json } from '../_lib.js';

const BASE = 'https://api.hevyapp.com/v1';
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v) => (typeof v === 'string' ? v : null);
const arr = (v) => (Array.isArray(v) ? v : []);

function normSet(s) {
  s = s || {};
  return { type: str(s.type) || 'normal', weight_kg: num(s.weight_kg), reps: num(s.reps),
    distance_meters: num(s.distance_meters), duration_seconds: num(s.duration_seconds), rpe: num(s.rpe) };
}
function normExercise(e) {
  e = e || {};
  return { exercise_template_id: str(e.exercise_template_id), title: str(e.title) || '未命名动作',
    notes: str(e.notes), rest_seconds: num(e.rest_seconds), superset_id: num(e.superset_id),
    sets: arr(e.sets).map(normSet) };
}
function normRoutine(r) {
  r = r || {};
  return { id: str(r.id), title: str(r.title) || '未命名课表', folder_id: num(r.folder_id),
    updated_at: str(r.updated_at), created_at: str(r.created_at), exercises: arr(r.exercises).map(normExercise) };
}
function normWorkout(w) {
  w = w || {};
  return { id: str(w.id), title: str(w.title) || '未命名训练', description: str(w.description),
    start_time: str(w.start_time), end_time: str(w.end_time), updated_at: str(w.updated_at),
    exercises: arr(w.exercises).map(normExercise) };
}
function detail(data) {
  if (!data || typeof data !== 'object') return null;
  const v = data.error || data.message || data.detail || data.code;
  return typeof v === 'string' ? v.slice(0, 200) : null;
}
async function hevy(path, state) {
  const call = () => fetch(BASE + path, { headers: { authorization: 'Bearer ' + state.session.access_token } });
  let res = await call();
  if (res.status === 401 && !state.retried) {
    state.retried = true;
    try {
      state.session = await refreshSession(state.session);
      state.cookie = sessionCookie(state.session);
      res = await call();
    } catch { /* keep original 401 */ }
  }
  const data = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, data, detail: detail(data) };
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return json(res, 405, { error: 'method_not_allowed' });
  const session = getSession(req);
  if (!session) return json(res, 401, { connected: false, error: 'not_connected' });
  const fresh = await ensureFresh(session);
  const state = { session: fresh.session, cookie: fresh.refreshed ? sessionCookie(fresh.session) : null, retried: false };
  const send = (status, obj) => json(res, status, obj, state.cookie ? [state.cookie] : []);
  const warnings = [];
  try {
    const userRes = await hevy('/user/info', state);
    const routinesRes = await hevy('/routines?page=1&pageSize=10', state);
    const workoutsRes = await hevy('/workouts?page=1&pageSize=10', state);
    const countRes = await hevy('/workouts/count', state);
    let routines = [];
    if (routinesRes.ok && Array.isArray(routinesRes.data?.routines)) {
      routines = routinesRes.data.routines.map(normRoutine);
      const pages = Math.min(Number(routinesRes.data.page_count) || 1, 5);
      for (let page = 2; page <= pages; page++) {
        const more = await hevy('/routines?page=' + page + '&pageSize=10', state);
        if (more.ok && Array.isArray(more.data?.routines)) routines = routines.concat(more.data.routines.map(normRoutine));
        else { warnings.push('routines_page_' + page + '_failed_' + more.status); break; }
      }
    } else warnings.push('routines_failed_' + routinesRes.status + (routinesRes.detail ? ':' + routinesRes.detail : ''));
    let workouts = [];
    if (workoutsRes.ok && Array.isArray(workoutsRes.data?.workouts)) workouts = workoutsRes.data.workouts.map(normWorkout);
    else warnings.push('workouts_failed_' + workoutsRes.status + (workoutsRes.detail ? ':' + workoutsRes.detail : ''));
    const upstream = { user: userRes.status, routines: routinesRes.status, workouts: workoutsRes.status, count: countRes.status };
    if (!routinesRes.ok && !workoutsRes.ok) {
      return send(502, { connected: userRes.ok, error: 'hevy_data_unavailable', upstream, warnings });
    }
    const u = userRes.ok ? userRes.data?.data : null;
    return send(200, {
      connected: true, source: 'hevy', readonly: true, upstream,
      user: u ? { id: str(u.id), name: str(u.name), url: str(u.url) } : null,
      routines, workouts,
      counts: { routines: routines.length,
        workouts_total: countRes.ok ? num(countRes.data?.workout_count) : null,
        workouts_recent: workouts.length },
      warnings, fetched_at: new Date().toISOString(),
    });
  } catch (e) {
    return send(502, { connected: true, error: 'hevy_fetch_failed', detail: String(e) });
  }
}
