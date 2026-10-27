let sentinel = null;

export function supportsWakeLock() {
  return typeof navigator !== 'undefined' && 'wakeLock' in navigator;
}

export function isWakeLockActive() {
  return Boolean(sentinel && !sentinel.released);
}

export async function requestWakeLock() {
  if (!supportsWakeLock()) return false;
  if (sentinel && !sentinel.released) return true;

  try {
    sentinel = await navigator.wakeLock.request('screen');
    sentinel.addEventListener('release', () => {
      sentinel = null;
    });
    return true;
  } catch (error) {
    sentinel = null;
    return false;
  }
}

export function releaseWakeLock() {
  if (!sentinel) return;
  const current = sentinel;
  sentinel = null;
  current.release().catch(() => {});
}
