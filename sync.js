/* Destinos de sincronización intercambiables.
   Contrato mínimo que cualquier opción futura (Supabase, PowerSync, servidor propio, etc.) debe cumplir
   para compararse con las mismas pruebas:
     salud()                         → {ok, nombre, version}
     tieneOriginal(sha256)           → boolean
     subirOriginal(sha256, blob)     → el destino recalcula la huella y rechaza si no coincide
     bajarOriginal(sha256)           → Blob
     guardarRegistro(reg)            → idempotente por (id, rev)
     listarRegistros()               → [reg]
   Los originales se direccionan por su huella SHA-256: subir dos veces el mismo archivo no lo duplica. */
(function (g) {
  function ServidorHttp(base) {
    base = String(base || "").replace(/\/+$/, "");
    const j = async (r) => { if (!r.ok) throw new Error("servidor respondió " + r.status + " " + (await r.text()).slice(0, 120)); return r.json(); };
    return {
      nombre: "Servidor HTTP (" + base + ")",
      async salud() { return j(await fetch(base + "/salud", { cache: "no-store" })); },
      async tieneOriginal(sha) { const r = await fetch(base + "/originales/" + sha, { method: "HEAD", cache: "no-store" }); return r.status === 200; },
      async subirOriginal(sha, blob) { return j(await fetch(base + "/originales/" + sha, { method: "PUT", body: blob, headers: { "content-type": "application/octet-stream" } })); },
      async bajarOriginal(sha) { const r = await fetch(base + "/originales/" + sha, { cache: "no-store" }); if (!r.ok) throw new Error("no está en el servidor"); return r.blob(); },
      async guardarRegistro(reg) { return j(await fetch(base + "/registros/" + encodeURIComponent(reg.id), { method: "PUT", body: JSON.stringify(reg), headers: { "content-type": "application/json" } })); },
      async listarRegistros() { return j(await fetch(base + "/registros", { cache: "no-store" })); }
    };
  }
  g.FPSync = { ServidorHttp };
})(typeof self !== "undefined" ? self : globalThis);
