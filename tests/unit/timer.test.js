import assert from 'node:assert/strict';
import test from 'node:test';
import { createTimer } from '../../src/js/core/timer.js';

function createClock(initial = 1_000_000) {
  let current = initial;
  return {
    now: () => current,
    advance(milliseconds) {
      current += milliseconds;
    },
  };
}

const TOTAL = 180000;

function startedTimer() {
  const clock = createClock();
  const timer = createTimer(clock.now);
  timer.setDuration(TOTAL);
  timer.start();
  return { clock, timer };
}

test('empieza con la duración completa y cuenta hacia atrás', () => {
  const { clock, timer } = startedTimer();
  assert.equal(timer.running, true);
  assert.equal(timer.remainingMs, TOTAL);

  clock.advance(1000);
  assert.deepEqual(timer.tick(), { justEnded: false, remainingMs: TOTAL - 1000 });
});

test('no acumula deriva con ticks irregulares', () => {
  const { clock, timer } = startedTimer();

  clock.advance(250);
  timer.tick();
  clock.advance(1700);
  timer.tick();
  clock.advance(59);
  timer.tick();

  assert.equal(timer.remainingMs, TOTAL - (250 + 1700 + 59));
});

test('el tiempo en segundo plano no se pierde (sin ticks)', () => {
  const { clock, timer } = startedTimer();

  clock.advance(120000);
  const result = timer.tick();

  assert.equal(result.remainingMs, 60000);
  assert.equal(result.justEnded, false);
});

test('pausa congela el tiempo y reanudar continúa desde ahí', () => {
  const { clock, timer } = startedTimer();

  clock.advance(5000);
  timer.pause();
  const paused = timer.remainingMs;
  assert.equal(paused, TOTAL - 5000);
  assert.equal(timer.running, false);

  clock.advance(10000);
  assert.equal(timer.remainingMs, paused);

  timer.start();
  clock.advance(1000);
  assert.equal(timer.remainingMs, paused - 1000);
});

test('pausar sin estar en marcha no cambia nada', () => {
  const clock = createClock();
  const timer = createTimer(clock.now);
  timer.setDuration(TOTAL);

  timer.pause();
  assert.equal(timer.remainingMs, TOTAL);
  assert.equal(timer.running, false);
});

test('el final se notifica una sola vez', () => {
  const { clock, timer } = startedTimer();

  clock.advance(TOTAL);
  const first = timer.tick();
  assert.equal(first.justEnded, true);
  assert.equal(first.remainingMs, 0);
  assert.equal(timer.running, false);

  clock.advance(5000);
  assert.equal(timer.tick().justEnded, false);
});

test('tras terminar, un toque vuelve a empezar desde la duración completa', () => {
  const { clock, timer } = startedTimer();
  clock.advance(TOTAL);
  timer.tick();

  assert.equal(timer.start(), true);
  assert.equal(timer.running, true);
  assert.equal(timer.remainingMs, TOTAL);

  clock.advance(3000);
  assert.equal(timer.remainingMs, TOTAL - 3000);
});

test('reset vuelve al inicio y puede mantenerse en marcha', () => {
  const { clock, timer } = startedTimer();
  clock.advance(30000);
  timer.tick();

  timer.reset(true);
  assert.equal(timer.running, true);
  assert.equal(timer.remainingMs, TOTAL);

  clock.advance(1000);
  assert.equal(timer.remainingMs, TOTAL - 1000);

  timer.reset();
  assert.equal(timer.running, false);
  assert.equal(timer.remainingMs, TOTAL);
});

test('setDuration detiene y fija el nuevo total', () => {
  const { timer } = startedTimer();
  timer.setDuration(60000);

  assert.equal(timer.running, false);
  assert.equal(timer.totalMs, 60000);
  assert.equal(timer.remainingMs, 60000);
  assert.equal(timer.ratio, 1);
});

test('el ratio refleja el progreso', () => {
  const { clock, timer } = startedTimer();
  assert.equal(timer.ratio, 1);

  clock.advance(TOTAL / 2);
  assert.equal(timer.ratio, 0.5);

  clock.advance(TOTAL / 2);
  timer.tick();
  assert.equal(timer.ratio, 0);
});

test('restaura una sesión en marcha con el tiempo restante correcto', () => {
  const clock = createClock();
  const timer = createTimer(clock.now);

  timer.load({
    totalMs: 120000,
    remainingMs: 5000,
    running: true,
    endsAt: clock.now() + 30000,
  });

  assert.equal(timer.running, true);
  assert.equal(timer.remainingMs, 30000);
  assert.equal(timer.ratio, 0.25);
});

test('restaura una sesión expirada y avisa una sola vez', () => {
  const clock = createClock();
  const timer = createTimer(clock.now);

  timer.load({
    totalMs: 120000,
    remainingMs: 5000,
    running: true,
    endsAt: clock.now() - 1000,
  });

  assert.equal(timer.remainingMs, 0);
  assert.equal(timer.tick().justEnded, true);
  assert.equal(timer.tick().justEnded, false);
});

test('no se puede iniciar un temporizador sin duración', () => {
  const clock = createClock();
  const timer = createTimer(clock.now);
  timer.setDuration(0);

  assert.equal(timer.start(), false);
  assert.equal(timer.running, false);
});
