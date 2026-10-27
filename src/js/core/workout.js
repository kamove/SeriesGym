export const PHASES = ['idle', 'rest', 'ready', 'done'];

/**
 * El temporizador cuenta el DESCANSO, no la serie.
 *
 * Cada vez que se marca una serie empieza un descanso. Al terminar el descanso
 * de una serie intermedia se queda "listo" para la siguiente. El entrenamiento
 * solo se completa cuando termina el descanso de la última serie.
 */
export function createWorkout({ timer, config }) {
  const settings = {
    restMs: 180000,
    seriesCount: 3,
    ...config,
  };

  let phase = 'idle';
  const completed = new Set();
  let restSeries = 0;
  let finalRest = false;

  timer.setDuration(settings.restMs);

  function nextPending() {
    for (let index = 1; index <= settings.seriesCount; index++) {
      if (!completed.has(index)) return index;
    }
    return 0;
  }

  function isAllDone() {
    return completed.size >= settings.seriesCount;
  }

  function startRest(seriesIndex, final) {
    phase = 'rest';
    restSeries = seriesIndex;
    finalRest = final;
    timer.setDuration(settings.restMs);
    timer.start();
    return { type: 'rest-start', seriesIndex, final };
  }

  function finishRest({ skipped = false } = {}) {
    if (phase !== 'rest') return [];

    timer.pause();
    const wasFinal = finalRest;
    const seriesIndex = restSeries;
    const nextSeries = nextPending();
    const events = [{ type: 'rest-end', seriesIndex, final: wasFinal, skipped, nextSeries }];

    restSeries = 0;
    finalRest = false;
    timer.setDuration(settings.restMs);
    timer.pause();

    if (wasFinal) {
      phase = 'done';
      events.push({ type: 'workout-complete', completed: [...completed] });
    } else {
      phase = 'ready';
    }

    return events;
  }

  function start() {
    if (phase === 'done') return [];

    if (phase === 'rest') {
      if (timer.running) return [];
      timer.start();
      return [{ type: 'resumed', phase }];
    }

    const next = nextPending();
    if (!next) return [];
    return [startRest(next, false)];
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
    if (phase !== 'rest') return [];
    return finishRest({ skipped: true });
  }

  function tick() {
    const result = timer.tick();
    if (!result.justEnded) return { justEnded: false, events: [] };
    if (phase === 'rest') return { justEnded: true, events: finishRest() };
    return { justEnded: true, events: [] };
  }

  function markSeries(number) {
    if (!Number.isInteger(number) || number < 1 || number > settings.seriesCount) {
      return [];
    }

    if (completed.has(number)) {
      completed.delete(number);
      timer.pause();
      restSeries = 0;
      finalRest = false;
      timer.setDuration(settings.restMs);
      phase = completed.size > 0 ? 'ready' : 'idle';
      return [{ type: 'series-unmarked', seriesIndex: number }];
    }

    completed.add(number);
    const done = isAllDone();
    return [
      { type: 'series-marked', seriesIndex: number, allDone: done },
      startRest(number, done),
    ];
  }

  function reset() {
    completed.clear();
    phase = 'idle';
    restSeries = 0;
    finalRest = false;
    timer.setDuration(settings.restMs);
    return [{ type: 'reset' }];
  }

  function setConfig(partial) {
    Object.assign(settings, partial);

    for (const number of [...completed]) {
      if (number > settings.seriesCount) completed.delete(number);
    }

    if (phase === 'rest') {
      // Si el número de series cambia, el descanso en curso pasa a ser final
      // (o deja de serlo) para no completar antes de tiempo.
      finalRest = isAllDone();
      return;
    }

    if (phase === 'idle' || phase === 'ready' || phase === 'done') {
      timer.setDuration(settings.restMs);

      if (isAllDone() && completed.size > 0) {
        phase = 'done';
      } else if (phase === 'done') {
        phase = completed.size > 0 ? 'ready' : 'idle';
      }
    }
  }

  function snapshot() {
    return {
      phase,
      seriesIndex: restSeries || nextPending(),
      restSeries,
      finalRest,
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

    phase = PHASES.includes(saved.phase) ? saved.phase : 'idle';

    restSeries =
      Number.isInteger(saved.restSeries) && saved.restSeries >= 1
        ? saved.restSeries
        : nextPending();
    finalRest = Boolean(saved.finalRest) && phase === 'rest' && isAllDone();

    timer.load(saved);

    if (phase !== 'rest') {
      timer.setDuration(settings.restMs);
      timer.pause();
    }

    if (phase === 'done' && !isAllDone()) {
      phase = completed.size > 0 ? 'ready' : 'idle';
      restSeries = nextPending();
    }
    if ((phase === 'idle' || phase === 'ready') && isAllDone()) {
      phase = 'done';
      restSeries = 0;
      finalRest = false;
    }
  }

  return {
    get phase() {
      return phase;
    },
    get completed() {
      return completed;
    },
    get seriesIndex() {
      if (phase === 'rest') return restSeries;
      if (phase === 'done') return 0;
      return nextPending();
    },
    get restSeries() {
      return restSeries;
    },
    get finalRest() {
      return finalRest;
    },
    get config() {
      return settings;
    },
    get timer() {
      return timer;
    },
    get canSkip() {
      return phase === 'rest';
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
