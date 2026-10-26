/**
 * Motor de cuenta atrás basado en marcas de tiempo.
 *
 * No acumula decrementos: guarda el instante de fin (`endsAt`) y calcula el
 * tiempo restante contra el reloj. Así el tiempo es exacto aunque el navegador
 * limite los timers en segundo plano.
 *
 * El reloj se inyecta para poder testear con tiempo simulado.
 */
export function createTimer(now = () => Date.now()) {
  let totalMs = 0;
  let remainingMs = 0;
  let endsAt = null;
  let running = false;

  function currentRemaining() {
    return running ? Math.max(0, endsAt - now()) : remainingMs;
  }

  return {
    get totalMs() {
      return totalMs;
    },
    get remainingMs() {
      return currentRemaining();
    },
    get running() {
      return running;
    },
    get ratio() {
      if (totalMs <= 0) return 0;
      return Math.min(1, Math.max(0, currentRemaining() / totalMs));
    },

    setDuration(milliseconds) {
      totalMs = Math.max(0, milliseconds);
      remainingMs = totalMs;
      running = false;
      endsAt = null;
    },

    start() {
      if (running) return false;
      if (remainingMs <= 0) remainingMs = totalMs;
      if (remainingMs <= 0) return false;
      endsAt = now() + remainingMs;
      running = true;
      return true;
    },

    pause() {
      if (!running) return;
      remainingMs = currentRemaining();
      running = false;
      endsAt = null;
    },

    reset(keepRunning = false) {
      remainingMs = totalMs;
      running = keepRunning && totalMs > 0;
      endsAt = running ? now() + totalMs : null;
    },

    /**
     * Recalcula el estado contra el reloj.
     * `justEnded` solo es true en la primera llamada que detecta el final.
     */
    tick() {
      if (running) {
        remainingMs = Math.max(0, endsAt - now());
        if (remainingMs === 0) {
          running = false;
          endsAt = null;
          return { justEnded: true, remainingMs: 0 };
        }
      }
      return { justEnded: false, remainingMs };
    },

    snapshot() {
      return {
        totalMs,
        remainingMs: currentRemaining(),
        running,
        endsAt,
      };
    },

    load(snapshot) {
      totalMs = snapshot.totalMs;
      remainingMs = snapshot.remainingMs;
      running = Boolean(snapshot.running);
      endsAt = running ? snapshot.endsAt : null;
      if (running) {
        remainingMs = Math.max(0, endsAt - now());
      }
    },
  };
}
