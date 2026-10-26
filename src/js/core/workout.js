export const PHASES = ['idle', 'countdown', 'work', 'rest', 'done'];

export const COUNTDOWN_MS = 3000;

/**
 * Máquina de estados del entrenamiento. Orquesta el motor de tiempo (que se le
 * inyecta) y no toca el DOM: devuelve eventos para que la capa de UI decida
 * sonidos, avisos y pintado.
 *
 * Flujo con descanso: serie → descanso → serie… → completado.
 * Flujo sin descanso: serie → siguiente serie preparada en pausa.
 */
export function createWorkout({ timer, config }) {
  const settings = {
    workMs: 180000,
    restMs: 60000,
    seriesCount: 3,
    restEnabled: false,
    autoAdvance: true,
    countdownEnabled: false,
    ...config,
  };

  let phase = 'idle';
  let seriesIndex = 0;
  const completed = new Set();

  timer.setDuration(settings.workMs);

  function nextPending() {
    for (let index = 1; index <= settings.seriesCount; index++) {
      if (!completed.has(index)) return index;
    }
    return 0;
  }

  function isAllDone() {
    return completed.size >= settings.seriesCount;
  }

  function complete() {
    phase = 'done';
    timer.setDuration(settings.workMs);
    timer.pause();
    return { type: 'workout-complete', completed: [...completed] };
  }

  function startWorkImmediately() {
    phase = 'work';
    timer.setDuration(settings.workMs);
    timer.start();
    return { type: 'work-start', seriesIndex };
  }

  function beginWork({ countdown = settings.countdownEnabled } = {}) {
    if (!seriesIndex || completed.has(seriesIndex)) {
      seriesIndex = nextPending();
    }
    if (!seriesIndex) return complete();

    if (countdown && settings.workMs > 0) {
      phase = 'countdown';
      timer.setDuration(COUNTDOWN_MS);
      timer.start();
      return { type: 'countdown-start', seriesIndex };
    }

    return startWorkImmediately();
  }

  function beginRest() {
    phase = 'rest';
    timer.setDuration(settings.restMs);
    timer.start();
    return { type: 'rest-start', seriesIndex };
  }

  function prepareNextWork() {
    seriesIndex = nextPending();
    phase = 'work';
    timer.setDuration(settings.workMs);
    timer.pause();
    return { type: 'prepared', seriesIndex };
  }

  function finishWork() {
    if (!seriesIndex) seriesIndex = nextPending();
    if (!seriesIndex) return [complete()];

    completed.add(seriesIndex);
    const events = [{ type: 'series-complete', seriesIndex, allDone: isAllDone() }];

    if (isAllDone()) {
      events.push(complete());
      return events;
    }

    if (settings.restEnabled && settings.restMs > 0) {
      events.push(beginRest());
    } else {
      events.push(prepareNextWork());
    }
    return events;
  }

  function finishRest({ skipped = false } = {}) {
    const next = nextPending();
    const events = [{ type: 'rest-end', nextSeries: next, skipped, autoStarted: false }];

    if (!next) {
      events.push(complete());
      return events;
    }

    seriesIndex = next;
    if (skipped || settings.autoAdvance) {
      events[0].autoStarted = true;
      events.push(beginWork());
    } else {
      events.push(prepareNextWork());
    }
    return events;
  }

  function start() {
    if (phase === 'countdown' || phase === 'rest') {
      if (!timer.running) timer.start();
      return [{ type: 'resumed', phase }];
    }

    if (phase === 'work') {
      if (timer.running) return [];
      if (timer.remainingMs <= 0) {
        timer.reset();
        return [{ type: 'work-start', seriesIndex }];
      }
      if (settings.countdownEnabled && timer.remainingMs === timer.totalMs) {
        return [beginWork({ countdown: true })];
      }
      timer.start();
      return [{ type: 'resumed', phase }];
    }

    if (phase === 'done' || isAllDone()) {
      completed.clear();
    }
    seriesIndex = nextPending();
    return [beginWork()];
  }

  function pause() {
    if (!timer.running) return [];
    timer.pause();
    return [{ type: 'paused', phase }];
  }

  function toggle() {
    return timer.running ? pause() : start();
  }

  function skip() {
    if (phase === 'countdown') {
      timer.pause();
      return [{ type: 'countdown-skipped', seriesIndex }, startWorkImmediately()];
    }
    if (phase === 'rest') {
      timer.pause();
      return finishRest({ skipped: true });
    }
    return [];
  }

  function tick() {
    const result = timer.tick();
    if (!result.justEnded) return { justEnded: false, events: [] };

    if (phase === 'countdown') {
      return { justEnded: true, events: [startWorkImmediately()] };
    }
    if (phase === 'work') {
      return { justEnded: true, events: finishWork() };
    }
    if (phase === 'rest') {
      return { justEnded: true, events: finishRest() };
    }
    return { justEnded: true, events: [] };
  }

  function markSeries(number) {
    if (!Number.isInteger(number) || number < 1 || number > settings.seriesCount) {
      return [];
    }

    if (completed.has(number)) {
      completed.delete(number);
      seriesIndex = number;
      phase = 'work';
      timer.setDuration(settings.workMs);
      timer.pause();
      return [{ type: 'series-unmarked', seriesIndex: number }];
    }

    completed.add(number);
    const events = [{ type: 'series-marked', seriesIndex: number }];

    if (isAllDone()) {
      events.push(complete());
      return events;
    }

    if (settings.restEnabled && settings.restMs > 0) {
      events.push(beginRest());
    } else {
      seriesIndex = nextPending();
      events.push(beginWork({ countdown: false }));
    }
    return events;
  }

  function reset() {
    completed.clear();
    phase = 'idle';
    seriesIndex = 0;
    timer.setDuration(settings.workMs);
    return [{ type: 'reset' }];
  }

  function setConfig(partial) {
    Object.assign(settings, partial);

    for (const number of [...completed]) {
      if (number > settings.seriesCount) completed.delete(number);
    }
    if (seriesIndex > settings.seriesCount) {
      seriesIndex = nextPending();
    }

    const canUpdateDuration =
      phase === 'idle' ||
      phase === 'done' ||
      (phase === 'work' && !timer.running && timer.remainingMs === timer.totalMs);

    if (canUpdateDuration) {
      timer.setDuration(settings.workMs);
    }
  }

  function snapshot() {
    return {
      phase,
      seriesIndex,
      completed: [...completed].sort((a, b) => a - b),
      ...timer.snapshot(),
    };
  }

  function restore(saved) {
    completed.clear();
    if (Array.isArray(saved.completed)) {
      for (const number of saved.completed) {
        if (Number.isInteger(number) && number >= 1 && number <= settings.seriesCount) {
          completed.add(number);
        }
      }
    }

    phase = PHASES.includes(saved.phase) ? saved.phase : 'work';
    const validIndex =
      Number.isInteger(saved.seriesIndex) &&
      saved.seriesIndex >= 1 &&
      saved.seriesIndex <= settings.seriesCount;
    seriesIndex = validIndex ? saved.seriesIndex : nextPending() || 1;

    timer.load(saved);
  }

  return {
    get phase() {
      return phase;
    },
    get seriesIndex() {
      return seriesIndex;
    },
    get completed() {
      return completed;
    },
    get config() {
      return settings;
    },
    get timer() {
      return timer;
    },
    get canSkip() {
      return phase === 'rest' || phase === 'countdown';
    },
    start,
    pause,
    toggle,
    skip,
    tick,
    markSeries,
    reset,
    setConfig,
    snapshot,
    restore,
  };
}
