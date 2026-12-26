/* Cache version is derived from the exact dist file list during packaging. */
const CACHE_PREFIX = "little-phrasebook-shell-";
let activeCache = `${CACHE_PREFIX}unversioned`;

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const response = await fetch("/precache-manifest.json", { cache: "no-store" });
    if (!response.ok) throw new Error("Offline asset manifest is unavailable");
    const manifest = await response.json();
    if (!manifest || typeof manifest.revision !== "string" || !Array.isArray(manifest.files)) throw new Error("Offline asset manifest is invalid");
    activeCache = `${CACHE_PREFIX}${manifest.revision}`;
    const cache = await caches.open(activeCache);
    await cache.addAll(manifest.files);
    const index = await cache.match("/index.html");
    if (index) await cache.put("/", index.clone());
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const cacheNames = await caches.keys();
    for (const key of cacheNames.filter((name) => name.startsWith(CACHE_PREFIX)).reverse()) {
      const cachedManifest = await (await caches.open(key)).match("/precache-manifest.json");
      if (!cachedManifest) continue;
      const manifest = await cachedManifest.json();
      if (typeof manifest.revision === "string" && key === `${CACHE_PREFIX}${manifest.revision}`) {
        activeCache = key;
        break;
      }
    }
    if (activeCache === `${CACHE_PREFIX}unversioned`) {
      const response = await fetch("/precache-manifest.json", { cache: "no-store" }).catch(() => undefined);
      if (response?.ok) {
        const manifest = await response.json();
        if (typeof manifest.revision === "string") activeCache = `${CACHE_PREFIX}${manifest.revision}`;
      }
    }
    if (activeCache !== `${CACHE_PREFIX}unversioned`) {
      await Promise.all((await caches.keys()).filter((key) => key.startsWith(CACHE_PREFIX) && key !== activeCache).map((key) => caches.delete(key)));
    }
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(activeCache);
    const cached = await cache.match(request, { ignoreSearch: false });
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response.ok && response.type === "basic") await cache.put(request, response.clone());
      return response;
    } catch (error) {
      if (request.mode === "navigate") {
        const shell = await cache.match("/", { ignoreSearch: true });
        if (shell) return shell;
      }
      throw error;
    }
  })());
});
