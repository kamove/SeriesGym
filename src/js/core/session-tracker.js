/**
 * Registra los tiempos de un entrenamiento a partir de los eventos de la
 * máquina de estados. Se puede guardar y restaurar junto con la sesión para
 * que una recarga no pierda los intervalos ya medidos.
 */
export function createSessionTracker(now = () => Date.now()) {
  let startedAt = null;
  let currentSeries = null;
  let seriesStartedAt = null;
  let series = [];

  function beginSession() {
    if (startedAt === null) startedAt = now();
  }

  function beginSeries(index) {
    beginSession();
    if (currentSeries === index && seriesStartedAt !== null) return;

    if (currentSeries !== null && seriesStartedAt !== null) {
      endSeries(currentSeries);
    }

    currentSeries = index;
    seriesStartedAt = now();
  }

  function endSeries(index) {
    if (currentSeries !== index || seriesStartedAt === null) return;

    const endedAt = now();
    series.push({
      index,
      startedAt: seriesStartedAt,
      endedAt,
      seconds: Math.max(0, Math.round((endedAt - seriesStartedAt) / 1000)),
    });
    currentSeries = null;
    seriesStartedAt = null;
  }

  function removeSeries(index) {
    series = series.filter((entry) => entry.index !== index);
    if (currentSeries === index) {
      currentSeries = null;
      seriesStartedAt = null;
    }
  }

  function finish(workout) {
    if (startedAt === null) return null;

    const endedAt = now();
    return {
      id: `${startedAt}-${endedAt}-${Math.random().toString(36).slice(2, 7)}`,
      startedAt,
      endedAt,
      workSeconds: Math.round(workout.config.workMs / 1000),
      restSeconds: Math.round(workout.config.restMs / 1000),
      totalSeries: workout.config.seriesCount,
      completedSeries: workout.completed.size,
      series: series.map((entry) => ({ ...entry })),
    };
  }

  function clear() {
    startedAt = null;
    currentSeries = null;
    seriesStartedAt = null;
    series = [];
  }

  function snapshot() {
    return {
      startedAt,
      currentSeries,
      seriesStartedAt,
      series: series.map((entry) => ({ ...entry })),
    };
  }

  function restore(saved) {
    clear();
    if (!saved || typeof saved !== 'object') return;

    if (Number.isFinite(saved.startedAt)) startedAt = saved.startedAt;
    if (Number.isInteger(saved.currentSeries)) currentSeries = saved.currentSeries;
    if (Number.isFinite(saved.seriesStartedAt)) seriesStartedAt = saved.seriesStartedAt;

    if (Array.isArray(saved.series)) {
      for (const entry of saved.series) {
        if (!entry || typeof entry !== 'object') continue;
        if (!Number.isInteger(entry.index) || entry.index < 1) continue;
        if (!Number.isFinite(entry.startedAt) || !Number.isFinite(entry.endedAt)) continue;
        series.push({
          index: entry.index,
          startedAt: entry.startedAt,
          endedAt: entry.endedAt,
          seconds:
            Number.isFinite(entry.seconds) && entry.seconds >= 0
              ? entry.seconds
              : Math.max(0, Math.round((entry.endedAt - entry.startedAt) / 1000)),
        });
      }
    }
  }

  return {
    beginSession,
    beginSeries,
    endSeries,
    removeSeries,
    finish,
    clear,
    snapshot,
    restore,
    get startedAt() {
      return startedAt;
    },
  };
}
