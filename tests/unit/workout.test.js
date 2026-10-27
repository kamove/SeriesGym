import assert from 'node:assert/strict';
import test from 'node:test';
import { createTimer } from '../../src/js/core/timer.js';
import { createWorkout } from '../../src/js/core/workout.js';

function createClock(initial = 1_000_000) {
  let current = initial;
  return {
    now: () => current,
    advance(milliseconds) {
      current += milliseconds;
    },
  };
}

function setup(overrides = {}) {
  const clock = createClock();
  const timer = createTimer(clock.now);
  const workout = createWorkout({
    timer,
    config: {
      restMs: 60000,
      seriesCount: 3,
      ...overrides,
    },
  });
  return { clock, timer, workout };
}

function markAndFinishRest(clock, workout, seriesIndex, restMs = 60000) {
  const markEvents = workout.markSeries(seriesIndex);
  clock.advance(restMs);
  const { events } = workout.tick();
  return { markEvents, events };
}

test('arranca en reposo con el descanso cargado', () => {
  const { timer, workout } = setup();
  assert.equal(workout.phase, 'idle');
  assert.equal(workout.seriesIndex, 1);
  assert.equal(workout.completed.size, 0);
  assert.equal(timer.totalMs, 60000);
  assert.equal(timer.running, false);
});

test('marcar una serie lanza su descanso', () => {
  const { timer, workout } = setup();
  const events = workout.markSeries(1);

  assert.deepEqual(
    events.map((event) => event.type),
    ['series-marked', 'rest-start'],
  );
  assert.equal(workout.phase, 'rest');
  assert.equal(workout.finalRest, false);
  assert.equal(workout.restSeries, 1);
  assert.equal(timer.running, true);
  assert.equal(timer.remainingMs, 60000);
  assert.deepEqual([...workout.completed], [1]);
});

test('al terminar un descanso intermedio queda listo, sin completar', () => {
  const { clock, timer, workout } = setup();
  workout.markSeries(1);
  clock.advance(60000);

  const { events } = workout.tick();

  assert.deepEqual(
    events.map((event) => event.type),
    ['rest-end'],
  );
  assert.equal(events[0].final, false);
  assert.equal(events[0].nextSeries, 2);
  assert.equal(workout.phase, 'ready');
  assert.equal(workout.seriesIndex, 2);
  assert.equal(timer.running, false);
  assert.equal(timer.remainingMs, 60000);
});

test('marcar la última serie lanza el descanso final, no completa todavía', () => {
  const { clock, workout } = setup();
  workout.markSeries(1);
  clock.advance(60000);
  workout.tick();
  workout.markSeries(2);
  clock.advance(60000);
  workout.tick();

  const events = workout.markSeries(3);

  assert.deepEqual(
    events.map((event) => event.type),
    ['series-marked', 'rest-start'],
  );
  assert.equal(events[1].final, true);
  assert.equal(workout.phase, 'rest');
  assert.equal(workout.finalRest, true);
  assert.equal(workout.completed.size, 3);
  assert.equal(workout.phase === 'done', false);
});

test('el entrenamiento solo termina al acabar el descanso final', () => {
  const { clock, timer, workout } = setup();
  workout.markSeries(1);
  clock.advance(60000);
  workout.tick();
  workout.markSeries(2);
  clock.advance(60000);
  workout.tick();
  workout.markSeries(3);

  clock.advance(60000);
  const { events } = workout.tick();

  assert.deepEqual(
    events.map((event) => event.type),
    ['rest-end', 'workout-complete'],
  );
  assert.equal(events[0].final, true);
  assert.equal(workout.phase, 'done');
  assert.equal(workout.finalRest, false);
  assert.equal(timer.running, false);
  assert.deepEqual([...workout.completed].sort(), [1, 2, 3]);
});

test('saltar el descanso final completa el entrenamiento', () => {
  const { clock, workout } = setup({ seriesCount: 1 });
  workout.markSeries(1);

  const events = workout.skip();

  assert.deepEqual(
    events.map((event) => event.type),
    ['rest-end', 'workout-complete'],
  );
  assert.equal(events[0].skipped, true);
  assert.equal(workout.phase, 'done');
});

test('saltar un descanso intermedio deja la siguiente serie pendiente', () => {
  const { clock, timer, workout } = setup();
  workout.markSeries(1);
  clock.advance(5000);

  const events = workout.skip();

  assert.equal(events[0].type, 'rest-end');
  assert.equal(events[0].skipped, true);
  assert.equal(events[0].nextSeries, 2);
  assert.equal(workout.phase, 'ready');
  assert.equal(timer.running, false);
  assert.deepEqual([...workout.completed], [1]);
});

test('desmarcar la última serie durante el descanso final lo cancela', () => {
  const { clock, workout } = setup({ seriesCount: 2 });
  workout.markSeries(1);
  clock.advance(60000);
  workout.tick();
  workout.markSeries(2);
  assert.equal(workout.finalRest, true);

  const events = workout.markSeries(2);

  assert.equal(events[0].type, 'series-unmarked');
  assert.equal(workout.phase, 'ready');
  assert.equal(workout.finalRest, false);
  assert.equal(workout.timer.running, false);
  assert.deepEqual([...workout.completed], [1]);
});

test('se puede empezar un descanso manual sin marcar serie', () => {
  const { timer, workout } = setup();
  const events = workout.start();

  assert.equal(events[0].type, 'rest-start');
  assert.equal(events[0].seriesIndex, 1);
  assert.equal(events[0].final, false);
  assert.equal(workout.phase, 'rest');
  assert.equal(timer.running, true);
});

test('pausar y reanudar el descanso conserva el tiempo', () => {
  const { clock, timer, workout } = setup();
  workout.markSeries(1);
  clock.advance(15000);
  workout.pause();
  const remaining = timer.remainingMs;

  clock.advance(30000);
  assert.equal(timer.remainingMs, remaining);

  workout.start();
  assert.equal(timer.running, true);
  assert.equal(timer.remainingMs, remaining);
});

test('tras completar, el temporizador no vuelve a arrancar solo', () => {
  const { clock, workout } = setup({ seriesCount: 1 });
  workout.markSeries(1);
  clock.advance(60000);
  workout.tick();

  assert.equal(workout.phase, 'done');
  assert.deepEqual(workout.start(), []);
  assert.equal(workout.timer.running, false);
});

test('reiniciar limpia series y descanso', () => {
  const { timer, workout } = setup();
  workout.markSeries(1);

  workout.reset();

  assert.equal(workout.phase, 'idle');
  assert.equal(workout.completed.size, 0);
  assert.equal(workout.seriesIndex, 1);
  assert.equal(timer.running, false);
  assert.equal(timer.remainingMs, 60000);
});

test('snapshot y restore conservan el descanso final en marcha', () => {
  const { clock, timer, workout } = setup({ seriesCount: 2 });
  workout.markSeries(1);
  clock.advance(60000);
  workout.tick();
  workout.markSeries(2);
  clock.advance(20000);

  const snapshot = workout.snapshot();
  assert.equal(snapshot.phase, 'rest');
  assert.equal(snapshot.finalRest, true);
  assert.deepEqual(snapshot.completed, [1, 2]);

  const restoredTimer = createTimer(clock.now);
  const restored = createWorkout({
    timer: restoredTimer,
    config: { restMs: 60000, seriesCount: 2 },
  });
  restored.restore(snapshot);

  assert.equal(restored.phase, 'rest');
  assert.equal(restored.finalRest, true);
  assert.equal(restored.timer.remainingMs, 40000);

  clock.advance(40000);
  const { events } = restored.tick();
  assert.deepEqual(
    events.map((event) => event.type),
    ['rest-end', 'workout-complete'],
  );
});

test('restaurar una sesión con el descanso ya expirado completa al tick', () => {
  const { clock, workout } = setup({ seriesCount: 1 });
  workout.markSeries(1);
  clock.advance(61000);

  const snapshot = workout.snapshot();
  const restored = createWorkout({
    timer: createTimer(clock.now),
    config: { restMs: 60000, seriesCount: 1 },
  });
  restored.restore(snapshot);

  const { events } = restored.tick();
  assert.deepEqual(
    events.map((event) => event.type),
    ['rest-end', 'workout-complete'],
  );
  assert.equal(restored.phase, 'done');
});

test('cambiar el descanso no altera el que está en marcha', () => {
  const { clock, timer, workout } = setup();
  workout.markSeries(1);
  clock.advance(5000);

  workout.setConfig({ restMs: 120000 });
  assert.equal(timer.totalMs, 60000);

  clock.advance(55000);
  workout.tick();
  assert.equal(workout.phase, 'ready');
  assert.equal(timer.totalMs, 120000);
});

test('reducir el número de series descarta las completadas fuera de rango', () => {
  const { workout } = setup();
  workout.markSeries(1);
  workout.markSeries(2);

  workout.setConfig({ seriesCount: 2 });

  assert.equal(workout.config.seriesCount, 2);
  assert.deepEqual([...workout.completed].sort(), [1, 2]);
});
