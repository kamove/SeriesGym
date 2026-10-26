import assert from 'node:assert/strict';
import test, { beforeEach } from 'node:test';
import { DEFAULT_SETTINGS, STORAGE_KEY } from '../../src/js/config.js';
import { loadSavedState, saveState } from '../../src/js/storage/settings-store.js';

function createMemoryStorage() {
  const items = new Map();
  return {
    getItem: (key) => (items.has(key) ? items.get(key) : null),
    setItem: (key, value) => items.set(key, String(value)),
    removeItem: (key) => items.delete(key),
    clear: () => items.clear(),
    key: (index) => [...items.keys()][index] ?? null,
    get length() {
      return items.size;
    },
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
  assert.equal(saved.theme, 'dark');
  assert.deepEqual(saved.completed, []);
});

test('guarda y recupera el estado completo', () => {
  saveState({
    duration: 5,
    seriesCount: 4,
    sound: false,
    theme: 'light',
    completed: new Set([1, 3]),
  });

  const saved = loadSavedState();
  assert.equal(saved.duration, 5);
  assert.equal(saved.seriesCount, 4);
  assert.equal(saved.sound, false);
  assert.equal(saved.theme, 'light');
  assert.deepEqual(saved.completed, [1, 3]);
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

test('los valores a cero caen a los valores por defecto', () => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ duration: 0, seriesCount: 0 }));
  const saved = loadSavedState();
  assert.equal(saved.duration, DEFAULT_SETTINGS.duration);
  assert.equal(saved.seriesCount, DEFAULT_SETTINGS.seriesCount);
});

test('si el almacenamiento falla, guardar no lanza', () => {
  globalThis.localStorage = {
    getItem: () => null,
    setItem: () => {
      throw new Error('QuotaExceededError');
    },
  };
  assert.doesNotThrow(() =>
    saveState({ duration: 3, seriesCount: 3, sound: true, theme: 'dark', completed: new Set() }),
  );
});
