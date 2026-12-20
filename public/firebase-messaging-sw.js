/* global importScripts, firebase */
importScripts('https://www.gstatic.com/firebasejs/11.0.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/11.0.0/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: 'AIzaSyAtjSAMhLdDoaLer9gYtALgKQ3a5Lo37v4',
  authDomain: 'yodeling-momentum-06t0w.firebaseapp.com',
  projectId: 'yodeling-momentum-06t0w',
  storageBucket: 'yodeling-momentum-06t0w.firebasestorage.app',
  messagingSenderId: '435974076637',
  appId: '1:435974076637:web:daf5ba4e4eb14bca104334',
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  const title = payload?.notification?.title || 'FortTran';
  const options = {
    body: payload?.notification?.body || 'You have a new message on FortTran.',
    icon: '/pwa-192x192.png',
    badge: '/favicon.svg',
    data: payload?.data || {},
  };
  self.registration.showNotification(title, options);
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientsArr) => {
      for (const client of clientsArr) {
        if ('focus' in client) return client.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow('/');
    }),
  );
});
