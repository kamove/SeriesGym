import assert from 'node:assert/strict';
import test from 'node:test';
import { createSessionTracker } from '../../src/js/core/session-tracker.js';

function createClock(initial = 1_700_000_000_000) {
  let current = initial;
  return {
    now: () => current,
    advance(milliseconds) {
      current += milliseconds;
    },
  };
}

const workout = {
  config: { workMs: 60000, restMs: 30000, seriesCount: 3 },
  completed: new Set([1, 2]),
};

test('sin sesión iniciada no genera registro', () => {
  const tracker = createSessionTracker(createClock().now);
  assert.equal(tracker.finish(workout), null);
});

test('registra la sesión y los intervalos de cada serie', () => {
  const clock = createClock();
  const tracker = createSessionTracker(clock.now);

  tracker.beginSession();
  tracker.beginSeries(1);
  clock.advance(45000);
  tracker.endSeries(1);

  tracker.beginSeries(2);
  clock.advance(30000);

  const record = tracker.finish(workout);

  assert.equal(record.startedAt, 1_700_000_000_000);
  assert.equal(record.endedAt, 1_700_000_000_000 + 75000);
  assert.equal(record.totalSeries, 3);
  assert.equal(record.completedSeries, 2);
  assert.equal(record.workSeconds, 60);
  assert.equal(record.restSeconds, 30);
  assert.deepEqual(
    record.series.map((entry) => [entry.index, entry.seconds]),
    [[1, 45]],
  );
  assert.equal(typeof record.id, 'string');
});

test('empezar la misma serie dos veces no reinicia su cronómetro', () => {
  const clock = createClock();
  const tracker = createSessionTracker(clock.now);

  tracker.beginSeries(1);
  clock.advance(10000);
  tracker.beginSeries(1);
  clock.advance(5000);
  tracker.endSeries(1);

  const record = tracker.finish(workout);
  assert.equal(record.series[0].seconds, 15);
});

test('desmarcar una serie elimina su intervalo', () => {
  const clock = createClock();
  const tracker = createSessionTracker(clock.now);

  tracker.beginSeries(1);
  clock.advance(20000);
  tracker.endSeries(1);
  tracker.removeSeries(1);

  const record = tracker.finish(workout);
  assert.equal(record.series.length, 0);
});

test('el snapshot conserva la sesión a medias', () => {
  const clock = createClock();
  const tracker = createSessionTracker(clock.now);

  tracker.beginSession();
  tracker.beginSeries(1);
  clock.advance(25000);

  const snapshot = tracker.snapshot();
  const restored = createSessionTracker(clock.now);
  restored.restore(snapshot);

  clock.advance(10000);
  restored.endSeries(1);

  const record = restored.finish(workout);
  assert.equal(record.startedAt, 1_700_000_000_000);
  assert.equal(record.series[0].seconds, 35);
});

test('restore ignora datos corruptos', () => {
  const tracker = createSessionTracker(createClock().now);
  tracker.restore({
    startedAt: 'ayer',
    currentSeries: 'uno',
    series: [{ index: 'x' }, null, { index: 1, startedAt: 0, endedAt: 1000 }],
  });

  const record = tracker.finish(workout);
  assert.equal(record, null);
});
