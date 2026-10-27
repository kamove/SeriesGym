import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clampDuration,
  clampRestSeconds,
  clampSeriesCount,
  clampVolume,
  DEFAULT_SETTINGS,
  LIMITS,
  nextTheme,
  normalizeSettings,
  resolveTheme,
  SETTINGS_VERSION,
} from '../../src/js/core/settings.js';

test('los valores por defecto son válidos y seguros', () => {
  assert.equal(DEFAULT_SETTINGS.duration, 3);
  assert.equal(DEFAULT_SETTINGS.seriesCount, 3);
  assert.equal(DEFAULT_SETTINGS.sound, true);
  assert.equal(DEFAULT_SETTINGS.volume, 0.7);
  assert.equal(DEFAULT_SETTINGS.theme, 'auto');
  assert.equal(DEFAULT_SETTINGS.restEnabled, false);
  assert.equal(DEFAULT_SETTINGS.restSeconds, 60);
  assert.equal(DEFAULT_SETTINGS.autoAdvance, true);
  assert.equal(DEFAULT_SETTINGS.countdownEnabled, false);
  assert.equal(DEFAULT_SETTINGS.notify, false);
});

test('la duración se limita a 1–99 minutos', () => {
  assert.equal(clampDuration(5), 5);
  assert.equal(clampDuration(0), LIMITS.duration.min);
  assert.equal(clampDuration(100), LIMITS.duration.max);
  assert.equal(clampDuration(3.6), 4);
  assert.equal(clampDuration('7'), 7);
});

test('los valores no numéricos de duración usan el fallback', () => {
  assert.equal(clampDuration(''), 3);
  assert.equal(clampDuration('abc'), 3);
  assert.equal(clampDuration(null), 3);
  assert.equal(clampDuration(undefined, 5), 5);
});

test('el número de series se limita a 1–20', () => {
  assert.equal(clampSeriesCount(4), 4);
  assert.equal(clampSeriesCount(0), 1);
  assert.equal(clampSeriesCount(21), 20);
  assert.equal(clampSeriesCount(2.4), 2);
  assert.equal(clampSeriesCount('3'), 3);
  assert.equal(clampSeriesCount('', 7), 7);
});

test('el volumen se limita a 0–1', () => {
  assert.equal(clampVolume(0.35), 0.35);
  assert.equal(clampVolume(-1), 0);
  assert.equal(clampVolume(2), 1);
  assert.equal(clampVolume('0.5'), 0.5);
  assert.equal(clampVolume(''), 0.7);
  assert.equal(clampVolume(Number.NaN), 0.7);
});

test('el descanso se limita a 5–600 segundos', () => {
  assert.equal(clampRestSeconds(60), 60);
  assert.equal(clampRestSeconds(0), LIMITS.restSeconds.min);
  assert.equal(clampRestSeconds(999), LIMITS.restSeconds.max);
  assert.equal(clampRestSeconds('90'), 90);
  assert.equal(clampRestSeconds('', 45), 45);
});

test('normaliza ajustes vacíos a los valores por defecto', () => {
  assert.deepEqual(normalizeSettings({}), {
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
  });
});

test('migra datos antiguos conservando lo válido', () => {
  const migrated = normalizeSettings({
    duration: 5,
    seriesCount: 2,
    sound: false,
    theme: 'dark',
    completed: [1],
  });

  assert.equal(migrated.version, SETTINGS_VERSION);
  assert.equal(migrated.duration, 5);
  assert.equal(migrated.seriesCount, 2);
  assert.equal(migrated.sound, false);
  assert.equal(migrated.theme, 'dark');
  assert.equal(migrated.volume, 0.7);
  assert.equal(migrated.restEnabled, false);
  assert.equal(migrated.restSeconds, 60);
});

test('normaliza los ajustes de entrenamiento', () => {
  const normalized = normalizeSettings({
    restEnabled: true,
    restSeconds: 45,
    autoAdvance: false,
    countdownEnabled: true,
    notify: true,
  });

  assert.equal(normalized.restEnabled, true);
  assert.equal(normalized.restSeconds, 45);
  assert.equal(normalized.autoAdvance, false);
  assert.equal(normalized.countdownEnabled, true);
  assert.equal(normalized.notify, true);
});

test('los ajustes corruptos se sanean', () => {
  const normalized = normalizeSettings({
    duration: 500,
    seriesCount: 0,
    sound: 'sí',
    theme: 'neón',
    volume: 3,
  });

  assert.equal(normalized.duration, 99);
  assert.equal(normalized.seriesCount, 1);
  assert.equal(normalized.sound, true);
  assert.equal(normalized.theme, 'auto');
  assert.equal(normalized.volume, 1);
});

test('un valor que no es objeto vuelve a los valores por defecto', () => {
  assert.equal(normalizeSettings(null).duration, 3);
  assert.equal(normalizeSettings([]).duration, 3);
  assert.equal(normalizeSettings('texto').duration, 3);
});

test('el tema automático sigue la preferencia del sistema', () => {
  assert.equal(resolveTheme('auto', true), 'dark');
  assert.equal(resolveTheme('auto', false), 'light');
});

test('un tema explícito no depende del sistema', () => {
  assert.equal(resolveTheme('dark', false), 'dark');
  assert.equal(resolveTheme('light', true), 'light');
  assert.equal(resolveTheme('desconocido', true), 'dark');
});

test('el botón de tema recorre auto → oscuro → claro', () => {
  assert.equal(nextTheme('auto'), 'dark');
  assert.equal(nextTheme('dark'), 'light');
  assert.equal(nextTheme('light'), 'auto');
  assert.equal(nextTheme('desconocido'), 'auto');
});
