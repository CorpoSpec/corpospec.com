// fontPaths is the build's exact allowlist of two content-addressed WOFF2s.
const cacheName = "corpospec-fonts";
const fonts = new Set(fontPaths.map(path => new URL(path, self.location.origin).href));

async function save(cache, url, response) {
  if (response.status === 200 && !response.redirected &&
      response.headers.get("content-type")?.split(";")[0] === "font/woff2") {
    await cache.put(url, response);
  }
}

self.addEventListener("install", event => {
  // Where supported, non-font requests need not even start the worker.
  if (event.addRoutes) {
    event.addRoutes({ condition: { not: { requestDestination: "font" } }, source: "network" });
  }
  // After first paint copy only already downloaded fonts. Never make a
  // second network request to warm the cache, even on a partial page load.
  event.waitUntil(Promise.allSettled([...fonts].map(async url => {
    const cache = await caches.open(cacheName);
    if (await cache.match(url)) return;
    const response = await fetch(url, { mode: "same-origin", cache: "only-if-cached" });
    await save(cache, url, response);
  })));
});

async function prune() {
  const cache = await caches.open(cacheName);
  for (const request of await cache.keys()) {
    if (!fonts.has(request.url)) await cache.delete(request);
  }
}

self.addEventListener("activate", event => event.waitUntil(prune().catch(() => {})));

self.addEventListener("fetch", event => {
  const { request } = event;
  if (request.method !== "GET" || request.destination !== "font" || !fonts.has(request.url)) return;
  if (["reload", "no-store", "no-cache"].includes(request.cache) || request.headers.has("range")) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName).catch(() => null);
    const hit = await cache?.match(request).catch(() => null);
    if (hit) return hit;
    const response = await fetch(request);
    if (cache) event.waitUntil(save(cache, request.url, response.clone()).catch(() => {}));
    return response;
  })());
});
