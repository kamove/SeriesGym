import assert from 'node:assert/strict';
import test, { beforeEach } from 'node:test';
import { STORAGE_KEY } from '../../src/js/config.js';
import { DEFAULT_SETTINGS, SETTINGS_VERSION } from '../../src/js/core/settings.js';
import { loadSavedState, saveState } from '../../src/js/storage/settings-store.js';

function createMemoryStorage() {
  const items = new Map();
  return {
    getItem: (key) => (items.has(key) ? items.get(key) : null),
    setItem: (key, value) => items.set(key, String(value)),
    removeItem: (key) => items.delete(key),
    clear: () => items.clear(),
  };
}

beforeEach(() => {
  globalThis.localStorage = createMemoryStorage();
});

test('sin datos guardados devuelve los valores por defecto', () => {
  const saved = loadSavedState();
  assert.equal(saved.duration, DEFAULT_SETTINGS.duration);
  assert.equal(saved.seriesCount, DEFAULT_SETTINGS.seriesCount);
  assert.equal(saved.sound, true);
  assert.equal(saved.volume, DEFAULT_SETTINGS.volume);
  assert.equal(saved.theme, 'auto');
  assert.equal(saved.restEnabled, false);
  assert.equal(saved.restSeconds, 60);
  assert.equal(saved.autoAdvance, true);
  assert.equal(saved.countdownEnabled, false);
  assert.equal(saved.notify, false);
  assert.deepEqual(saved.completed, []);
});

test('guarda y recupera el estado completo', () => {
  saveState({
    duration: 5,
    seriesCount: 4,
    sound: false,
    volume: 0.4,
    theme: 'light',
    restEnabled: true,
    restSeconds: 45,
    autoAdvance: false,
    countdownEnabled: true,
    notify: true,
    completed: new Set([1, 3]),
  });

  const saved = loadSavedState();
  assert.equal(saved.duration, 5);
  assert.equal(saved.seriesCount, 4);
  assert.equal(saved.sound, false);
  assert.equal(saved.volume, 0.4);
  assert.equal(saved.theme, 'light');
  assert.equal(saved.restEnabled, true);
  assert.equal(saved.restSeconds, 45);
  assert.equal(saved.autoAdvance, false);
  assert.equal(saved.countdownEnabled, true);
  assert.equal(saved.notify, true);
  assert.deepEqual(saved.completed, [1, 3]);
  assert.equal(JSON.parse(localStorage.getItem(STORAGE_KEY)).version, SETTINGS_VERSION);
});

test('sound solo se desactiva con false explícito', () => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ sound: false }));
  assert.equal(loadSavedState().sound, false);

  localStorage.setItem(STORAGE_KEY, JSON.stringify({}));
  assert.equal(loadSavedState().sound, true);
});

test('un JSON corrupto no rompe la carga', () => {
  localStorage.setItem(STORAGE_KEY, '{no-es-json');
  const saved = loadSavedState();
  assert.equal(saved.duration, DEFAULT_SETTINGS.duration);
  assert.deepEqual(saved.completed, []);
});

test('los valores fuera de rango se recortan en vez de romper', () => {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({ duration: 0, seriesCount: 500, volume: 9, theme: 'neón', restSeconds: 1 }),
  );
  const saved = loadSavedState();
  assert.equal(saved.duration, 1);
  assert.equal(saved.seriesCount, 20);
  assert.equal(saved.volume, 1);
  assert.equal(saved.theme, 'auto');
  assert.equal(saved.restSeconds, 5);
});

test('migra ajustes antiguos sin versión y conserva el tema', () => {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({ duration: 7, seriesCount: 2, sound: false, theme: 'dark', completed: [2] }),
  );

  const saved = loadSavedState();
  assert.equal(saved.duration, 7);
  assert.equal(saved.seriesCount, 2);
  assert.equal(saved.sound, false);
  assert.equal(saved.theme, 'dark');
  assert.equal(saved.volume, DEFAULT_SETTINGS.volume);
  assert.equal(saved.restEnabled, false);
  assert.equal(saved.restSeconds, DEFAULT_SETTINGS.restSeconds);
  assert.equal(saved.notify, false);
  assert.deepEqual(saved.completed, [2]);
});

test('sanea las series completadas guardadas', () => {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      seriesCount: 3,
      completed: [1, 2, 2, 5, 0, -1, '2', 'x', 3.5],
    }),
  );

  assert.deepEqual(loadSavedState().completed, [1, 2]);
});

test('un valor que no es objeto vuelve a los valores por defecto', () => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify([1, 2, 3]));
  const saved = loadSavedState();
  assert.equal(saved.duration, DEFAULT_SETTINGS.duration);
  assert.deepEqual(saved.completed, []);
});

test('si el almacenamiento falla, guardar no lanza', () => {
  globalThis.localStorage = {
    getItem: () => null,
    setItem: () => {
      throw new Error('QuotaExceededError');
    },
  };
  assert.doesNotThrow(() =>
    saveState({
      duration: 3,
      seriesCount: 3,
      sound: true,
      volume: 0.7,
      theme: 'auto',
      restEnabled: false,
      restSeconds: 60,
      autoAdvance: true,
      countdownEnabled: false,
      notify: false,
      completed: new Set(),
    }),
  );
});
