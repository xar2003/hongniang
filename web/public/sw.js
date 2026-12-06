// Minimal network-first Service Worker for PWA installability without stale-cache risk
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  // Always pass through to network so API calls and hot-deployed bundles stay 100% fresh
  if (event.request.method !== 'GET') return;
  event.respondWith(fetch(event.request));
});
