/* Orientación de riego del panel «Clima» (pedida por el director, 28-12): junta la demanda de agua del aire (ET0 medida en estación) con las mediciones de
   terreno de FitoPocket y dice qué conviene EVALUAR. Solo reglas, sin pantalla ni datos propios.
   - Nunca da un porcentaje ni una cantidad de riego. La ET0 exterior indica demanda; no es el consumo del cultivo dentro del invernadero.
   - Del suelo solo se comparan lecturas de terreno del mismo punto y profundidad, con un tiempo parecido desde el TÉRMINO del último riego (Medir guarda una sola hora y la guía pide anotar esa). Las de bolsa no cuentan.
   - No usa la CE del agua del suelo ni la CE normalizada (error conocido), ni la CE aparente: baja sola cuando el suelo se seca.
   - Los límites de humedad son el criterio de FitoPocket (FP-GUI-1, 28-12): 12 lecturas en bolsa dieron hasta 4,8 puntos de diferencia sin cambio de agua. Nada
     está probado en terreno ni entre hoyos vecinos. El 15 % de la ET0 es propuesta de NG. */
window.FPOrientacion = (function () {
  "use strict";
  const LIM = { et0: 15, duda: 3, cambio: 5, reciente: 3, anterior: 21, espera: 30, cerca: 30, lejos: 120, corte: 720, pulso: 240, antes: 360, secaDesde: 120, secaMin: 60, pron: 1 };
  const esNum = (x) => typeof x === "number" && isFinite(x), prom = (v) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);
  const f = (x, d = 1) => x.toLocaleString("es-CL", { minimumFractionDigits: d, maximumFractionDigits: d });
  const MIN = 6e4, T = (x) => Date.parse(x.en), regado = (x) => (x.riego && esNum(x.riego.min) ? T(x) - x.riego.min * MIN : null);
  const VECINO = /D\d*$/;
  const sitio = (x) => `${x.sector_id}|${String(x.punto || "").replace(VECINO, "")}`; // Medir pide un punto nuevo para repetir el mismo día: P1D es el después de P1 y P1D2 su segunda lectura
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
  const difs = (a, b) => [10, 20, 30].map((p) => { const x = a.capas.find((c) => c.prof === p), z = b.capas.find((c) => c.prof === p); return x && z && esNum(x.hum) && esNum(z.hum) ? { p, d: Math.round((z.hum - x.hum) * 10) / 10 } : null; }).filter(Boolean);
  const grado = (d) => (Math.abs(d) < LIM.duda ? 0 : Math.abs(d) < LIM.cambio ? 1 : 2);
  const dice = (ds) => y(ds.map((x) => `${x.p} cm ${["sin cambio distinguible", `dudoso (${x.d > 0 ? "+" : "−"}${f(Math.abs(x.d))})`, `posible ${x.d > 0 ? "alza" : "baja"} de ${f(Math.abs(x.d))} puntos`][grado(x.d)]}`));
  /* Dos visitas solo se comparan a un tiempo parecido desde el término del riego: hasta 12 h después, 30 min de diferencia; más tarde, 2 h. */
  const mismoRato = (a, b) => { const p = a.riego.min, q = b.riego.min; return p >= LIM.espera && q >= LIM.espera && Math.abs(p - q) <= (Math.min(p, q) <= LIM.corte ? LIM.cerca : LIM.lejos); };

  /* Lo que muestran las mediciones en cada sitio: { lugar, senal, detalle } o { lugar, falta } */
  function suelo(conjuntos, ahora) {
    const xs = conjuntos.filter((x) => x.modo === "campo"); if (!conjuntos.length) return { falta: "no hay mediciones de este predio en el teléfono" }; if (!xs.length) return { falta: "solo hay lecturas en bolsa, que no representan el terreno" };
    const g = new Map(); for (const x of xs) { if (!g.has(sitio(x))) g.set(sitio(x), []); g.get(sitio(x)).push(x); }
    const sitios = [];
    for (const v of g.values()) {
      v.sort((a, b) => T(a) - T(b)); const ok = v.filter((x) => !dudosa(x)), u = ok[ok.length - 1] || v[v.length - 1], dias = (ahora - T(u)) / 864e5, out = { lugar: lugar(u).replace(VECINO, ""), sector_id: u.sector_id, en: u.en, senales: [] };
      if (dudosa(v[v.length - 1]) && (!ok.length || dias > LIM.reciente)) { sitios.push({ ...out, falta: DUDA }); continue; }
      if (dias > LIM.reciente) { sitios.push({ ...out, falta: `la última medición es de hace ${Math.floor(dias)} días` }); continue; }
      const rec = ok.filter((x) => ahora - T(x) <= LIM.reciente * 864e5), ru = regado(u);
      let pronto = false;
      for (let j = rec.length - 1; j > 0 && !out.senales.length; j--) { // antes y después de un mismo pulso; si se repitió el después, vale el último
        const b = rec[j], r = regado(b), a = r === null ? null : rec.filter((x) => T(x) < r && r - T(x) <= LIM.antes * MIN).pop(); if (!a || T(b) - r > LIM.pulso * MIN) continue;
        if (T(b) - r < LIM.espera * MIN) { pronto = true; continue; }
        const ds = difs(a, b); if (ds.length < 3) continue; const [d1, d2, d3] = ds.map((x) => x.d), hondo = Math.max(d2, d3);
        out.senales.push({ s: hondo >= LIM.cambio ? "llega" : grado(d1) === 1 || grado(d2) || grado(d3) ? "duda" : d1 >= LIM.cambio ? "poco" : "nada", rep: rec.some((x) => x !== b && T(x) < T(b) && T(x) >= r + LIM.espera * MIN), ds, detalle: `${Math.round((T(b) - r) / MIN)} minutos después de terminar el riego: ${dice(ds)}${vecinos(a, b)}` });
      }
      for (let j = rec.length - 1; j > 0 && !out.senales.some((s) => /^(seca|redis)$/.test(s.s)); j--) { // entre riegos, sin riego en medio
        const b = rec[j], a = rec[j - 1], ra = regado(a), rb = regado(b), h = (T(b) - T(a)) / MIN; if (ra === null || rb === null || Math.abs(ra - rb) > 5 * MIN || T(a) - ra < LIM.secaDesde * MIN || h < LIM.secaMin) continue;
        const ds = difs(a, b), tr = ds.find((x) => x.p === 30); if (ds.some((x) => x.p < 30 && x.d <= -LIM.cambio)) out.senales.push({ s: tr && tr.d >= LIM.duda ? "redis" : "seca", ds, detalle: `en ${f(h / 60)} horas sin regar: ${dice(ds)}${vecinos(a, b)}` });
      }
      // entre visitas de distintos días, solo en el mismo hoyo
      const pre = ok.filter((x) => { const n = (T(u) - T(x)) / 864e5; return x.punto === u.punto && n >= 1 && n <= LIM.anterior; }).reverse(), a = ru === null ? null : pre.find((x) => regado(x) !== null && mismoRato(x, u));
      if (a) { const ds = difs(a, u); if (ds.length >= 2) { const b = ds.filter((x) => x.d <= -LIM.cambio).length, s = ds.filter((x) => x.d >= LIM.cambio).length, n = Math.round((T(u) - T(a)) / 864e5);
        out.senales.push({ s: b && s ? "mixta" : b >= 2 ? "baja" : s >= 2 ? "sube" : b || s || ds.some((x) => grado(x.d)) ? "duda" : "igual", ds, detalle: `contra hace ${n} ${n === 1 ? "día" : "días"}: ${dice(ds)}` }); } }
      out.senales.sort((p, q) => ORDEN.indexOf(p.s) - ORDEN.indexOf(q.s));
      if (!out.senales.length) out.falta = dudosa(v[v.length - 1]) ? DUDA : pronto ? `la medición se hizo antes de ${LIM.espera} minutos desde que terminó el riego` : ru === null ? HORA : !pre.length ? "falta otra medición comparable: el mismo punto otro día, o un antes y después del riego" : !a ? "las mediciones se hicieron a tiempos muy distintos desde el riego" : "faltan profundidades para comparar";
      sitios.push(out);
    }
    return { sitios: sitios.sort((a, b) => (a.en < b.en ? 1 : -1)) };
  }

  const DUDA = "la última medición tiene profundidades dudosas, con más de una lectura a 10 cm";
  const CONTRA = "Señales contrarias: revisar antes de decidir";
  const ORDEN = ["baja", "sube", "poco", "seca", "redis", "mixta", "llega", "nada", "igual", "duda"];
  const TITULO = {
    poco: () => "No se detectó avance bajo 10 cm", llega: () => "Posible avance del agua bajo 10 cm", nada: () => "No se distingue el efecto del riego", seca: () => "Baja de humedad entre riegos", redis: () => "Baja arriba y sube a 30 cm", mixta: () => "Cambió distinto según la profundidad", duda: () => "Cambio dudoso: repetir la medición",
    baja: (d) => ({ 1: "Evaluar aumento del riego", 0: "El suelo se seca sin más demanda: revisar el riego", "-1": CONTRA })[d], igual: (d) => ({ 1: "Subió la demanda, sin cambio distinguible en el suelo", 0: "Mantener el riego", "-1": "Bajó la demanda, sin cambio distinguible en el suelo" })[d],
    sube: (d) => ({ 1: CONTRA, 0: "Se acumula humedad: revisar riego y drenaje", "-1": "Evaluar reducción del riego" })[d] };
  /* En pantalla van cuatro líneas: orientación (TITULO), motivo, acción y confirmar. El resto queda en «Fundamentos y metodología». */
  const MIDE = "humedad a 10, 20 y 30 cm", OTRO = "en otro punto del sector", REPITE = "repetir la medición", ESPERA = "no cambiar el riego todavía";
  const HACER = {
    baja: (d) => ({ 1: ["revisar la frecuencia de pulsos", OTRO], 0: ["revisar riego y drenaje", OTRO] })[d] || [ESPERA, REPITE],
    sube: (d) => ({ "-1": ["revisar el aporte diario", OTRO], 0: ["revisar riego y drenaje", OTRO] })[d] || [ESPERA, REPITE],
    igual: (d) => (d === 0 ? ["mantener", MIDE + " en la próxima visita"] : ["mantener y volver a medir", MIDE]),
    poco: (d, z) => [d === 1 ? "evaluar pulsos más largos, si se repite en otro punto" : "no alargar el pulso por ahora", `${z.rep ? "en otro punto" : "medir de nuevo en 1 a 2 horas"}, a igual distancia del gotero`],
    llega: () => ["no alargar el pulso por ahora", OTRO], nada: () => ["revisar que el gotero haya regado ese punto", REPITE],
    seca: () => ["revisar drenaje, redistribución o consumo", "repetir entre riegos"], redis: () => [ESPERA + ": el agua bajó", "humedad a 30 cm antes del próximo riego"],
    mixta: () => [ESPERA, REPITE], duda: () => [ESPERA, REPITE] };
  const HORA = "falta anotar la hora en que terminó el último riego";
  /* «10 cm +9,0 · 20 y 30 cm sin cambio» */
  const breve = (ds) => { const g = new Map(); for (const x of ds) { const c = ["sin cambio", "dudoso", `${x.d > 0 ? "+" : "−"}${f(Math.abs(x.d))}`][grado(x.d)]; g.set(c, (g.get(c) || []).concat(x.p)); } return [...g].map(([c, p]) => `${y(p)} cm ${c}`).join(" · "); };
  /* x = { et0: [{i, v}], rad: [{i, v}], dpv: [{i, v}], lejos, sinEstacion, conjuntos, ahora }; i > 0 es pronóstico */
  function orientar(x) {
    const D = x.sinEstacion ? { falta: "este predio no tiene una estación con ET0 medida" } : comparar(x.et0, LIM.et0), S = suelo(x.conjuntos || [], x.ahora), o = { demanda: D, puntos: [], texto: "", falta: "" };
    const d = D.falta || x.lejos ? null : D.signo;
    for (const s of S.sitios || []) {
      const zs = s.senales.map((z) => ({ ...z, t: TITULO[z.s](d) })).filter((z) => z.t), z = zs[0];
      o.puntos.push(s.falta ? s : { ...s, titulos: [...new Set(zs.map((q) => q.t))], detalle: s.senales.map((q) => q.detalle).join("; "), breve: z ? breve(z.ds) : "", hacer: z ? HACER[z.s](d, z) : null });
    }
    const con = o.puntos.filter((p) => !p.falta && p.titulos.length), uno = con.length === 1 ? con[0] : null, avisos = [];
    o.titulo = D.falta ? "Sin orientación por clima" : D.signo > 0 ? "Subió la demanda de agua" : D.signo < 0 ? "Bajó la demanda de agua" : "Demanda de agua estable"; o.signo = D.falta ? null : D.signo;
    [o.accion, o.confirmar] = d === null || d ? ["medir antes de cambiar el riego", MIDE] : ["mantener: el clima no pide cambios", MIDE];
    if (uno) { o.titulo = `${uno.lugar}: ${uno.titulos[0]}`; o.confirmado = true; [o.accion, o.confirmar] = uno.hacer; o.humedad = uno.breve; if (uno.titulos[1]) avisos.push(`También: ${uno.titulos.slice(1).join("; ").toLowerCase()}`); }
    else if (con.length) [o.accion, o.confirmar] = ["revisar cada punto antes de cambiar el riego", OTRO];
    if (D.falta) avisos.push(x.sinEstacion ? "Sin estación con demanda medida" : "Datos de la estación atrasados o incompletos"); else if (x.lejos) avisos.push("Estación lejana: solo referencia");
    if (o.puntos.some((p) => p.falta === DUDA)) avisos.push("Medición dudosa: hay más de una lectura a 10 cm");
    if (!con.length) { const m = S.falta || (o.puntos[0] ? `${o.puntos[0].lugar}: ${o.puntos[0].falta || "sin demanda no se puede interpretar"}` : ""); o.falta = `Falta confirmar con FitoPocket: ${m}.`; if (o.puntos.some((p) => p.falta === HORA)) avisos.push("Falta la hora en que terminó el riego"); }
    o.avisos = avisos; o.texto = D.falta ? `No se puede comparar la demanda: ${D.falta}.` : x.lejos ? "La estación está lejos: sirve de referencia, no para orientar el riego de este predio." : "";
    const fut = (x.et0 || []).filter((z) => z.i >= 1 && z.i <= 3 && esNum(z.v)).map((z) => z.v); if (!D.falta && !x.lejos && fut.length === 3) { const m = prom(fut), e = m - D.ahora; o.pron = { v: m, dice: e >= LIM.pron ? "podría seguir subiendo" : e <= -LIM.pron ? "podría bajar" : "sin cambio claro" }; }
    if (!D.falta) { const r = comparar(x.rad || [], 0), v = comparar(x.dpv || [], 0); if (!r.falta) o.rad = r; if (!v.falta) o.dpv = v; }
    return o;
  }
  return { orientar, suelo, comparar, grado, LIM };
})();
