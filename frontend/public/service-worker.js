/* eslint-disable no-restricted-globals */
/**
 * ARIHU Tabulation Solutions - Progressive Web App (PWA) Service Worker
 *
 * Design & Caching Strategy:
 * 1. App Shell Pre-caching:
 *    Caches core HTML, icons, and manifest for instant offline startup.
 * 2. Navigations (Routes like /judge, /admin, /projector):
 *    Network-first with fallback to cached /index.html.
 * 3. Static Bundles (/static/*, images, fonts):
 *    Stale-While-Revalidate for instant loading and background updating.
 * 4. Real-time API Safety:
 *    ALL /api/* calls and non-GET requests bypass the Service Worker completely
 *    to guarantee live scores, round states, and judging calculations are never stale.
 */

const CACHE_NAME = 'tabulation-pwa-v2';
const STATIC_CACHE_NAME = 'tabulation-static-v2';

const APP_SHELL = [
  '/',
  '/index.html',
  '/manifest.json',
  '/favicon.ico',
  '/icons/favicon-32.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/apple-touch-icon.png',
  '/brand/arihu-icon.svg',
];

// Install Event: Pre-cache App Shell resiliently
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return Promise.allSettled(
        APP_SHELL.map((url) =>
          cache.add(url).catch((err) => {
            console.warn(`[PWA] Optional pre-cache miss for ${url}:`, err.message || err);
          })
        )
      );
    })
  );
  self.skipWaiting();
});

// Activate Event: Cleanup Old Caches
self.addEventListener('activate', (event) => {
  const allowedCaches = [CACHE_NAME, STATIC_CACHE_NAME];
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((name) => {
          if (!allowedCaches.includes(name)) {
            return caches.delete(name);
          }
          return null;
        })
      );
    }).then(() => self.clients.claim())
  );
});

// Listen for skip waiting messages from client
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// Fetch Event
self.addEventListener('fetch', (event) => {
  const { request } = event;

  // 1. Only handle GET requests
  if (request.method !== 'GET') {
    return;
  }

  const url = new URL(request.url);

  // 2. CRITICAL: Never intercept API calls, WebSockets, or dev server requests
  if (
    url.pathname.startsWith('/api') ||
    url.pathname.startsWith('/sockjs-node') ||
    url.pathname.startsWith('/ws') ||
    url.pathname.includes('hot-update')
  ) {
    return;
  }

  // 3. Ignore cross-origin backend calls (e.g. backend on different port or IP)
  if (url.origin !== self.location.origin && !url.origin.includes('fonts.googleapis.com') && !url.origin.includes('fonts.gstatic.com')) {
    return;
  }

  // 4. Navigation Requests (HTML pages: /judge, /admin, /projector, etc.)
  // Network-first with fallback to cached /index.html
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put('/index.html', responseClone);
            });
          }
          return networkResponse;
        })
        .catch(async () => {
          const cachedIndex = await caches.match('/index.html');
          if (cachedIndex) {
            return cachedIndex;
          }
          const cachedRoot = await caches.match('/');
          return cachedRoot || Response.error();
        })
    );
    return;
  }

  // 5. Static Assets (JS, CSS, images, Google fonts)
  // Stale-While-Revalidate
  if (
    url.pathname.startsWith('/static/') ||
    url.pathname.startsWith('/icons/') ||
    url.origin.includes('fonts.gstatic.com') ||
    url.origin.includes('fonts.googleapis.com') ||
    /\.(?:js|css|png|jpg|jpeg|svg|gif|webp|woff2?|ttf|ico)$/i.test(url.pathname)
  ) {
    event.respondWith(
      caches.match(request).then((cachedResponse) => {
        const fetchPromise = fetch(request)
          .then((networkResponse) => {
            if (networkResponse && networkResponse.status === 200) {
              const responseClone = networkResponse.clone();
              caches.open(STATIC_CACHE_NAME).then((cache) => {
                cache.put(request, responseClone);
              });
            }
            return networkResponse;
          })
          .catch(() => cachedResponse);

        return cachedResponse || fetchPromise;
      })
    );
  }
});
