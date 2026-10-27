import assert from 'node:assert/strict';
import test, { beforeEach } from 'node:test';
import {
  canNotify,
  notificationPermission,
  notify,
  requestNotificationPermission,
  supportsNotifications,
} from '../../src/js/platform/notifications.js';

class FakeNotification {
  static permission = 'granted';
  static requestResult = 'granted';
  static calls = [];
  static requestCalls = 0;

  static async requestPermission() {
    FakeNotification.requestCalls++;
    return FakeNotification.requestResult;
  }

  constructor(title, options) {
    FakeNotification.calls.push({ title, options });
    this.close = () => {};
  }
}

beforeEach(() => {
  FakeNotification.permission = 'granted';
  FakeNotification.requestResult = 'granted';
  FakeNotification.calls = [];
  FakeNotification.requestCalls = 0;
  globalThis.window = { Notification: FakeNotification };
});

test('detecta el permiso y envía la notificación con icono', () => {
  assert.equal(supportsNotifications(), true);
  assert.equal(notificationPermission(), 'granted');
  assert.equal(canNotify(), true);

  assert.equal(notify('Serie 1 completada', 'Descanso de 60 segundos'), true);
  assert.equal(FakeNotification.calls.length, 1);
  assert.equal(FakeNotification.calls[0].title, 'Serie 1 completada');
  assert.equal(FakeNotification.calls[0].options.body, 'Descanso de 60 segundos');
  assert.match(FakeNotification.calls[0].options.icon, /icon-192\.png$/);
});

test('con permiso denegado no envía nada', () => {
  FakeNotification.permission = 'denied';

  assert.equal(canNotify(), false);
  assert.equal(notify('Hola', 'Mundo'), false);
  assert.equal(FakeNotification.calls.length, 0);
});

test('pide permiso cuando está en default', async () => {
  FakeNotification.permission = 'default';

  assert.equal(await requestNotificationPermission(), true);
  assert.equal(FakeNotification.requestCalls, 1);

  FakeNotification.permission = 'default';
  FakeNotification.requestResult = 'denied';
  assert.equal(await requestNotificationPermission(), false);
});

test('no vuelve a pedir permiso si ya está concedido o denegado', async () => {
  assert.equal(await requestNotificationPermission(), true);
  assert.equal(FakeNotification.requestCalls, 0);

  FakeNotification.permission = 'denied';
  assert.equal(await requestNotificationPermission(), false);
  assert.equal(FakeNotification.requestCalls, 0);
});

test('si el navegador lanza al construir, devuelve false', () => {
  class ThrowingNotification {
    static permission = 'granted';
    constructor() {
      throw new Error('Not supported');
    }
  }
  globalThis.window = { Notification: ThrowingNotification };

  assert.equal(notify('Hola', 'Mundo'), false);
});

test('sin API de notificaciones devuelve unsupported', () => {
  globalThis.window = {};

  assert.equal(supportsNotifications(), false);
  assert.equal(notificationPermission(), 'unsupported');
  assert.equal(canNotify(), false);
  assert.equal(notify('Hola', 'Mundo'), false);
});
