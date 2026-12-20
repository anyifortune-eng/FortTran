import { getToken, onMessage } from 'firebase/messaging';
import { getMessagingIfSupported } from '../firebase';
import { safeSetStorage } from '../lib/safeStorage';

let foregroundUnsubscribe: (() => void) | null = null;

export async function registerFcmPushToken(): Promise<{
  ok: boolean;
  token?: string;
  message: string;
}> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { ok: false, message: 'Desktop notifications are not supported in this browser.' };
  }

  const perm =
    Notification.permission === 'granted'
      ? 'granted'
      : await Notification.requestPermission();

  if (perm !== 'granted') {
    return { ok: false, message: 'Browser notification permission was not granted.' };
  }

  try {
    const messaging = await getMessagingIfSupported();
    if (!messaging) {
      return {
        ok: true,
        message: 'Browser desktop alerts enabled (FCM service worker unavailable in this window).',
      };
    }

    let swRegistration: ServiceWorkerRegistration | undefined;
    if ('serviceWorker' in navigator) {
      swRegistration = await navigator.serviceWorker.register('/firebase-messaging-sw.js');
    }

    const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY;
    const token = await getToken(messaging, {
      ...(typeof vapidKey === 'string' && vapidKey.trim() ? { vapidKey: vapidKey.trim() } : {}),
      ...(swRegistration ? { serviceWorkerRegistration: swRegistration } : {}),
    }).catch(() => '');

    if (token) {
      safeSetStorage('forttran_fcm_token', token);
    }

    if (!foregroundUnsubscribe) {
      foregroundUnsubscribe = onMessage(messaging, (payload) => {
        if (document.visibilityState === 'hidden' && Notification.permission === 'granted') {
          try {
            new Notification(payload.notification?.title || 'FortTran', {
              body: payload.notification?.body || 'New message on FortTran',
              icon: '/pwa-192x192.png',
            });
          } catch {
            // ignore
          }
        }
      });
    }

    return {
      ok: true,
      ...(token ? { token } : {}),
      message: token
        ? 'Push notifications & FCM enabled for this device.'
        : 'Desktop message alerts enabled.',
    };
  } catch {
    return {
      ok: true,
      message: 'Desktop message alerts enabled.',
    };
  }
}
