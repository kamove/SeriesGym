export const STORAGE_KEY = 'seriesgym';
export const SESSION_KEY = 'seriesgym-session';
export const SESSION_VERSION = 1;

export const RING_RADIUS = 85;
export const CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export const DEFAULT_SETTINGS = {
  duration: 3,
  seriesCount: 3,
  sound: true,
  theme: 'dark',
};

export const LIMITS = {
  duration: { min: 1, max: 99 },
  seriesCount: { min: 1, max: 20 },
};
