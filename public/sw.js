/// <reference lib="webworker" />
/* eslint-disable no-restricted-globals */

const sw = /** @type {ServiceWorkerGlobalScope} */ (
  /** @type {unknown} */ (self)
);

// Phase 1 cleanup: remove legacy cache-first service worker and cached HTML
// from the old app shell. The app does not register a service worker yet.
sw.addEventListener("install", () => {
  sw.skipWaiting();
});

sw.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));
      await sw.registration.unregister();
      const clients = await sw.clients.matchAll({ type: "window" });
      for (const client of clients) {
        client.navigate(client.url).catch(() => undefined);
      }
    })(),
  );
});
