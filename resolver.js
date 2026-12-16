/* FitoPulso · resolvedor de etiquetas (FP-ID-06, D1). Sin conexión, sin servidor y sin IA.
   Una etiqueta (código escrito + QR + NFC) lleva siempre la misma dirección:
     https://…/fitopulso-captura/#e=<prefijo>.<código>      p. ej. #e=PD.S1-C1
   - <prefijo>: código corto y opaco del predio (no su nombre); viene en la ficha del teléfono (predio.prefijo).
   - <código>: lo escrito en la placa: S<sector>-C<n> colmena, S<sector>-T<n> trampa, S<sector>-P<n> punto de medición.
   Lo que va después de «#» nunca viaja al servidor: la etiqueta se resuelve solo con la ficha guardada en el teléfono.
   La identidad es el id canónico del recurso (sector.recursos[].id); el código es su alias visible (criterio ID-1, §13).
   El predio «PD» es de demostración: vive en este archivo, está marcado como prueba y sus toques no se guardan. */
"use strict";
(function (raiz) {
  const TIPOS = { C: "colmena", T: "trampa", P: "punto" };
  const NOMBRE = { colmena: "Colmena", trampa: "Trampa", punto: "Punto de medición" };
  const ICONO = { colmena: "🐝", trampa: "🪤", punto: "📏" };
  const ACCIONES = {
    colmena: [{ id: "revise-colmena", n: "Revisé colmena" }, { id: "cambie-colmena", n: "Cambié la colmena" }],
    trampa: [{ id: "revise-trampa", n: "Revisé trampa" }, { id: "cambie-feromona", n: "Cambié feromona o lámina" }],
    punto: [{ id: "medi-punto", n: "Medí en este punto" }]
  };
  const RE_HASH = /^#e=([A-Za-z0-9]{2,6})\.(S\d{1,3}-[CTP]\d{1,3})$/i;
  const RE_COD = /^S(\d{1,3})-([CTP])(\d{1,3})$/;

  /* «#e=pd.s1-c1» → { prefijo: "PD", codigo: "S1-C1", sector: "S1", tipo: "colmena" }; cualquier otra cosa → null */
  function parsear(hash) {
    const m = String(hash || "").trim().match(RE_HASH); if (!m) return null;
    const codigo = m[2].toUpperCase(), c = codigo.match(RE_COD);
    return { prefijo: m[1].toUpperCase(), codigo, sector: "S" + Number(c[1]), tipo: TIPOS[c[2]] };
  }

  /* Recursos de un sector de la ficha, validados (los mal formados se ignoran). */
  function recursosValidos(lista) {
    if (!Array.isArray(lista)) return [];
    return lista.filter((r) => r && r.id && RE_COD.test(String(r.codigo || "").toUpperCase()))
      .map((r) => { const codigo = String(r.codigo).toUpperCase(); return { id: String(r.id), codigo, tipo: TIPOS[codigo.match(RE_COD)[2]], ...(r.desde ? { desde: String(r.desde).slice(0, 10) } : {}) }; });
  }
  const prefijoValido = (p) => (typeof p === "string" && /^[A-Za-z0-9]{2,6}$/.test(p) && p.toUpperCase() !== "PD" ? p.toUpperCase() : null);

  /* Predio de demostración (sintético, marcado como prueba). Nunca se guarda ni se respalda nada de él. */
  const DEMO = {
    id: "demo-pd", nombre: "Predio de demostración (prueba)", prefijo: "PD", prueba: true,
    sectores: [{ id: "demo-s1", n: "S1", d: "Invernadero de demostración · tomate", recursos: [
      { id: "demo-rec-c1", codigo: "S1-C1", tipo: "colmena", desde: "2026-12-01" },
      { id: "demo-rec-t1", codigo: "S1-T1", tipo: "trampa", desde: "2026-11-24" },
      { id: "demo-rec-p1", codigo: "S1-P1", tipo: "punto", desde: "2026-12-08" }] }]
  };
  const HISTORIA_DEMO = {
    "demo-rec-c1": [{ f: "2026-12-01", t: "Colmena instalada (abejorros)" }, { f: "2026-12-08", t: "Revisé colmena · actividad normal" }, { f: "2026-12-15", t: "Revisé colmena · actividad normal" }],
    "demo-rec-t1": [{ f: "2026-11-24", t: "Trampa instalada con feromona" }, { f: "2026-12-08", t: "Revisé trampa · 12 polillas" }, { f: "2026-12-15", t: "Revisé trampa · 31 polillas, avisar al asesor" }],
    "demo-rec-p1": [{ f: "2026-12-08", t: "Medición FitoPocket · 3 profundidades" }, { f: "2026-12-15", t: "Medición FitoPocket · humedad baja a 30 cm" }]
  };

  /* Busca la etiqueta en los predios del teléfono (y en el de demostración).
     Resultado: { estado: "ok" | "sin_codigo" | "sin_predio", predio, sector, recurso, prueba } */
  function resolver(predios, e) {
    if (!e) return null;
    const lista = e.prefijo === "PD" ? [DEMO] : (predios || []).filter((p) => p && p.prefijo && String(p.prefijo).toUpperCase() === e.prefijo);
    if (lista.length !== 1) return { estado: "sin_predio", etiqueta: e, multiples: lista.length > 1 }; // prefijo desconocido o repetido: no se adivina
    const predio = lista[0];
    for (const s of predio.sectores || []) for (const r of s.recursos || []) if (r.codigo === e.codigo) return { estado: "ok", etiqueta: e, predio, sector: s, recurso: r, prueba: !!predio.prueba };
    const sector = (predio.sectores || []).find((s) => String(s.n || "").toUpperCase().replace(/\s+/g, "") === e.sector) || null;
    return { estado: "sin_codigo", etiqueta: e, predio, sector, prueba: !!predio.prueba };
  }

  const accionesDe = (tipo) => ACCIONES[tipo] || [];
  const url = (base, prefijo, codigo) => `${base}#e=${prefijo}.${codigo}`;
  raiz.FPResolver = { parsear, resolver, recursosValidos, prefijoValido, accionesDe, url, DEMO, HISTORIA_DEMO, NOMBRE, ICONO, TIPOS };
  if (typeof module !== "undefined" && module.exports) module.exports = raiz.FPResolver;
})(typeof window !== "undefined" ? window : globalThis);
