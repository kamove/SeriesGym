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
      workMs: 60000,
      restMs: 10000,
      seriesCount: 3,
      restEnabled: true,
      autoAdvance: true,
      countdownEnabled: false,
      ...overrides,
    },
  });
  return { clock, timer, workout };
}

test('arranca en reposo con la duración de serie cargada', () => {
  const { timer, workout } = setup();
  assert.equal(workout.phase, 'idle');
  assert.equal(workout.seriesIndex, 0);
  assert.equal(workout.completed.size, 0);
  assert.equal(timer.totalMs, 60000);
  assert.equal(timer.running, false);
});

test('empezar lanza la primera serie', () => {
  const { timer, workout } = setup();
  const events = workout.start();

  assert.equal(workout.phase, 'work');
  assert.equal(workout.seriesIndex, 1);
  assert.equal(timer.running, true);
  assert.equal(events[0].type, 'work-start');
});

test('al acabar la serie empieza el descanso automáticamente', () => {
  const { clock, timer, workout } = setup();
  workout.start();

  clock.advance(60000);
  const { justEnded, events } = workout.tick();

  assert.equal(justEnded, true);
  assert.deepEqual(
    events.map((event) => event.type),
    ['series-complete', 'rest-start'],
  );
  assert.deepEqual([...workout.completed], [1]);
  assert.equal(workout.phase, 'rest');
  assert.equal(workout.seriesIndex, 1);
  assert.equal(timer.running, true);
  assert.equal(timer.remainingMs, 10000);
});

test('al acabar el descanso arranca la siguiente serie con auto-avance', () => {
  const { clock, timer, workout } = setup();
  workout.start();
  clock.advance(60000);
  workout.tick();
  clock.advance(10000);

  const { events } = workout.tick();

  assert.deepEqual(
    events.map((event) => event.type),
    ['rest-end', 'work-start'],
  );
  assert.equal(workout.phase, 'work');
  assert.equal(workout.seriesIndex, 2);
  assert.equal(timer.running, true);
  assert.equal(timer.remainingMs, 60000);
});

test('completa el entrenamiento tras la última serie', () => {
  const { clock, workout } = setup();
  workout.start();

  clock.advance(60000);
  workout.tick();
  clock.advance(10000);
  workout.tick();
  clock.advance(60000);
  workout.tick();
  clock.advance(10000);
  workout.tick();
  clock.advance(60000);

  const { events } = workout.tick();

  assert.deepEqual(
    events.map((event) => event.type),
    ['series-complete', 'workout-complete'],
  );
  assert.equal(workout.phase, 'done');
  assert.deepEqual([...workout.completed].sort(), [1, 2, 3]);
  assert.equal(workout.timer.running, false);
});

test('sin descanso prepara la siguiente serie en pausa', () => {
  const { clock, timer, workout } = setup({ restEnabled: false });
  workout.start();

  clock.advance(60000);
  const { events } = workout.tick();

  assert.deepEqual(
    events.map((event) => event.type),
    ['series-complete', 'prepared'],
  );
  assert.equal(workout.phase, 'work');
  assert.equal(workout.seriesIndex, 2);
  assert.equal(timer.running, false);
  assert.equal(timer.remainingMs, 60000);
});

test('sin auto-avance el descanso deja la serie preparada', () => {
  const { clock, timer, workout } = setup({ autoAdvance: false });
  workout.start();
  clock.advance(60000);
  workout.tick();
  clock.advance(10000);

  const { events } = workout.tick();

  assert.deepEqual(
    events.map((event) => event.type),
    ['rest-end', 'prepared'],
  );
  assert.equal(events[0].autoStarted, false);
  assert.equal(workout.phase, 'work');
  assert.equal(workout.seriesIndex, 2);
  assert.equal(timer.running, false);
});

test('saltar el descanso arranca la siguiente serie', () => {
  const { clock, timer, workout } = setup();
  workout.start();
  clock.advance(60000);
  workout.tick();

  const events = workout.skip();

  assert.deepEqual(
    events.map((event) => event.type),
    ['rest-end', 'work-start'],
  );
  assert.equal(events[0].skipped, true);
  assert.equal(workout.phase, 'work');
  assert.equal(workout.seriesIndex, 2);
  assert.equal(timer.running, true);
});

test('saltar el descanso arranca aunque el auto-avance esté desactivado', () => {
  const { clock, timer, workout } = setup({ autoAdvance: false });
  workout.start();
  clock.advance(60000);
  workout.tick();

  const events = workout.skip();

  assert.equal(events[0].skipped, true);
  assert.equal(events[0].autoStarted, true);
  assert.equal(workout.phase, 'work');
  assert.equal(timer.running, true);
});

test('la cuenta atrás 3-2-1 precede a la serie', () => {
  const { clock, timer, workout } = setup({ countdownEnabled: true });

  const startEvents = workout.start();
  assert.equal(startEvents[0].type, 'countdown-start');
  assert.equal(workout.phase, 'countdown');
  assert.equal(timer.remainingMs, 3000);

  clock.advance(3000);
  const { events } = workout.tick();

  assert.equal(events[0].type, 'work-start');
  assert.equal(workout.phase, 'work');
  assert.equal(timer.running, true);
  assert.equal(timer.remainingMs, 60000);
});

test('saltar la cuenta atrás empieza la serie directamente', () => {
  const { timer, workout } = setup({ countdownEnabled: true });
  workout.start();

  const events = workout.skip();

  assert.deepEqual(
    events.map((event) => event.type),
    ['countdown-skipped', 'work-start'],
  );
  assert.equal(workout.phase, 'work');
  assert.equal(timer.running, true);
});

test('marcar una serie a mano la completa y pasa al descanso', () => {
  const { timer, workout } = setup();
  workout.start();

  const events = workout.markSeries(1);

  assert.deepEqual(
    events.map((event) => event.type),
    ['series-marked', 'rest-start'],
  );
  assert.deepEqual([...workout.completed], [1]);
  assert.equal(workout.phase, 'rest');
  assert.equal(timer.running, true);
});

test('desmarcar una serie la deja lista en pausa', () => {
  const { timer, workout } = setup();
  workout.start();
  workout.markSeries(1);

  const events = workout.markSeries(1);

  assert.equal(events[0].type, 'series-unmarked');
  assert.equal(workout.completed.size, 0);
  assert.equal(workout.phase, 'work');
  assert.equal(workout.seriesIndex, 1);
  assert.equal(timer.running, false);
  assert.equal(timer.remainingMs, 60000);
});

test('marcar todas las series completa el entrenamiento', () => {
  const { workout } = setup({ restEnabled: false });
  workout.start();
  workout.markSeries(1);
  workout.markSeries(2);

  const events = workout.markSeries(3);

  assert.deepEqual(
    events.map((event) => event.type),
    ['series-marked', 'workout-complete'],
  );
  assert.equal(workout.phase, 'done');
});

test('reiniciar limpia series y vuelve al estado inicial', () => {
  const { timer, workout } = setup();
  workout.start();
  workout.markSeries(1);

  workout.reset();

  assert.equal(workout.phase, 'idle');
  assert.equal(workout.seriesIndex, 0);
  assert.equal(workout.completed.size, 0);
  assert.equal(timer.running, false);
  assert.equal(timer.remainingMs, 60000);
});

test('reanudar tras una pausa continúa donde estaba', () => {
  const { clock, timer, workout } = setup();
  workout.start();
  clock.advance(5000);
  workout.pause();
  const remaining = timer.remainingMs;

  clock.advance(20000);
  assert.equal(timer.remainingMs, remaining);

  workout.start();
  assert.equal(timer.running, true);
  assert.equal(timer.remainingMs, remaining);
});

test('snapshot y restore conservan fase, series y tiempo', () => {
  const { clock, timer, workout } = setup();
  workout.start();
  clock.advance(60000);
  workout.tick();
  clock.advance(4000);

  const snapshot = workout.snapshot();
  assert.equal(snapshot.phase, 'rest');
  assert.equal(snapshot.seriesIndex, 1);
  assert.deepEqual(snapshot.completed, [1]);

  const restoredTimer = createTimer(clock.now);
  const restored = createWorkout({
    timer: restoredTimer,
    config: {
      workMs: 60000,
      restMs: 10000,
      seriesCount: 3,
      restEnabled: true,
      autoAdvance: true,
      countdownEnabled: false,
    },
  });
  restored.restore(snapshot);

  assert.equal(restored.phase, 'rest');
  assert.equal(restored.seriesIndex, 1);
  assert.deepEqual([...restored.completed], [1]);
  assert.equal(restored.timer.running, true);
  assert.equal(restored.timer.remainingMs, 6000);
});

test('restaurar una sesión ya expirada transiciona al tick', () => {
  const { clock, timer, workout } = setup();
  workout.start();
  clock.advance(61000);

  const snapshot = workout.snapshot();
  const restoredTimer = createTimer(clock.now);
  const restored = createWorkout({
    timer: restoredTimer,
    config: {
      workMs: 60000,
      restMs: 10000,
      seriesCount: 3,
      restEnabled: true,
      autoAdvance: true,
      countdownEnabled: false,
    },
  });
  restored.restore(snapshot);

  const { events } = restored.tick();

  assert.equal(events[0].type, 'series-complete');
  assert.equal(restored.phase, 'rest');
  assert.deepEqual([...restored.completed], [1]);
});

test('reducir el número de series descarta las completadas fuera de rango', () => {
  const { workout } = setup({ restEnabled: false });
  workout.start();
  workout.markSeries(1);
  workout.markSeries(2);
  workout.markSeries(3);

  workout.setConfig({ seriesCount: 2 });

  assert.equal(workout.config.seriesCount, 2);
  assert.deepEqual([...workout.completed].sort(), [1, 2]);
});

test('cambiar la duración no altera la serie en curso', () => {
  const { clock, timer, workout } = setup();
  workout.start();
  clock.advance(5000);
  workout.tick();

  workout.setConfig({ workMs: 90000 });
  assert.equal(timer.totalMs, 60000);

  clock.advance(55000);
  workout.tick();
  clock.advance(10000);
  workout.tick();

  assert.equal(timer.totalMs, 90000);
  assert.equal(workout.seriesIndex, 2);
});

test('empezar tras completar reinicia el entrenamiento', () => {
  const { workout } = setup({ restEnabled: false });
  workout.start();
  workout.markSeries(1);
  workout.markSeries(2);
  workout.markSeries(3);
  assert.equal(workout.phase, 'done');

  workout.start();

  assert.equal(workout.completed.size, 0);
  assert.equal(workout.phase, 'work');
  assert.equal(workout.seriesIndex, 1);
});
