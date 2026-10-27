import assert from 'node:assert/strict';
import test, { beforeEach } from 'node:test';
import {
  isWakeLockActive,
  releaseWakeLock,
  requestWakeLock,
  supportsWakeLock,
} from '../../src/js/platform/wake-lock.js';

let requests = 0;
let sentinel = null;

function createSentinel() {
  const listeners = new Set();
  const value = {
    released: false,
    addEventListener(type, listener) {
      if (type === 'release') listeners.add(listener);
    },
    async release() {
      value.released = true;
      for (const listener of listeners) listener();
    },
  };
  return value;
}

beforeEach(() => {
  releaseWakeLock();
  requests = 0;
  sentinel = createSentinel();

  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      wakeLock: {
        async request(type) {
          requests++;
          assert.equal(type, 'screen');
          return sentinel;
        },
      },
    },
  });
});

test('pide el wake lock una sola vez y lo mantiene activo', async () => {
  assert.equal(supportsWakeLock(), true);
  assert.equal(await requestWakeLock(), true);
  assert.equal(requests, 1);
  assert.equal(isWakeLockActive(), true);

  assert.equal(await requestWakeLock(), true);
  assert.equal(requests, 1);
});

test('liberar permite volver a pedirlo', async () => {
  await requestWakeLock();
  releaseWakeLock();

  assert.equal(isWakeLockActive(), false);
  assert.equal(sentinel.released, true);

  assert.equal(await requestWakeLock(), true);
  assert.equal(requests, 2);
});

test('si la petición falla devuelve false sin romper', async () => {
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      wakeLock: {
        request: async () => {
          throw new Error('NotAllowedError');
        },
      },
    },
  });

  assert.equal(await requestWakeLock(), false);
  assert.equal(isWakeLockActive(), false);
});

test('sin soporte devuelve false', async () => {
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {},
  });

  assert.equal(supportsWakeLock(), false);
  assert.equal(await requestWakeLock(), false);
});
