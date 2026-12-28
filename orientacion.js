/* Orientación de riego del panel «Clima» (pedida por el director, 28-12): junta la demanda de agua del aire (ET0 medida en estación) con las mediciones de
   terreno de FitoPocket y dice qué conviene EVALUAR. Solo reglas, sin pantalla ni datos propios.
   - Nunca da un porcentaje ni una cantidad de riego. La ET0 exterior indica demanda; no es el consumo del cultivo dentro del invernadero.
   - Del suelo solo se comparan lecturas de terreno del mismo punto y profundidad, con un tiempo parecido desde el TÉRMINO del último riego (Medir guarda una sola hora y la guía pide anotar esa). Las de bolsa no cuentan.
   - No usa la CE del agua del suelo ni la CE normalizada (error conocido), ni la CE aparente: baja sola cuando el suelo se seca.
   - Los límites de LIM son una PROPUESTA, sin validar en terreno. */
window.FPOrientacion = (function () {
  "use strict";
  const LIM = { et0: 15, hum: 3, reciente: 3, anterior: 21, riego: 120, pulso: 180, antes: 360, secaDesde: 60, secaMin: 60, secaMax: 360, pron: 1 };
  const esNum = (x) => typeof x === "number" && isFinite(x), prom = (v) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);
  const f = (x, d = 1) => x.toLocaleString("es-CL", { minimumFractionDigits: d, maximumFractionDigits: d });
  const MIN = 6e4, T = (x) => Date.parse(x.en), regado = (x) => (x.riego && esNum(x.riego.min) ? T(x) - x.riego.min * MIN : null);
  const sitio = (x) => `${x.sector_id}|${String(x.punto || "").replace(/D$/, "")}`; // Medir pide un punto nuevo para repetir el mismo día: P1D es el duplicado de P1
  /* Al repetir un punto completo el mismo día, Medir guarda 20 y 30 cm como 10: ni tres lecturas a 10 cm, ni un 10 cm con lecturas de más, son un perfil. */
  const dudosa = (x) => x.dudosa || x.capas.some((c) => c.prof === 10 && (c.ls || []).length > 1 && [20, 30].some((p) => ((x.capas.find((z) => z.prof === p) || {}).ls || []).length < c.ls.length));
  const vecinos = (a, b) => (a.punto !== b.punto ? " (son dos hoyos vecinos: parte de la diferencia puede ser del lugar)" : "");
  const lugar = (x) => (x.punto && x.punto.startsWith(x.sector) ? x.punto : x.sector + (x.punto ? " · " + x.punto : ""));
  const y = (v) => (v.length < 2 ? v.join("") : v.slice(0, -1).join(", ") + " y " + v[v.length - 1]);

  /* Demanda: promedio de los últimos 10 días contra los 10 anteriores. valores = [{i: −1 es ayer, v}] */
  function comparar(valores, umbral) {
    const g = (a, b) => valores.filter((x) => x.i >= a && x.i <= b && esNum(x.v)), A = g(-20, -11), B = g(-10, -1);
    if (A.length < 7 || B.length < 7) return { falta: "no hay 7 días medidos en cada período de 10" };
    const u = Math.max(...B.map((x) => x.i)); if (u < -LIM.reciente) return { falta: `la última medición de la estación es de hace ${-u} días` };
    const a = prom(A.map((x) => x.v)), b = prom(B.map((x) => x.v)), pct = 100 * (b / a - 1); if (!(a > 0)) return { falta: "el período anterior no permite comparar" };
    return { antes: a, ahora: b, pct, signo: pct >= umbral ? 1 : pct <= -umbral ? -1 : 0 };
  }
  const difs = (a, b) => [10, 20, 30].map((p) => { const x = a.capas.find((c) => c.prof === p), z = b.capas.find((c) => c.prof === p); return x && z && esNum(x.hum) && esNum(z.hum) ? { p, d: z.hum - x.hum } : null; }).filter(Boolean);
  const dice = (ds) => y(ds.map((x) => `${x.p} cm ${Math.abs(x.d) < LIM.hum ? "casi igual" : x.d > 0 ? "subió" : "bajó"}${Math.abs(x.d) < LIM.hum ? "" : ` ${f(Math.abs(x.d))} puntos`}`));

  /* Lo que muestran las mediciones en cada sitio: { lugar, senal, detalle } o { lugar, falta } */
  function suelo(conjuntos, ahora) {
    const xs = conjuntos.filter((x) => x.modo === "campo"); if (!conjuntos.length) return { falta: "no hay mediciones de este predio en el teléfono" }; if (!xs.length) return { falta: "solo hay lecturas en bolsa, que no representan el terreno" };
    const g = new Map(); for (const x of xs) { if (!g.has(sitio(x))) g.set(sitio(x), []); g.get(sitio(x)).push(x); }
    const sitios = [];
    for (const v of g.values()) {
      v.sort((a, b) => T(a) - T(b)); const ok = v.filter((x) => !dudosa(x)), u = ok[ok.length - 1] || v[v.length - 1], dias = (ahora - T(u)) / 864e5, out = { lugar: lugar(u).replace(/D$/, ""), sector_id: u.sector_id, en: u.en, senales: [] };
      if (dudosa(v[v.length - 1]) && (!ok.length || dias > LIM.reciente)) { sitios.push({ ...out, falta: DUDA }); continue; }
      if (dias > LIM.reciente) { sitios.push({ ...out, falta: `la última medición es de hace ${Math.floor(dias)} días` }); continue; }
      const rec = ok.filter((x) => ahora - T(x) <= LIM.reciente * 864e5), ru = regado(u);
      for (let j = rec.length - 1; j > 0 && !out.senales.some((s) => s.s === "poco"); j--) { // antes y después de un mismo pulso
        const b = rec[j], a = rec[j - 1], r = regado(b); if (r === null || T(a) >= r || r - T(a) > LIM.antes * MIN || T(b) - r > LIM.pulso * MIN) continue;
        const ds = difs(a, b), d = (p) => (ds.find((x) => x.p === p) || {}).d; if (ds.length === 3 && d(10) >= LIM.hum && d(20) < LIM.hum && d(30) < LIM.hum) out.senales.push({ s: "poco", detalle: `después del riego: ${dice(ds)}${vecinos(a, b)}` });
      }
      for (let j = rec.length - 1; j > 0 && !out.senales.some((s) => s.s === "seca"); j--) { // entre pulsos, sin riego en medio
        const b = rec[j], a = rec[j - 1], ra = regado(a), rb = regado(b), h = (T(b) - T(a)) / MIN; if (ra === null || rb === null || Math.abs(ra - rb) > 5 * MIN || T(a) - ra < LIM.secaDesde * MIN || h < LIM.secaMin || h > LIM.secaMax) continue;
        const ds = difs(a, b), tr = ds.find((x) => x.p === 30); if (ds.some((x) => x.p < 30 && x.d <= -LIM.hum) && !(tr && tr.d >= LIM.hum)) out.senales.push({ s: "seca", detalle: `en ${f(h / 60)} horas sin regar: ${dice(ds)}${vecinos(a, b)}` });
      }
      const pre = ok.filter((x) => { const n = (T(u) - T(x)) / 864e5; return n >= 1 && n <= LIM.anterior; }).reverse(), sirve = (x) => regado(x) !== null && Math.abs(x.riego.min - u.riego.min) <= LIM.riego, a = ru === null ? null : pre.find((x) => x.punto === u.punto && sirve(x)) || pre.find(sirve);
      if (a) { const ds = difs(a, u); if (ds.length >= 2) { const b = ds.filter((x) => x.d <= -LIM.hum).length, s = ds.filter((x) => x.d >= LIM.hum).length; out.senales.push({ s: b >= 2 && !s ? "baja" : s >= 2 && !b ? "sube" : !b && !s ? "igual" : "mixta", detalle: `contra hace ${Math.round((T(u) - T(a)) / 864e5)} ${Math.round((T(u) - T(a)) / 864e5) === 1 ? "día" : "días"}: ${dice(ds)}${vecinos(a, u)}` }); } }
      if (!out.senales.length) out.falta = dudosa(v[v.length - 1]) ? DUDA : ru === null ? "falta anotar la hora en que terminó el último riego" : !pre.length ? "falta otra medición del mismo punto, de otro día, para comparar" : !a ? "las mediciones se hicieron a tiempos muy distintos desde el riego" : "faltan profundidades para comparar";
      sitios.push(out);
    }
    return { sitios: sitios.sort((a, b) => (a.en < b.en ? 1 : -1)) };
  }

  const DUDA = "la última medición tiene profundidades dudosas, con más de una lectura a 10 cm";
  const CONTRA = "Señales contrarias: revisar antes de decidir";
  const TITULO = {
    poco: (d) => (d === 1 ? "Evaluar pulsos más largos" : "El agua llega a poca profundidad: revisar el pulso"), seca: () => "Evaluar pulsos más seguidos", mixta: () => "Cambió distinto según la profundidad: revisar",
    baja: (d) => ({ 1: "Evaluar aumento del riego", 0: "El suelo se seca sin más demanda: revisar el riego", "-1": CONTRA })[d], igual: (d) => ({ 1: "Subió la demanda, el suelo se mantiene: volver a medir", 0: "Mantener el riego", "-1": "Bajó la demanda, el suelo se mantiene: volver a medir" })[d],
    sube: (d) => ({ 1: CONTRA, 0: "Se acumula humedad: revisar riego y drenaje", "-1": "Evaluar reducción del riego" })[d] };
  /* x = { et0: [{i, v}], rad: [{i, v}], dpv: [{i, v}], lejos, sinEstacion, conjuntos, ahora }; i > 0 es pronóstico */
  function orientar(x) {
    const D = x.sinEstacion ? { falta: "este predio no tiene una estación con ET0 medida" } : comparar(x.et0, LIM.et0), S = suelo(x.conjuntos || [], x.ahora), o = { demanda: D, puntos: [], texto: "", falta: "" };
    const d = D.falta || x.lejos ? null : D.signo;
    for (const s of S.sitios || []) o.puntos.push(s.falta ? s : { ...s, titulos: [...new Set(s.senales.map((z) => TITULO[z.s](d)).filter(Boolean))], detalle: s.senales.map((z) => z.detalle).join("; ") });
    const con = o.puntos.filter((p) => !p.falta && p.titulos.length);
    o.titulo = D.falta ? "Sin orientación por clima" : D.signo > 0 ? "Subió la demanda de agua" : D.signo < 0 ? "Bajó la demanda de agua" : "Demanda de agua estable"; o.signo = D.falta ? null : D.signo;
    if (con.length === 1) { o.titulo = `${con[0].lugar}: ${con[0].titulos[0]}`; o.confirmado = true; }
    o.texto = D.falta ? `No se puede comparar la demanda: ${D.falta}.` : x.lejos ? "La estación está lejos: sirve de referencia, no para orientar el riego de este predio." :
      con.length ? (D.signo > 0 ? "La demanda del aire subió." : D.signo < 0 ? "La demanda del aire bajó." : "La demanda del aire está estable.") + " Es una orientación: antes de cambiar el riego, confirma en más de un punto." :
      D.signo > 0 ? "Revisa el aporte diario de agua. Considera pulsos más seguidos solo si se confirma que bajó la humedad en las raíces." : D.signo < 0 ? "Revisa si el aporte diario sigue siendo necesario. Considera reducirlo solo si se confirma que se acumula humedad." : "El clima no da motivo para cambiar el riego.";
    if (!con.length) { const m = S.falta || (o.puntos[0] ? `${o.puntos[0].lugar}: ${o.puntos[0].falta || "sin demanda no se puede interpretar"}` : ""); o.falta = `Falta confirmar con FitoPocket: ${m}.`; }
    const fut = (x.et0 || []).filter((z) => z.i >= 1 && z.i <= 3 && esNum(z.v)).map((z) => z.v); if (!D.falta && !x.lejos && fut.length === 3) { const m = prom(fut), e = m - D.ahora; o.pron = { v: m, dice: e >= LIM.pron ? "podría seguir subiendo" : e <= -LIM.pron ? "podría bajar" : "sin cambio claro" }; }
    if (!D.falta) { const r = comparar(x.rad || [], 0), v = comparar(x.dpv || [], 0); if (!r.falta) o.rad = r; if (!v.falta) o.dpv = v; }
    return o;
  }
  return { orientar, suelo, comparar, LIM };
})();
