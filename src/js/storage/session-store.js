import { SESSION_KEY, SESSION_VERSION } from '../config.js';

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

export function saveSession(timer) {
  try {
    localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ version: SESSION_VERSION, ...timer.snapshot() }),
    );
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

    if (data.running) {
      if (!isFiniteNumber(data.endsAt)) return null;
      return {
        totalMs: data.totalMs,
        remainingMs: data.remainingMs,
        running: true,
        endsAt: data.endsAt,
      };
    }

    return {
      totalMs: data.totalMs,
      remainingMs: Math.min(data.remainingMs, data.totalMs),
      running: false,
      endsAt: null,
    };
  } catch (error) {
    return null;
  }
}
