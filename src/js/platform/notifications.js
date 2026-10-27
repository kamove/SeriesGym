export function supportsNotifications() {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function notificationPermission() {
  if (!supportsNotifications()) return 'unsupported';
  return window.Notification.permission;
}

export function canNotify() {
  return notificationPermission() === 'granted';
}

export async function requestNotificationPermission() {
  if (!supportsNotifications()) return false;
  if (window.Notification.permission === 'granted') return true;
  if (window.Notification.permission === 'denied') return false;

  try {
    const result = await window.Notification.requestPermission();
    return result === 'granted';
  } catch (error) {
    return false;
  }
}

export function notify(title, body) {
  if (!canNotify()) return false;

  try {
    const notification = new window.Notification(title, {
      body,
      icon: './assets/icons/icon-192.png',
      badge: './assets/icons/icon-192.png',
      tag: 'seriesgym',
      renotify: true,
    });
    notification.onclick = () => {
      window.focus();
      notification.close();
    };
    return true;
  } catch (error) {
    return false;
  }
}
