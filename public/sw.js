// Do not cache clinical pages, private records, or API responses.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  if (event.request.mode !== 'navigate') return;
  event.respondWith(fetch(event.request).catch(() => new Response(
    'Orellis Care Partners needs an internet connection. Reconnect and reopen the app. This prototype cannot verify care, GPS, or dispatch while offline.',
    { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } },
  )));
});
