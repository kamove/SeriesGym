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

const WORK = {
  phase: 'work',
  seriesIndex: 2,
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
  saveSession(fakeWorkout(WORK));
  assert.deepEqual(loadSession(), WORK);
});

test('guarda y recupera una sesión en marcha', () => {
  const running = {
    ...WORK,
    phase: 'rest',
    remainingMs: 60000,
    running: true,
    endsAt: Date.now() + 60000,
  };
  saveSession(fakeWorkout(running));
  assert.deepEqual(loadSession(), running);
});

test('añade la versión del formato', () => {
  saveSession(fakeWorkout(WORK));
  const stored = JSON.parse(localStorage.getItem(SESSION_KEY));
  assert.equal(stored.version, SESSION_VERSION);
});

test('una sesión antigua sin fase se interpreta como serie', () => {
  localStorage.setItem(
    SESSION_KEY,
    JSON.stringify({
      version: SESSION_VERSION,
      totalMs: 180000,
      remainingMs: 90000,
      running: false,
      endsAt: null,
    }),
  );

  const session = loadSession();
  assert.equal(session.phase, 'work');
  assert.equal(session.seriesIndex, 1);
  assert.equal(session.completed, null);
});

test('una fase desconocida se interpreta como serie', () => {
  localStorage.setItem(
    SESSION_KEY,
    JSON.stringify({ ...WORK, phase: 'inventada', version: SESSION_VERSION }),
  );
  assert.equal(loadSession().phase, 'work');
});

test('un JSON corrupto devuelve null', () => {
  localStorage.setItem(SESSION_KEY, '{no-es-json');
  assert.equal(loadSession(), null);
});

test('una versión desconocida devuelve null', () => {
  localStorage.setItem(
    SESSION_KEY,
    JSON.stringify({ ...WORK, version: SESSION_VERSION + 1 }),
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
    localStorage.setItem(SESSION_KEY, JSON.stringify({ ...session, version: SESSION_VERSION }));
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

  assert.doesNotThrow(() => saveSession(fakeWorkout(WORK)));
});
