import { STORAGE_KEY } from '../config.js';
import { normalizeSettings, SETTINGS_VERSION } from '../core/settings.js';

function sanitizeCompleted(value, seriesCount) {
  if (!Array.isArray(value)) return [];
  const completed = new Set();
  for (const item of value) {
    const number = Number(item);
    if (Number.isInteger(number) && number >= 1 && number <= seriesCount) {
      completed.add(number);
    }
  }
  return [...completed].sort((a, b) => a - b);
}

export function loadSavedState() {
  let raw = {};

  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        raw = parsed;
      }
    }
  } catch (error) {
    // Datos corruptos o localStorage no disponible: usar valores por defecto.
  }

  const prefersDark =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : true;

  const settings = normalizeSettings(raw, {
    fallbackTheme: prefersDark ? 'dark' : 'light',
  });
  return {
    ...settings,
    completed: sanitizeCompleted(raw.completed, settings.seriesCount),
  };
}

export function saveState(state) {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: SETTINGS_VERSION,
        theme: state.theme,
        sound: state.sound,
        volume: state.volume,
        duration: state.duration,
        seriesCount: state.seriesCount,
        notify: state.notify,
        completed: Array.from(state.completed),
      }),
    );
  } catch (error) {
    // Sin persistencia (modo privado o cuota llena): la app sigue funcionando.
  }
}
