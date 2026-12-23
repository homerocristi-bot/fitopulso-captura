/* Service worker: guarda la app completa en el teléfono para abrirla sin señal. */
const CACHE = "fitopulso-captura-2026.12.23-u7";
const ARCHIVOS = ["./", "index.html", "app.css", "app.js", "zip.js", "exif.js", "sync.js", "reglas.js", "transito.js", "resolver.js", "sesion.js", "analisis.js", "central.js", "respuestas.js", "manifest.webmanifest",
  "icons/icon-192.png", "icons/icon-512.png", "icons/maskable-512.png"];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARCHIVOS.map((u) => new Request(u, { cache: "reload" })))));
});
self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("fitopulso-captura") && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener("message", (e) => { if (e.data === "activar") self.skipWaiting(); });
self.addEventListener("fetch", (e) => {
  const r = e.request; if (r.method !== "GET") return;
  const url = new URL(r.url); if (url.origin !== location.origin) return; // el servidor de sincronización no se cachea
  if (url.pathname.endsWith("/salud.txt")) return; // prueba de conexión real: siempre a la red
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const hit = await c.match(r, { ignoreSearch: true }) || (r.mode === "navigate" ? await c.match("index.html") : null);
    if (hit) return hit;
    try { return await fetch(r); } catch (err) { return new Response("Sin conexión", { status: 503 }); }
  })());
});
