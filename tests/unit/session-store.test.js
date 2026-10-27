import assert from 'node:assert/strict';
import test, { beforeEach } from 'node:test';
import { SESSION_KEY, SESSION_VERSION } from '../../src/js/config.js';
import { loadSession, saveSession } from '../../src/js/storage/session-store.js';

function createMemoryStorage() {
  const items = new Map();
  return {
    getItem: (key) => (items.has(key) ? items.get(key) : null),
    setItem: (key, value) => items.set(key, String(value)),
    removeItem: (key) => items.delete(key),
    clear: () => items.clear(),
  };
}

function fakeWorkout(snapshot) {
  return { snapshot: () => snapshot };
}

const REST = {
  phase: 'rest',
  seriesIndex: 2,
  restSeries: 2,
  finalRest: false,
  completed: [1],
  totalMs: 180000,
  remainingMs: 120000,
  running: false,
  endsAt: null,
};

beforeEach(() => {
  globalThis.localStorage = createMemoryStorage();
});

test('sin sesión guardada devuelve null', () => {
  assert.equal(loadSession(), null);
});

test('guarda y recupera una sesión pausada', () => {
  saveSession(fakeWorkout(REST));
  assert.deepEqual(loadSession(), REST);
});

test('guarda y recupera un descanso final en marcha', () => {
  const running = {
    ...REST,
    finalRest: true,
    completed: [1, 2],
    remainingMs: 60000,
    running: true,
    endsAt: Date.now() + 60000,
  };
  saveSession(fakeWorkout(running));
  assert.deepEqual(loadSession(), running);
});

test('añade la versión 2 del formato', () => {
  saveSession(fakeWorkout(REST));
  const stored = JSON.parse(localStorage.getItem(SESSION_KEY));
  assert.equal(stored.version, 2);
  assert.equal(SESSION_VERSION, 2);
});

test('una sesión de la versión anterior se descarta', () => {
  localStorage.setItem(
    SESSION_KEY,
    JSON.stringify({
      version: 1,
      phase: 'work',
      totalMs: 180000,
      remainingMs: 90000,
      running: false,
      endsAt: null,
    }),
  );

  assert.equal(loadSession(), null);
});

test('una fase desconocida se interpreta como reposo', () => {
  localStorage.setItem(
    SESSION_KEY,
    JSON.stringify({ ...REST, phase: 'inventada', version: SESSION_VERSION }),
  );
  assert.equal(loadSession().phase, 'idle');
});

test('un JSON corrupto devuelve null', () => {
  localStorage.setItem(SESSION_KEY, '{no-es-json');
  assert.equal(loadSession(), null);
});

test('una versión futura devuelve null', () => {
  localStorage.setItem(
    SESSION_KEY,
    JSON.stringify({ ...REST, version: SESSION_VERSION + 1 }),
  );
  assert.equal(loadSession(), null);
});

test('valores inválidos devuelven null', () => {
  const invalidSessions = [
    { totalMs: 0, remainingMs: 0, running: false },
    { totalMs: 180000, remainingMs: -1, running: false },
    { totalMs: '180000', remainingMs: 1000, running: false },
    { totalMs: 180000, remainingMs: 1000, running: true },
  ];

  for (const session of invalidSessions) {
    localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ ...session, version: SESSION_VERSION }),
    );
    assert.equal(loadSession(), null, JSON.stringify(session));
  }
});

test('el tiempo restante no puede superar el total', () => {
  localStorage.setItem(
    SESSION_KEY,
    JSON.stringify({
      version: SESSION_VERSION,
      totalMs: 60000,
      remainingMs: 90000,
      running: false,
      endsAt: null,
    }),
  );

  assert.equal(loadSession().remainingMs, 60000);
});

test('si el almacenamiento falla, guardar no lanza', () => {
  globalThis.localStorage = {
    getItem: () => null,
    setItem: () => {
      throw new Error('QuotaExceededError');
    },
  };

  assert.doesNotThrow(() => saveSession(fakeWorkout(REST)));
});
