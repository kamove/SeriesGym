export const SETTINGS_VERSION = 1;

export const THEMES = ['auto', 'dark', 'light'];

export const LIMITS = {
  duration: { min: 1, max: 99 },
  seriesCount: { min: 1, max: 20 },
  restSeconds: { min: 5, max: 600 },
  volume: { min: 0, max: 1 },
};

export const DEFAULT_SETTINGS = {
  version: SETTINGS_VERSION,
  theme: 'auto',
  sound: true,
  volume: 0.7,
  duration: 3,
  seriesCount: 3,
  restEnabled: false,
  restSeconds: 60,
  autoAdvance: true,
  countdownEnabled: false,
  notify: false,
};

function toFiniteNumber(value) {
  if (value === null || value === undefined || typeof value === 'boolean') return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function clampInteger(value, { min, max }, fallback) {
  const number = toFiniteNumber(value);
  if (number === null) return fallback;
  return Math.min(max, Math.max(min, Math.round(number)));
}

export function clampDuration(value, fallback = DEFAULT_SETTINGS.duration) {
  return clampInteger(value, LIMITS.duration, fallback);
}

export function clampSeriesCount(value, fallback = DEFAULT_SETTINGS.seriesCount) {
  return clampInteger(value, LIMITS.seriesCount, fallback);
}

export function clampRestSeconds(value, fallback = DEFAULT_SETTINGS.restSeconds) {
  return clampInteger(value, LIMITS.restSeconds, fallback);
}

export function clampVolume(value, fallback = DEFAULT_SETTINGS.volume) {
  const number = toFiniteNumber(value);
  if (number === null) return fallback;
  return Math.min(LIMITS.volume.max, Math.max(LIMITS.volume.min, number));
}

/**
 * Convierte datos guardados (posiblemente antiguos o corruptos) en ajustes
 * válidos. No borra un tema oscuro/claro ya guardado: el modo automático solo
 * se usa cuando no hay preferencia o es inválida.
 */
export function normalizeSettings(raw) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  return {
    version: SETTINGS_VERSION,
    theme: THEMES.includes(source.theme) ? source.theme : DEFAULT_SETTINGS.theme,
    sound: typeof source.sound === 'boolean' ? source.sound : DEFAULT_SETTINGS.sound,
    volume: clampVolume(source.volume),
    duration: clampDuration(source.duration),
    seriesCount: clampSeriesCount(source.seriesCount),
    restEnabled:
      typeof source.restEnabled === 'boolean' ? source.restEnabled : DEFAULT_SETTINGS.restEnabled,
    restSeconds: clampRestSeconds(source.restSeconds),
    autoAdvance:
      typeof source.autoAdvance === 'boolean' ? source.autoAdvance : DEFAULT_SETTINGS.autoAdvance,
    countdownEnabled:
      typeof source.countdownEnabled === 'boolean'
        ? source.countdownEnabled
        : DEFAULT_SETTINGS.countdownEnabled,
    notify: typeof source.notify === 'boolean' ? source.notify : DEFAULT_SETTINGS.notify,
  };
}

export function resolveTheme(theme, prefersDark) {
  if (theme === 'light') return 'light';
  if (theme === 'dark') return 'dark';
  return prefersDark ? 'dark' : 'light';
}

export function nextTheme(theme) {
  const index = THEMES.indexOf(theme);
  return THEMES[(index + 1) % THEMES.length] ?? 'auto';
}
