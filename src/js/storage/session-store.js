import { SESSION_KEY, SESSION_VERSION } from '../config.js';
import { PHASES } from '../core/workout.js';

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

export function saveSession(workout, tracker) {
  try {
    const payload = { version: SESSION_VERSION, ...workout.snapshot() };
    if (tracker) payload.log = tracker.snapshot();
    localStorage.setItem(SESSION_KEY, JSON.stringify(payload));
  } catch (error) {
    // Sin persistencia (modo privado o cuota llena): la app sigue funcionando.
  }
}

export function loadSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;

    const data = JSON.parse(raw);
    if (!data || data.version !== SESSION_VERSION) return null;
    if (!isFiniteNumber(data.totalMs) || data.totalMs <= 0) return null;
    if (!isFiniteNumber(data.remainingMs) || data.remainingMs < 0) return null;

    if (data.running && !isFiniteNumber(data.endsAt)) return null;

    const phase = PHASES.includes(data.phase) ? data.phase : 'idle';
    const seriesIndex =
      Number.isInteger(data.seriesIndex) && data.seriesIndex >= 1 && data.seriesIndex <= 100
        ? data.seriesIndex
        : 1;
    const restSeries =
      Number.isInteger(data.restSeries) && data.restSeries >= 1 && data.restSeries <= 100
        ? data.restSeries
        : 0;
    const completed = Array.isArray(data.completed) ? data.completed : null;

    return {
      phase,
      seriesIndex,
      restSeries,
      finalRest: Boolean(data.finalRest),
      completed,
      totalMs: data.totalMs,
      remainingMs: data.running
        ? data.remainingMs
        : Math.min(data.remainingMs, data.totalMs),
      running: Boolean(data.running),
      endsAt: data.running ? data.endsAt : null,
      ...(data.log && typeof data.log === 'object' ? { log: data.log } : {}),
    };
  } catch (error) {
    return null;
  }
}
