export function registerServiceWorker({ onUpdateReady } = {}) {
  if (!('serviceWorker' in navigator) || window.location.protocol === 'file:') return;

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js')
      .then((registration) => {
        const notify = () => {
          if (typeof onUpdateReady === 'function') onUpdateReady(registration);
        };

        if (registration.waiting) notify();

        registration.addEventListener('updatefound', () => {
          const worker = registration.installing;
          if (!worker) return;
          worker.addEventListener('statechange', () => {
            if (worker.state === 'installed' && navigator.serviceWorker.controller) {
              notify();
            }
          });
        });
      })
      .catch(() => {
        // Sin service worker la app sigue funcionando (solo pierde el offline).
      });
  });
}

export function activateUpdate(registration) {
  const waiting = registration.waiting;
  if (waiting) waiting.postMessage('SKIP_WAITING');

  let reloaded = false;
  const reload = () => {
    if (reloaded) return;
    reloaded = true;
    window.location.reload();
  };

  navigator.serviceWorker.addEventListener('controllerchange', reload);
  window.setTimeout(reload, 1200);
}
