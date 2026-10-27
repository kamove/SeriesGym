import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clampDuration,
  clampSeriesCount,
  clampVolume,
  DEFAULT_SETTINGS,
  LIMITS,
  nextTheme,
  normalizeSettings,
  SETTINGS_VERSION,
} from '../../src/js/core/settings.js';

test('los valores por defecto son válidos y seguros', () => {
  assert.equal(DEFAULT_SETTINGS.duration, 3);
  assert.equal(DEFAULT_SETTINGS.seriesCount, 3);
  assert.equal(DEFAULT_SETTINGS.sound, true);
  assert.equal(DEFAULT_SETTINGS.volume, 0.7);
  assert.equal(DEFAULT_SETTINGS.theme, 'dark');
  assert.equal(DEFAULT_SETTINGS.notify, false);
});

test('el descanso se limita a 1–99 minutos', () => {
  assert.equal(clampDuration(5), 5);
  assert.equal(clampDuration(0), LIMITS.duration.min);
  assert.equal(clampDuration(100), LIMITS.duration.max);
  assert.equal(clampDuration(3.6), 4);
  assert.equal(clampDuration('7'), 7);
});

test('los valores no numéricos de descanso usan el fallback', () => {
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

test('normaliza ajustes vacíos a los valores por defecto', () => {
  assert.deepEqual(normalizeSettings({}), {
    version: SETTINGS_VERSION,
    theme: 'dark',
    sound: true,
    volume: 0.7,
    duration: 3,
    seriesCount: 3,
    notify: false,
  });
});

test('migra datos antiguos conservando lo válido y descartando el modelo anterior', () => {
  const migrated = normalizeSettings({
    duration: 5,
    seriesCount: 2,
    sound: false,
    theme: 'dark',
    completed: [1],
    restEnabled: true,
    restSeconds: 30,
    autoAdvance: false,
    countdownEnabled: true,
  });

  assert.equal(migrated.version, SETTINGS_VERSION);
  assert.equal(migrated.duration, 5);
  assert.equal(migrated.seriesCount, 2);
  assert.equal(migrated.sound, false);
  assert.equal(migrated.theme, 'dark');
  assert.equal(migrated.volume, 0.7);
  assert.equal(migrated.notify, false);
  assert.equal('restEnabled' in migrated, false);
  assert.equal('restSeconds' in migrated, false);
  assert.equal('autoAdvance' in migrated, false);
  assert.equal('countdownEnabled' in migrated, false);
});

test('normaliza los avisos', () => {
  assert.equal(normalizeSettings({ notify: true }).notify, true);
  assert.equal(normalizeSettings({ notify: 'sí' }).notify, false);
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
  assert.equal(normalized.theme, 'dark');
  assert.equal(normalized.volume, 1);
});

test('un valor que no es objeto vuelve a los valores por defecto', () => {
  assert.equal(normalizeSettings(null).duration, 3);
  assert.equal(normalizeSettings([]).duration, 3);
  assert.equal(normalizeSettings('texto').duration, 3);
});

test('la primera visita usa el tema del sistema como respaldo', () => {
  assert.equal(normalizeSettings({}, { fallbackTheme: 'light' }).theme, 'light');
  assert.equal(normalizeSettings({}, { fallbackTheme: 'dark' }).theme, 'dark');

  // Un "auto" antiguo se resuelve también con el respaldo.
  assert.equal(normalizeSettings({ theme: 'auto' }, { fallbackTheme: 'light' }).theme, 'light');
});

test('el botón de tema alterna oscuro y claro', () => {
  assert.equal(nextTheme('dark'), 'light');
  assert.equal(nextTheme('light'), 'dark');
  assert.equal(nextTheme('desconocido'), 'light');
});
