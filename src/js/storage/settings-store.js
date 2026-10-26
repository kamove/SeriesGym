import { DEFAULT_SETTINGS, STORAGE_KEY } from '../config.js';

function normalizeSaved(saved) {
  return {
    theme: saved.theme || DEFAULT_SETTINGS.theme,
    sound: saved.sound !== false,
    duration: saved.duration || DEFAULT_SETTINGS.duration,
    seriesCount: saved.seriesCount || DEFAULT_SETTINGS.seriesCount,
    completed: saved.completed || [],
  };
}

export function loadSavedState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      return normalizeSaved(JSON.parse(raw));
    }
  } catch (error) {
    // Datos corruptos o localStorage no disponible: usar valores por defecto.
  }
  return { ...DEFAULT_SETTINGS, completed: [] };
}

export function saveState(state) {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        theme: state.theme,
        sound: state.sound,
        duration: state.duration,
        seriesCount: state.seriesCount,
        completed: Array.from(state.completed),
      }),
    );
  } catch (error) {
    // Sin persistencia (modo privado o cuota llena): la app sigue funcionando.
  }
}
