import assert from 'node:assert/strict';
import test, { beforeEach } from 'node:test';
import {
  addSession,
  clearHistory,
  exportHistory,
  importHistory,
  listSessions,
  normalizeSession,
} from '../../src/js/storage/history-store.js';

function createMemoryStorage() {
  const items = new Map();
  return {
    getItem: (key) => (items.has(key) ? items.get(key) : null),
    setItem: (key, value) => items.set(key, String(value)),
    removeItem: (key) => items.delete(key),
    clear: () => items.clear(),
  };
}

function session(overrides = {}) {
  const startedAt = new Date(2026, 2, 2, 10, 0, 0).getTime();
  return {
    id: 's1',
    startedAt,
    endedAt: startedAt + 20 * 60000,
    workSeconds: 180,
    restSeconds: 60,
    totalSeries: 3,
    completedSeries: 3,
    series: [
      { index: 1, startedAt, endedAt: startedAt + 5 * 60000, seconds: 300 },
      { index: 2, startedAt: startedAt + 6 * 60000, endedAt: startedAt + 10 * 60000, seconds: 240 },
    ],
    ...overrides,
  };
}

beforeEach(() => {
  globalThis.localStorage = createMemoryStorage();
});

test('guarda y lista sesiones ordenadas de más reciente a más antigua', async () => {
  const older = session({ id: 'old', startedAt: new Date(2026, 2, 1, 10).getTime() });
  older.endedAt = older.startedAt + 20 * 60000;

  await addSession(session());
  await addSession(older);

  const sessions = await listSessions();
  assert.equal(sessions.length, 2);
  assert.deepEqual(sessions.map((entry) => entry.id), ['s1', 'old']);
});

test('sanea los datos al guardar', async () => {
  const saved = await addSession(
    session({
      totalSeries: 500,
      completedSeries: 99,
      workSeconds: 0,
      restSeconds: 9999,
      series: [
        { index: 1, startedAt: 0, endedAt: 1000 },
        { index: 'x', startedAt: 0, endedAt: 1000 },
      ],
    }),
  );

  assert.equal(saved, true);
  const [stored] = await listSessions();
  assert.equal(stored.totalSeries, 20);
  assert.equal(stored.completedSeries, 20);
  assert.equal(stored.workSeconds, 0);
  assert.equal(stored.restSeconds, 600);
  assert.equal(stored.series.length, 1);
});

test('descarta registros inválidos', () => {
  assert.equal(normalizeSession(null), null);
  assert.equal(normalizeSession({ startedAt: 'ayer' }), null);
  assert.equal(normalizeSession({ startedAt: 1000, endedAt: 500 }), null);
});

test('exporta el historial con versión y fecha', async () => {
  await addSession(session());
  const payload = await exportHistory(new Date('2026-03-04T12:00:00Z'));

  assert.equal(payload.version, 1);
  assert.equal(payload.exportedAt, '2026-03-04T12:00:00.000Z');
  assert.equal(payload.sessions.length, 1);
});

test('importa sesiones y evita duplicados', async () => {
  const payload = { sessions: [session()] };

  const first = await importHistory(payload);
  assert.equal(first.added, 1);
  assert.equal((await listSessions()).length, 1);

  const second = await importHistory(payload);
  assert.equal(second.added, 0);
  assert.equal((await listSessions()).length, 1);
});

test('importar un archivo inválido lanza un error claro', async () => {
  await assert.rejects(() => importHistory({ foo: 'bar' }), /Formato de historial/);
});

test('exportar, borrar e importar restaura el historial', async () => {
  await addSession(session());
  const payload = await exportHistory();

  await clearHistory();
  assert.deepEqual(await listSessions(), []);

  const result = await importHistory(payload);
  assert.equal(result.added, 1);
  assert.equal((await listSessions()).length, 1);
});

test('si localStorage falla no lanza', async () => {
  globalThis.localStorage = {
    getItem: () => null,
    setItem: () => {
      throw new Error('QuotaExceededError');
    },
    removeItem: () => {
      throw new Error('QuotaExceededError');
    },
  };

  await assert.doesNotReject(async () => {
    await addSession(session());
    await clearHistory();
  });
});
