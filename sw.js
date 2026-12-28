/* Service worker: guarda la app completa en el teléfono para abrirla sin señal. */
const CACHE = "fitopulso-captura-2026.12.28-u22";
const ARCHIVOS = ["./", "index.html", "app.css", "app.js", "zip.js", "exif.js", "sync.js", "reglas.js", "transito.js", "resolver.js", "sesion.js", "analisis.js", "orientacion.js", "clima.js", "suelo-calculo.js", "suelo.js", "flujo.js", "consultas.js", "central.js", "respuestas.js", "manifest.webmanifest",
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
/* «Compartir» de WhatsApp u otra app hacia FitoPulso: se deja a salvo en el teléfono, sin red, y la app lo guarda al abrirse.
   No se borra de aquí hasta que la app lo guardó y verificó. */
const COMPARTIDO = "fp-compartido";
async function recibirCompartido(req) {
  try {
    const f = await req.formData(), c = await caches.open(COMPARTIDO), id = Date.now() + "-" + Math.random().toString(36).slice(2, 8), arch = [];
    const texto = [f.get("title"), f.get("text"), f.get("url")].filter((x, i, l) => typeof x === "string" && x.trim() && l.indexOf(x) === i).join("\n");
    for (const [i, x] of f.getAll("archivos").entries()) { if (!x || !x.size) continue; const k = `./compartido/${id}/${i}`; await c.put(k, new Response(x, { headers: { "content-type": x.type || "application/octet-stream" } })); arch.push({ k, nombre: x.name || "", mime: x.type || "", modificado: x.lastModified || null }); }
    await c.put(`./compartido/${id}/sobre`, new Response(JSON.stringify({ id, texto, archivos: arch, recibido_en: new Date().toISOString() }))); // el sobre va al final: si falta, el envío quedó incompleto
    return Response.redirect("./?compartido=1", 303);
  } catch (err) { return Response.redirect("./?compartido=error", 303); }
}
self.addEventListener("fetch", (e) => {
  if (e.request.method === "POST" && new URL(e.request.url).pathname.endsWith("/compartir")) { e.respondWith(recibirCompartido(e.request)); return; }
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
