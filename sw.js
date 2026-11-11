
const CACHE_NAME = "crecent-tantely-v2";

const ASSETS = [
  "./",
  "./index.html",
  "./style.css",
  "./app.js",
  "./manifest.json",
  "./images/icon-192.png",
  "./images/icon-512.png"
];

// Mametraka ny version vaovao
self.addEventListener("install", event => {
  self.skipWaiting();

  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);

      for (const asset of ASSETS) {
        try {
          const response = await fetch(asset, {
            cache: "reload"
          });

          if (response.ok) {
            await cache.put(asset, response);
          }
        } catch (error) {
          console.log("Tsy voatahiry:", asset);
        }
      }
    })()
  );
});

// Mamafa ny cache taloha
self.addEventListener("activate", event => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();

      await Promise.all(
        keys
          .filter(key => key !== CACHE_NAME)
          .map(key => caches.delete(key))
      );

      await self.clients.claim();
    })()
  );
});

// Mitady version vaovao aloha
self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;

  const url = new URL(event.request.url);

  if (url.origin !== self.location.origin) return;

  event.respondWith(
    (async () => {
      try {
        const response = await fetch(event.request);

        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(event.request, response.clone());
        }

        return response;
      } catch (error) {
        const cached = await caches.match(event.request);

        if (cached) return cached;

        if (event.request.mode === "navigate") {
          return await caches.match("./index.html");
        }

        return new Response("Tsy misy connexion Internet.", {
          status: 503
        });
      }
    })()
  );
});
