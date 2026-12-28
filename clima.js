/* Panel «Clima» (instrucción 0011, FC-INT-2): clima EXTERIOR del predio elegido, para mirar durante la visita sin salir de la captura.
   - Pronóstico: MET Norway (CC BY 4.0), directo desde el teléfono, sin cuenta. Se respeta su «Expires»: no se repite antes la consulta.
   - Observado: estaciones cercanas, en un archivo «fitopulso-clima-v1» que prepara FitoClima y se carga una vez (solo queda en el teléfono).
   - Modelado: NASA POWER (~50 km), a pedido, solo como orientación.
   - Luna: fases calculadas de antemano (tabla LUNAS). No lleva ninguna recomendación.
   Todo queda bajo el prefijo «fp-central», que se borra al salir de la sesión. No escribe en la base ni toca los registros.
   Reglas: nunca se llama «interior» a un dato exterior, ni «máxima» a la temperatura de una hora fija; lo que falta se dice, no se pone 0. */
window.FPClima = (function () {
  "use strict";
  const TZ = "America/Santiago", MET = "https://api.met.no/weatherapi/locationforecast/2.0/compact", POWER = "https://power.larc.nasa.gov/api/temporal/daily/point";
  const esc = (x) => String(x ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const esNum = (x) => typeof x === "number" && isFinite(x);
  const f = (x, d = 0) => (esNum(x) ? x.toLocaleString("es-CL", { minimumFractionDigits: d, maximumFractionDigits: d }) : "sin dato");
  const diaLocal = (t) => new Date(t).toLocaleDateString("en-CA", { timeZone: TZ });
  const horaLocal = (t) => +new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", hourCycle: "h23" }).format(new Date(t));
  const cuando = (t) => new Date(t).toLocaleString("es-CL", { timeZone: TZ, weekday: "short", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const diaTxt = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("es-CL", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).replace(",", "");
  const enChile = (p) => !!p && esNum(p.lat) && esNum(p.lon) && p.lat >= -56 && p.lat <= -17 && p.lon >= -76 && p.lon <= -66;
  const km = (a, b) => { const r = Math.PI / 180, h = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lon - a.lon) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };
  /* «Sed» del aire a una hora: presión de vapor a saturación (Tetens, FAO-56) por lo que le falta a la humedad de esa misma hora. */
  const dpv = (T, H) => (esNum(T) && esNum(H) ? 0.6108 * Math.exp(17.27 * T / (T + 237.3)) * (1 - Math.min(100, Math.max(0, H)) / 100) : null);

  /* ---- lo guardado en este teléfono (por persona y predio) ---- */
  const quien = () => { try { return (window.FPSesion && FPSesion.usuario()) || "sin-sesion"; } catch (e) { return "sin-sesion"; } };
  const k = (que, id) => `fp-central:clima:${quien()}:${que}:${id}`;
  const memoria = new Map(); // si el almacenamiento está lleno, al menos dura mientras la app está abierta
  const leer = (que, id) => { const c = k(que, id); try { const v = localStorage.getItem(c); if (v) return JSON.parse(v); } catch (e) {} return memoria.get(c) || null; };
  const guardar = (que, id, v) => { const c = k(que, id); memoria.set(c, v); try { localStorage.setItem(c, JSON.stringify(v)); return true; } catch (e) { return false; } };

  /* ---- dónde: coordenada confirmada de la ficha > la que eligió la persona > GPS de sus registros > la provisional del archivo ---- */
  async function punto(id) {
    let conocidos = {}; try { conocidos = (window.__fp && window.__fp.lugares && await window.__fp.lugares()) || {}; } catch (e) {}
    const c = conocidos[id], mio = leer("punto", id), a = leer("archivo", id);
    if (c && c.fuente === "ficha" && enChile(c)) return { lat: c.lat, lon: c.lon, modo: "ficha", texto: "coordenada de la ficha del predio" };
    if (enChile(mio) && !(id === "otro" && diaLocal(mio.en) !== diaLocal(Date.now()))) return mio; // «Otro predio» cambia cada día
    if (c && enChile(c)) return { lat: c.lat, lon: c.lon, modo: "registros", texto: `provisional: centro de ${c.n} capturas con GPS de este predio, sin confirmar` };
    if (a && enChile(a.punto)) return { lat: a.punto.lat, lon: a.punto.lon, modo: "archivo", texto: `${a.punto.estado === "confirmado" ? "confirmada" : "provisional"}${esNum(a.punto.error_km) ? `, puede estar corrida unos ${f(a.punto.error_km)} km` : ""}${a.punto.procedencia ? " (" + a.punto.procedencia + ")" : ""}` };
    return null;
  }
  const mismo = (a, b) => !!a && !!b && a.lat.toFixed(4) === b.lat.toFixed(4) && a.lon.toFixed(4) === b.lon.toFixed(4);

  /* ---- fuentes ---- */
  async function pedir(url) {
    const c = new AbortController(), t = setTimeout(() => c.abort(), 15000);
    try {
      let r; try { r = await fetch(url, { signal: c.signal, credentials: "omit" }); } catch (e) { throw new Error(c.signal.aborted ? "no respondió a tiempo" : navigator.onLine ? "no se pudo conectar" : "sin señal"); }
      if (!r.ok) throw new Error(r.status === 429 ? "pide esperar antes de consultar de nuevo" : `respondió con un error (${r.status})`);
      let d; try { d = await r.json(); } catch (e) { throw new Error(c.signal.aborted ? "no respondió a tiempo" : "envió una respuesta que no se entiende"); }
      return { d, expira: Date.parse(r.headers.get("expires") || "") };
    } finally { clearTimeout(t); }
  }
  const falló = new Map(); // tras una falla, las consultas automáticas esperan 5 minutos
  const enVuelo = new Map();
  function pronostico(id, p) {
    const c = leer("pron", id); if (c && mismo(c.punto, p) && Date.now() < c.expira) return Promise.resolve(c);
    const q = `${k("pron", id)}|${p.lat.toFixed(4)},${p.lon.toFixed(4)}`; if (enVuelo.has(q)) return enVuelo.get(q);
    const x = (async () => {
      const { d, expira } = await pedir(`${MET}?lat=${p.lat.toFixed(4)}&lon=${p.lon.toFixed(4)}`);
      const s = d && d.properties && d.properties.timeseries; if (!Array.isArray(s) || !s.length) throw new Error("envió una respuesta sin datos");
      const n = (v) => (esNum(v) ? v : null);
      const horas = s.map((h) => { const i = ((h.data || {}).instant || {}).details || {}, u = h.data.next_1_hours, seis = h.data.next_6_hours, ll = (u || seis || {}).details || {};
        return { t: h.time, T: n(i.air_temperature), H: n(i.relative_humidity), v: n(i.wind_speed), n: n(i.cloud_area_fraction), ll: n(ll.precipitation_amount) }; });
      const v = { en: new Date().toISOString(), punto: { lat: p.lat, lon: p.lon }, emitido: (d.properties.meta || {}).updated_at || null, altitud: n(((d.geometry || {}).coordinates || [])[2]), expira: expira > Date.now() ? expira : Date.now() + 36e5, horas };
      guardar("pron", id, v); falló.delete(q); return v;
    })();
    enVuelo.set(q, x); x.catch(() => falló.set(q, Date.now())).finally(() => enVuelo.delete(q)); return x;
  }
  /* Un día tiene «máxima» solo si hay pronóstico hora a hora entre las 10 y las 20 h. Si no, se muestra la hora más cercana a las 15 h, con su hora. */
  function porDia(horas, ahora = Date.now()) {
    const g = new Map(); for (const h of horas) { if (Date.parse(h.t) < ahora - 36e5) continue; const d = diaLocal(h.t); if (!g.has(d)) g.set(d, []); g.get(d).push({ ...h, h: horaLocal(h.t), dpv: dpv(h.T, h.H) }); }
    const out = [];
    for (const [dia, xs0] of g) {
      const xs = xs0.filter((x) => x.T !== null); if (!xs.length) continue;
      const hs = new Set(xs.map((x) => x.h)), desde = xs[0].h, faltan = [...Array(11)].map((_, i) => i + 10).filter((h) => h >= desde && !hs.has(h));
      const lluvia = xs0.some((x) => x.ll !== null) ? xs0.reduce((a, x) => a + (x.ll || 0), 0) : null;
      if (!faltan.length && desde <= 20) { const m = xs.reduce((a, b) => (b.T > a.T ? b : a)); out.push({ dia, tipo: desde <= 10 ? "maxima" : "resto", desde, T: m.T, hora: m.h, H: m.H, dpv: m.dpv, lluvia }); }
      else { const m = xs.reduce((a, b) => (Math.abs(b.h - 15) < Math.abs(a.h - 15) ? b : a)); if (Math.abs(m.h - 15) <= 3) out.push({ dia, tipo: "hora", T: m.T, hora: m.h, H: m.H, dpv: m.dpv, lluvia }); }
    }
    return out;
  }
  async function modelado(id, p) {
    const c = leer("modelo", id), hoy = diaLocal(Date.now()); if (c && c.diario && mismo(c.punto, p) && c.dia === hoy) return c;
    const ymd = (n) => new Date(Date.parse(hoy + "T12:00:00Z") - n * 864e5).toISOString().slice(0, 10).replace(/-/g, "");
    const { d } = await pedir(`${POWER}?parameters=T2M_MAX,T2M_MIN,RH2M,ALLSKY_SFC_SW_DWN&community=AG&longitude=${p.lon.toFixed(2)}&latitude=${p.lat.toFixed(2)}&start=${ymd(30)}&end=${ymd(1)}&format=JSON`);
    const P = (d.properties || {}).parameter; if (!P || !P.T2M_MAX) throw new Error("envió una respuesta sin datos");
    const dias = Object.keys(P.T2M_MAX).sort(), val = (n, x) => { const v = (P[n] || {})[x]; return esNum(v) && v > -900 ? v : null; };
    const tramos = [0, 10, 20].map((i) => { const ds = dias.slice(i, i + 10), med = (n) => { const v = ds.map((x) => val(n, x)).filter((x) => x !== null); return { m: v.length ? v.reduce((a, b) => a + b, 0) / v.length : null, n: v.length }; };
      return { desde: ds[0], hasta: ds[ds.length - 1], dias: ds.length, tmax: med("T2M_MAX"), tmin: med("T2M_MIN"), hr: med("RH2M"), rad: med("ALLSKY_SFC_SW_DWN") }; }).filter((x) => x.dias);
    const v = { en: new Date().toISOString(), dia: hoy, punto: { lat: p.lat, lon: p.lon }, tramos, diario: Object.fromEntries(dias.map((x) => [`${x.slice(0, 4)}-${x.slice(4, 6)}-${x.slice(6)}`, [val("T2M_MAX", x), val("T2M_MIN", x), val("RH2M", x), null, null]])) }; guardar("modelo", id, v); return v;
  }

  /* ---- archivo de FitoClima: { formato: "fitopulso-clima-v1", generado, predios: [{ predio_id, punto, estaciones, periodos, dias_calor, poca_luz, sesgo_pronostico, limites, fuentes }] } ---- */
  const diarioBien = (d) => !!d.dias && typeof d.dias === "object" && Object.entries(d.dias).every(([f, v]) => /^\d{4}-\d\d-\d\d$/.test(f) && Array.isArray(v) && v.length === 5 && v.every((x) => x === null || esNum(x)));
  function cargarArchivo(txt) {
    let d; try { d = JSON.parse(txt); } catch (e) { throw new Error("El archivo no se puede leer."); }
    if (!d || d.formato !== "fitopulso-clima-v1" || !Array.isArray(d.predios) || !d.predios.length) throw new Error("No es un archivo de clima de FitoPulso.");
    for (const p of d.predios) { if (!p || !p.predio_id || (p.punto && !enChile(p.punto)) || (p.periodos && !Array.isArray(p.periodos)) || (p.diario && !diarioBien(p.diario))) throw new Error("El archivo de clima está incompleto; no se cargó nada."); }
    for (const p of d.predios) if (!guardar("archivo", p.predio_id, { ...p, generado: d.generado || null })) throw new Error("No queda espacio en el teléfono para guardarlo.");
    return d.predios.map((p) => p.predio_id);
  }

  /* ---- Luna: fases principales en hora universal (Astronomy Engine 2.1.19; cotejadas con PyEphem, diferencia máxima 45 s) ---- */
  const LUNAS = [[3,"2026-12-01T06:09Z"],[0,"2026-12-09T00:52Z"],[1,"2026-12-17T05:43Z"],[2,"2026-12-24T01:28Z"],[3,"2026-12-30T19:00Z"],[0,"2027-01-07T20:25Z"],[1,"2027-01-15T20:35Z"],[2,"2027-01-22T12:17Z"],[3,"2027-01-29T10:56Z"],[0,"2027-02-06T15:56Z"],[1,"2027-02-14T07:59Z"],[2,"2027-02-20T23:24Z"],[3,"2027-02-28T05:17Z"],[0,"2027-03-08T09:30Z"],[1,"2027-03-15T16:25Z"],[2,"2027-03-22T10:44Z"],[3,"2027-03-30T00:54Z"],[0,"2027-04-06T23:51Z"],[1,"2027-04-13T22:57Z"],[2,"2027-04-20T22:27Z"],[3,"2027-04-28T20:18Z"],[0,"2027-05-06T10:59Z"],[1,"2027-05-13T04:44Z"],[2,"2027-05-20T10:59Z"],[3,"2027-05-28T13:58Z"],[0,"2027-06-04T19:40Z"],[1,"2027-06-11T10:56Z"],[2,"2027-06-19T00:45Z"],[3,"2027-06-27T04:54Z"],[0,"2027-07-04T03:02Z"],[1,"2027-07-10T18:39Z"],[2,"2027-07-18T15:45Z"],[3,"2027-07-26T16:55Z"],[0,"2027-08-02T10:05Z"],[1,"2027-08-09T04:54Z"],[2,"2027-08-17T07:29Z"],[3,"2027-08-25T02:27Z"],[0,"2027-08-31T17:41Z"],[1,"2027-09-07T18:31Z"],[2,"2027-09-15T23:04Z"],[3,"2027-09-23T10:21Z"],[0,"2027-09-30T02:36Z"],[1,"2027-10-07T11:48Z"],[2,"2027-10-15T13:47Z"],[3,"2027-10-22T17:29Z"],[0,"2027-10-29T13:37Z"],[1,"2027-11-06T08:00Z"],[2,"2027-11-14T03:26Z"],[3,"2027-11-21T00:48Z"],[0,"2027-11-28T03:24Z"],[1,"2027-12-06T05:22Z"],[2,"2027-12-13T16:09Z"],[3,"2027-12-20T09:11Z"],[0,"2027-12-27T20:12Z"],[1,"2028-01-05T01:41Z"],[2,"2028-01-12T04:03Z"],[3,"2028-01-18T19:26Z"],[0,"2028-01-26T15:13Z"]];
  const FASE = ["Luna nueva", "cuarto creciente", "luna llena", "cuarto menguante"], ENTRE = ["creciente", "creciente, más de la mitad", "menguante, más de la mitad", "menguante"];
  function luna(ahora = Date.now()) {
    let i = -1; while (i + 1 < LUNAS.length && Date.parse(LUNAS[i + 1][1]) <= ahora) i++;
    if (i < 0 || i + 1 >= LUNAS.length) return null;
    const [q, a] = LUNAS[i], [q2, b] = LUNAS[i + 1], ta = Date.parse(a), tb = Date.parse(b), ang = (q + (ahora - ta) / (tb - ta)) * Math.PI / 2;
    const hoy = diaLocal(ahora), deHoy = diaLocal(tb) === hoy ? q2 : diaLocal(ta) === hoy ? q : null;
    return { fase: deHoy !== null ? FASE[deHoy] : ENTRE[q], principal: deHoy !== null, ang, iluminada: Math.round(50 * (1 - Math.cos(ang))), proxima: FASE[q2], proxima_en: b };
  }

  /* Distancia: apogeos (1) y perigeos (0) en hora universal, calculados con PyEphem y cotejados con Astronomy Engine. Los km de hoy salen de los
     términos mayores de Meeus (cap. 47), medidos de centro a centro. Savia: criterio del modelo 4D del director (se aleja = desciende, se acerca =
     asciende). Es una hipótesis agronómica (H-LUNA-4D-1), no un dato medido: por eso se rotula aparte. */
  const APSIDES = [[1,"2026-12-11T06:33Z"],[0,"2026-12-24T08:29Z"],[1,"2027-01-07T07:56Z"],[0,"2027-01-21T21:40Z"],[1,"2027-02-03T13:19Z"],[0,"2027-02-19T07:26Z"],[1,"2027-03-03T05:36Z"],[0,"2027-03-19T04:17Z"],[1,"2027-03-31T01:22Z"],[0,"2027-04-14T00:24Z"],[1,"2027-04-27T21:12Z"],[0,"2027-05-09T20:02Z"],[1,"2027-05-25T15:04Z"],[0,"2027-06-06T14:46Z"],[1,"2027-06-22T04:54Z"],[0,"2027-07-04T20:50Z"],[1,"2027-07-19T11:43Z"],[0,"2027-08-02T06:17Z"],[1,"2027-08-15T14:10Z"],[0,"2027-08-30T15:38Z"],[1,"2027-09-11T23:28Z"],[0,"2027-09-27T20:02Z"],[1,"2027-10-09T15:37Z"],[0,"2027-10-25T05:22Z"],[1,"2027-11-06T11:28Z"],[0,"2027-11-19T00:01Z"],[1,"2027-12-04T08:31Z"],[0,"2027-12-16T02:16Z"],[1,"2028-01-01T03:43Z"],[0,"2028-01-13T07:40Z"],[1,"2028-01-28T15:25Z"]];
  const TERMINOS = [[0,0,1,0,-20905355],[2,0,-1,0,-3699111],[2,0,0,0,-2955968],[0,0,2,0,-569925],[0,1,0,0,48888],[2,0,-2,0,246158],[2,-1,-1,0,-152138],[2,0,1,0,-170733],[2,-1,0,0,-204586],[0,1,-1,0,-129620],[1,0,0,0,108743],[0,1,1,0,104755],[2,0,0,-2,10321],[0,0,1,-2,79661],[4,0,-1,0,-34782],[0,0,3,0,-23210],[4,0,-2,0,-21636],[2,1,-1,0,24208],[2,1,0,0,30824],[1,0,-1,0,-8379],[1,1,0,0,-16675],[2,-1,1,0,-12831],[2,0,2,0,-10445],[4,0,0,0,-11650],[2,0,-3,0,14403]];
  function kmLuna(t) {
    const T = (t / 864e5 + 2440587.5 - 2451545) / 36525, g = Math.PI / 180, D = 297.8501921 + 445267.1114034 * T, M = 357.5291092 + 35999.0502909 * T, L = 134.9633964 + 477198.8675055 * T, F = 93.272095 + 483202.0175233 * T, E = 1 - 0.002516 * T;
    return 385000.56 + TERMINOS.reduce((s, [d, m, l, f, c]) => s + c * E ** Math.abs(m) * Math.cos((d * D + m * M + l * L + f * F) * g), 0) / 1000;
  }
  function distancia(ahora = Date.now()) {
    const i = APSIDES.findIndex((x) => Date.parse(x[1]) > ahora), s = APSIDES[i], a = APSIDES[i - 1]; if (!s || !a) return null;
    const miles = (t) => Math.round(kmLuna(t) / 1000) * 1000;
    return { km: miles(ahora), acerca: s[0] === 0, savia: s[0] === 0 ? "ascendente" : "descendente", proximo: s[0] ? "más lejano" : "más cercano", proximo_en: s[1], proximo_km: miles(Date.parse(s[1])), anterior_en: a[1], anterior_km: miles(Date.parse(a[1])) };
  }

  /* ---- pantalla ---- */
  /* Dibujo de la Luna: forma de hoy como se ve desde Chile (en creciente se ilumina el lado izquierdo; en menguante, el derecho), su lugar entre el
     punto más cercano y el más lejano, y la savia según el criterio 4D. La Tierra y la Luna no están a escala; la regla de distancia sí es proporcional. */
  function lunaSvg(L, R) {
    const c = Math.cos(L.ang), crece = Math.sin(L.ang) > 0, r = 27, cerca = R.acerca ? [R.proximo_en, R.proximo_km] : [R.anterior_en, R.anterior_km], lejos = R.acerca ? [R.anterior_en, R.anterior_km] : [R.proximo_en, R.proximo_km];
    const x0 = 128, x1 = 292, x = x0 + (x1 - x0) * Math.max(0, Math.min(1, (R.km - cerca[1]) / (lejos[1] - cerca[1]))), y = 78, s = R.acerca ? -1 : 1, dd = (t) => new Date(t).toLocaleDateString("es-CL", { timeZone: TZ, day: "numeric", month: "short" }), baja = R.savia === "descendente";
    const fx = x + s * (r + 5), estrellas = [[20, 20], [70, 14], [112, 34], [84, 52], [246, 46], [262, 14], [322, 30], [334, 92], [72, 128], [24, 138], [212, 146]], flecha = (px, py) => `<path d="M${px},${py}v${baja ? 13 : -13}m-4,${baja ? -5 : 5}l4,${baja ? 5 : -5}l4,${baja ? -5 : 5}" fill="none" stroke="#ffd27a" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`;
    return `<svg class="luna-dib" viewBox="0 0 344 286" role="img" aria-label="${esc(`Luna ${L.fase}, ${L.iluminada} % iluminada, a unos ${f(R.km)} km y ${R.acerca ? "acercándose" : "alejándose"}. Savia ${R.savia}, según el criterio 4D.`)}">
      <defs><radialGradient id="lnTierra" cx="35%" cy="30%"><stop offset="0" stop-color="#bfe3ff"/><stop offset=".45" stop-color="#3f86cf"/><stop offset="1" stop-color="#0e2f5c"/></radialGradient><clipPath id="lnCorte"><circle cx="46" cy="${y}" r="31"/></clipPath><clipPath id="lnDisco"><circle r="${r}"/></clipPath></defs>
      <rect width="344" height="286" rx="14" fill="#070b14"/>${estrellas.map(([a, b], i) => `<circle cx="${a}" cy="${b}" r="${i % 3 ? 0.9 : 1.4}" fill="#cfd8ea"/>`).join("")}
      <circle cx="46" cy="${y}" r="34" fill="#4d9be6" opacity=".22"/><circle cx="46" cy="${y}" r="31" fill="url(#lnTierra)"/><g clip-path="url(#lnCorte)"><path d="M38,58q12,-6 17,3q-1,9 3,14q-3,11 -8,17q-3,7 -6,13q-5,-9 -4,-19q-8,-11 -2,-28z" fill="#5d9a5a" opacity=".9"/><path d="M14,68q18,-7 30,-2M30,98q20,6 44,-4M44,56q16,-4 26,4" stroke="#fff" stroke-width="4" stroke-linecap="round" fill="none" opacity=".6"/></g>
      <line x1="84" x2="${x - r - 4}" y1="${y}" y2="${y}" stroke="#8fa3c4" stroke-width="1.5" stroke-dasharray="3 4"/>
      <g transform="translate(${x.toFixed(1)},${y})"><circle r="${r}" fill="#262b36"/><g transform="scale(${crece ? -1 : 1},1)"><path d="M0,${-r}A${r},${r} 0 0 1 0,${r}A${(Math.abs(c) * r).toFixed(2)},${r} 0 0 ${c < 0 ? 1 : 0} 0,${-r}Z" fill="#efe9d8"/></g><g clip-path="url(#lnDisco)" fill="#8d8573" opacity=".38"><circle cx="-9" cy="-9" r="6"/><circle cx="7" cy="-13" r="4"/><circle cx="11" cy="4" r="7"/><circle cx="-5" cy="11" r="5"/><circle cx="-16" cy="5" r="3"/></g><circle r="${r}" fill="none" stroke="#59606f"/></g>
      ${fx > 14 && fx < 330 ? `<path d="M${fx},${y}h${s * 13}m${-s * 5},-5l${s * 5},5l${-s * 5},5" fill="none" stroke="#ffd27a" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>` : ""}
      <text x="172" y="24" text-anchor="middle" class="g">${f(R.km)} km</text><text x="172" y="41" text-anchor="middle" class="c">${R.acerca ? "acercándose" : "alejándose"}</text>
      <line x1="${x0}" x2="${x1}" y1="124" y2="124" stroke="#59606f" stroke-width="4" stroke-linecap="round"/><circle cx="${x.toFixed(1)}" cy="124" r="5.5" fill="#ffd27a"/><text x="${x0}" y="142" text-anchor="middle" class="c">más cerca</text><text x="${x0}" y="156" text-anchor="middle" class="c">${esc(dd(cerca[0]))}</text><text x="${x1}" y="142" text-anchor="middle" class="c">más lejos</text><text x="${x1}" y="156" text-anchor="middle" class="c">${esc(dd(lejos[0]))}</text>
      <line x1="14" x2="330" y1="170" y2="170" stroke="#2a3245"/><path d="M12,240H112" stroke="#8a5a33" stroke-width="3" stroke-linecap="round"/><path d="M62,240V186" stroke="#58b368" stroke-width="5" stroke-linecap="round"/><path d="M62,216q-22,-2 -28,-17q22,-1 28,17M62,205q22,-2 28,-17q-22,-1 -28,17M62,190q-10,-4 -9,-13q11,3 9,13" fill="#58b368"/><circle cx="50" cy="223" r="6" fill="#e2523f"/><circle cx="75" cy="216" r="6" fill="#e2523f"/><path d="M62,241v28M62,248q-14,4 -20,17M62,248q14,4 20,17M62,256q-7,5 -9,15M62,256q7,5 9,15" stroke="#c99a6b" stroke-width="2" fill="none" stroke-linecap="round"/>${flecha(20, baja ? 190 : 205)}${flecha(20, baja ? 210 : 225)}${flecha(104, baja ? 190 : 205)}${flecha(104, baja ? 210 : 225)}
      <text x="128" y="198" class="g">Savia ${R.savia}</text><text x="128" y="217" class="c">Criterio 4D: hipótesis, no medición</text><text x="128" y="246" class="g">${esc(May(L.fase.split(",")[0]))}</text><text x="128" y="265" class="c">${L.iluminada} % iluminada</text></svg>`;
  }
  /* ---- Tendencia: 30 días hacia atrás (medido en estación; si no hay, modelado) y 7 hacia adelante (pronóstico) ----
     Cada variable se calcula IGUAL a ambos lados de «hoy», para que el cambio de fuente no parezca un cambio del clima.
     - DPV a la hora de más calor: saturación a la máxima, menos el vapor medio del día. Contra una estación de la V Región (dic-2026, 1 a 7 días antes):
       diferencia media de −0,3 a +0,1 kPa, error medio 0,4 a 0,7.
     - ET0: lo pasado es la que publica la red. Lo pronosticado es Penman-Monteith FAO-56 con la nubosidad de MET Norway, la mínima media medida en los últimos
       10 días (la pronosticada sale 5 °C alta) y viento de 0,5 m/s, que no es viento medido: compensa otros errores y se
       ajustó con esa misma estación. Error medio 0,5 a 0,9 mm; el peor, 2,6. Provisional (14 días, un lugar): no sirve para decidir riego. */
  const es = (T) => 0.6108 * Math.exp(17.27 * T / (T + 237.3)), prom = (v) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);
  const masDias = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
  const dpvMax = (tx, ea) => Math.max(0, es(tx) - ea);
  function radExtra(lat, dia) { // FAO-56, ec. 21 a 25 (MJ/m²)
    const J = Math.round((Date.parse(dia) - Date.parse(dia.slice(0, 4) + "-01-01")) / 864e5) + 1, F = lat * Math.PI / 180, dr = 1 + 0.033 * Math.cos(2 * Math.PI * J / 365), de = 0.409 * Math.sin(2 * Math.PI * J / 365 - 1.39), ws = Math.acos(Math.max(-1, Math.min(1, -Math.tan(F) * Math.tan(de))));
    return 24 * 60 / Math.PI * 0.082 * dr * (ws * Math.sin(F) * Math.sin(de) + Math.cos(F) * Math.cos(de) * Math.sin(ws));
  }
  function et0(tx, tn, ea, nubes, lat, alt, dia) {
    const ra = radExtra(lat, dia), rso = (0.75 + 2e-5 * alt) * ra, fr = prom(nubes.map((c) => 1 - 0.75 * (c / 100) ** 3.4)), u = 0.5, tm = (tx + tn) / 2;
    const rn = 0.77 * rso * fr - 4.903e-9 * ((tx + 273.16) ** 4 + (tn + 273.16) ** 4) / 2 * (0.34 - 0.14 * Math.sqrt(ea)) * (1.35 * Math.max(0.3, Math.min(1, fr)) - 0.35);
    const g = 0.000665 * 101.3 * ((293 - 0.0065 * alt) / 293) ** 5.26, D = 4098 * es(tm) / (tm + 237.3) ** 2;
    return Math.max(0, (0.408 * D * rn + g * 900 / (tm + 273) * u * Math.max(0, (es(tx) + es(tn)) / 2 - ea)) / (D + g * (1 + 0.34 * u)));
  }
  const ATRAS = 30, ADELANTE = 7;
  function serie(diario, c, p, ahora = Date.now(), etProbada = true) {
    const hoy = diaLocal(ahora), out = [], de = (diario || {}), tnRec = [];
    for (let i = -ATRAS; i < 0; i++) {
      const dia = masDias(hoy, i), v = de[dia] || [], [tx, tn, hr, et] = [0, 1, 2, 3].map((j) => (esNum(v[j]) ? v[j] : null));
      if (i >= -10 && tn !== null) tnRec.push(tn);
      out.push({ dia, i, tipo: "pasado", temp: tx, dpv: tx !== null && tn !== null && hr !== null ? dpvMax(tx, (es(tx) + es(tn)) / 2 * hr / 100) : null, et0: et });
    }
    const conEt = etProbada && out.some((x) => x.et0 !== null) && tnRec.length >= 5, g = new Map();
    for (const h of (c && c.horas) || []) { const d = diaLocal(h.t); if (d >= hoy && h.T !== null) { if (!g.has(d)) g.set(d, []); g.get(d).push({ ...h, h: horaLocal(h.t) }); } }
    for (let i = 0; i <= ADELANTE; i++) {
      const dia = masDias(hoy, i), hs = g.get(dia) || [], o = { dia, i, tipo: "pronostico", temp: null, dpv: null, et0: null };
      if (hs.some((h) => h.h >= 13 && h.h <= 17) && hs[0].h <= 12) { // si ya pasó la mañana, lo que queda del día no es el día
        o.temp = Math.max(...hs.map((h) => h.T)); const conH = hs.filter((h) => h.H !== null), luz = hs.filter((h) => esNum(h.n) && h.h >= 8 && h.h <= 19);
        if (conH.length === hs.length) { const ea = prom(hs.map((h) => es(h.T) * h.H / 100)); o.dpv = dpvMax(o.temp, ea);
          if (conEt && luz.length && i > 0 && p) o.et0 = et0(o.temp, prom(tnRec), ea, luz.map((h) => h.n), p.lat, esNum(c.altitud) ? c.altitud : 0, dia); }
      }
      out.push(o);
    }
    return out;
  }
  const VARS = { temp: { b: "Calor", t: "Temperatura máxima", u: "°C", d: 1, min: 2 }, dpv: { b: "Aire seco", t: "Sequedad del aire (DPV) a la hora de más calor", u: "kPa", d: 1, min: 0.3 }, et0: { b: "Agua", t: "Demanda de agua del aire (ET0)", u: "mm al día", d: 1, min: 0.4 } };
  function frase(S, v) { // 10 días contra los 10 anteriores; con menos de 7 datos en un grupo no se afirma nada
    const V = VARS[v], g = (a, b) => S.filter((x) => x.tipo === "pasado" && x.i >= a && x.i <= b && x[v] !== null).map((x) => x[v]), A = g(-20, -11), B = g(-10, -1);
    if (A.length < 7 || B.length < 7) return "No hay días suficientes para decir si sube o baja.";
    const a = prom(A), b = prom(B), d = b - a;
    return `${d > V.min ? "Viene subiendo" : d < -V.min ? "Viene bajando" : "Se mantiene"}: ${f(b, V.d)} en los últimos 10 días; antes, ${f(a, V.d)}.`;
  }
  function tendenciaSvg(S, v, sel, lejos) {
    const V = VARS[v], xs = S.map((x) => x[v]).filter((x) => x !== null), W = 344, H = 196, x0 = 30, x1 = 336, y0 = 164, y1 = 22; if (!xs.length) return "";
    const paso = v === "temp" ? 5 : v === "dpv" ? 1 : 2, lo = v === "temp" ? Math.floor((Math.min(...xs) - 1) / paso) * paso : 0, hi = Math.max(lo + 2 * paso, Math.ceil((Math.max(...xs) + 0.1) / paso) * paso);
    const X = (i) => x0 + (x1 - x0) * (i + ATRAS) / (ATRAS + ADELANTE), Y = (n) => y0 - (y0 - y1) * (n - lo) / (hi - lo), lineas = [];
    for (const tipo of ["pasado", "pronostico"]) { let t = []; const cierra = () => { if (t.length) lineas.push([tipo, t]); t = []; }; for (const x of S) if (x.tipo === tipo) x[v] === null ? cierra() : t.push(x); cierra(); } // un día sin dato corta la línea
    const eje = []; for (let n = lo; n <= hi + 1e-9; n += paso) eje.push(n);
    const s = S.find((x) => x.dia === sel && x[v] !== null), dd = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("es-CL", { timeZone: "UTC", day: "numeric", month: "short" });
    return `<svg class="tend${lejos ? " lejos" : ""}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(`${V.t}: 30 días pasados y 7 pronosticados. ${frase(S, v)}`)}">
      <rect x="${X(0).toFixed(1)}" y="${y1}" width="${(x1 - X(0)).toFixed(1)}" height="${y0 - y1}" class="fut"/>
      ${eje.map((n) => `<line x1="${x0}" x2="${x1}" y1="${Y(n).toFixed(1)}" y2="${Y(n).toFixed(1)}" class="rej"/><text x="${x0 - 5}" y="${(Y(n) + 4).toFixed(1)}" text-anchor="end">${f(n)}</text>`).join("")}
      ${v === "temp" && lo < 30 && hi > 30 ? `<line x1="${x0}" x2="${x1}" y1="${Y(30).toFixed(1)}" y2="${Y(30).toFixed(1)}" class="umb"/>` : ""}
      <line x1="${X(0).toFixed(1)}" x2="${X(0).toFixed(1)}" y1="${y1 - 6}" y2="${y0}" class="hoy"/><text x="${X(0).toFixed(1)}" y="11" text-anchor="middle" class="n">hoy</text>
      ${lineas.map(([tipo, t]) => (t.length > 1 ? `<path data-t="${tipo}" d="M${t.map((x) => `${X(x.i).toFixed(1)},${Y(x[v]).toFixed(1)}`).join("L")}" class="${tipo}"/>` : `<circle data-t="${tipo}" cx="${X(t[0].i).toFixed(1)}" cy="${Y(t[0][v]).toFixed(1)}" r="2.5" class="${tipo} solo"/>`)).join("")}
      ${v === "temp" ? S.filter((x) => x.temp !== null && x.temp >= 30).map((x) => `<circle data-calor="${x.dia}" cx="${X(x.i).toFixed(1)}" cy="${Y(x.temp).toFixed(1)}" r="4" class="cal${x.tipo === "pronostico" ? " fu" : ""}"/>`).join("") : ""}
      ${s ? `<line x1="${X(s.i).toFixed(1)}" x2="${X(s.i).toFixed(1)}" y1="${y1}" y2="${y0}" class="sel"/><circle cx="${X(s.i).toFixed(1)}" cy="${Y(s[v]).toFixed(1)}" r="5.5" class="selp"/>` : ""}
      ${[-30, -20, -10, 7].map((i) => `<text x="${X(i).toFixed(1)}" y="${y0 + 16}" text-anchor="${i === -30 ? "start" : i === 7 ? "end" : "middle"}">${esc(dd(masDias(S[ATRAS].dia, i)))}</text>`).join("")}
      <text x="${((x0 + X(0)) / 2).toFixed(1)}" y="${H - 2}" text-anchor="middle" class="n">lo que pasó</text><text x="${x1}" y="${H - 2}" text-anchor="end" class="n">lo que viene</text></svg>`;
  }
  /* Orientación de riego: las reglas están en orientacion.js; aquí solo se arma con lo que ya hay en el teléfono. */
  function orientacionHtml(x, ahora = Date.now()) {
    const { a, c, p, predio } = x, O = window.FPOrientacion; if (!O || !p || predio.id === "otro") return "";
    const dias = a && a.diario && a.diario.dias, e = dias && (a.estaciones || []).find((y) => (y.variables || []).includes("ET0")), S = serie(dias, c, p, ahora, !!a && a.et0_pronostico === true), hoy = diaLocal(ahora);
    const o = O.orientar({ et0: S.map((s) => ({ i: s.i, v: s.et0 })), dpv: S.filter((s) => s.i < 0).map((s) => ({ i: s.i, v: s.dpv })), rad: S.filter((s) => s.i < 0).map((s) => ({ i: s.i, v: dias && dias[s.dia] ? dias[s.dia][4] : null })),
      lejos: !!e && (e.nivel === "lejos" || e.km > 15), sinEstacion: !e, conjuntos: window.FPSuelo && FPSuelo.medidos ? FPSuelo.medidos(predio.id) : [], ahora }), D = o.demanda, L = O.LIM;
    const pct = (n) => `${Math.round(n) > 0 ? "+" : Math.round(n) < 0 ? "−" : ""}${f(Math.abs(Math.round(n)))} %`, con = o.puntos.filter((q) => !q.falta && q.titulos.length), sin = o.puntos.filter((q) => q.falta), uno = o.confirmado;
    const resp = [o.rad && `radiación ${pct(o.rad.pct)}`, o.dpv && `sequedad del aire (DPV) de ${f(o.dpv.antes, 1)} a ${f(o.dpv.ahora, 1)} kPa`].filter(Boolean), nota = (t) => `<p class="note">${t}</p>`;
    return `<h4>Orientación de riego</h4><p class="titular" data-c="titular">${o.signo > 0 ? "↑ " : o.signo < 0 ? "↓ " : ""}${esc(o.titulo)}</p><div data-c="breve">` +
      (D.falta ? "" : `<p class="motivo"><b>${pct(D.pct)}</b> demanda evaporativa exterior, en 10 días</p>`) + (o.humedad ? `<p>Humedad, en puntos: ${esc(o.humedad)}</p>` : "") +
      (uno ? "" : con.map((q) => `<p data-c="punto">${esc(q.lugar)}: ${esc(q.titulos[0])}</p>`).join("")) +
      `<p><b>Acción:</b> ${esc(o.accion)}.</p><p><b>Confirmar:</b> ${esc(o.confirmar)}.</p>` + o.avisos.map((t) => `<p class="warn" data-c="aviso">${esc(t)}.</p>`).join("") + "</div>" +
      `<details class="more" data-d="reglas"><summary>Fundamentos y metodología</summary>` +
        (D.falta ? "" : nota(`<b>Demanda (ET0):</b> ${f(D.ahora, 1)} mm al día en los últimos 10 días, contra ${f(D.antes, 1)} en los 10 anteriores.${resp.length ? ` En el mismo período: ${esc(resp.join("; "))}.` : ""}`)) + (o.texto ? nota(esc(o.texto)) : "") +
        (o.pron ? nota(`Próximos 3 días: ET0 estimada de ${f(o.pron.v, 1)} mm al día, ${o.pron.dice}. Puede errar 1 mm o más.`) : "") +
        con.map((q) => nota(`<b>${esc(q.lugar)}</b>, medido por FitoPocket, ${esc(q.detalle)}.${uno ? "" : ` Acción: ${esc(q.hacer[0])}. Confirmar: ${esc(q.hacer[1])}.`}`)).join("") +
        (o.falta ? `<p class="note" data-c="falta-suelo">${esc(o.falta)}</p>` : "") + (con.length && sin.length ? nota(`Sin comparar: ${sin.map((q) => `${esc(q.lugar)}, ${esc(q.falta)}`).join("; ")}.`) : "") + `
        <p class="note"><b>Es una orientación.</b> «No se detectó avance» no vale si 20 y 30 cm ya estaban muy húmedos antes del pulso. «Evaluar aumento» o «Evaluar reducción» aparece solo cuando la humedad del suelo va en el mismo sentido que la demanda.</p>
        <p class="note"><b>Límites provisorios: la sonda se probó en bolsa, no en terreno.</b> La demanda sube o baja si la ET0 cambia ${L.et0} % o más. En humedad, menos de ${L.duda} puntos no se distingue del error de la sonda, de ${L.duda} a menos de ${L.cambio} es dudoso y ${L.cambio} o más es un posible cambio.</p>
        <p class="note"><b>Entre días:</b> el mismo punto y profundidad, con hasta ${L.anterior} días entre medio y un tiempo parecido desde que terminó el riego (${L.cerca} minutos de diferencia dentro de las primeras 12 horas; 2 horas después). <b>Antes y después de un pulso:</b> desde ${L.espera} minutos después de terminar, y puede ser en un hoyo vecino (P1 antes, P1D después y P1D2 si se repite). <b>Entre riegos:</b> desde 2 horas después de terminar.</p>
        <p class="note">La hora de riego anotada en Medir se toma como la de <b>término</b>. La última medición vale hasta ${L.reciente} días. Las lecturas en bolsa no cuentan.</p>
        <p class="note"><b>No dice cuánto regar.</b> La ET0 se mide afuera: indica demanda, no el consumo del cultivo dentro del invernadero. Si la humedad es la adecuada depende de la textura, que se revisa en Suelo.</p>
        <p class="note"><b>Sales: pendiente.</b> El cálculo de sales del equipo tiene un error conocido, y la CE que lee la sonda baja sola cuando el suelo se seca. Hasta corregirlo no se usa para orientar.</p></details>`;
  }
  function tendenciaHtml(x, v, sel) {
    const { a, c, p, m } = x, medido = !!(a && a.diario), S = serie(medido ? a.diario.dias : m && m.diario, c, p, Date.now(), medido && a.et0_pronostico === true), hay = (n) => S.some((y) => y.tipo === "pasado" && y[n] !== null);
    if (!S.some((y) => y.temp !== null)) return "";
    if (!hay(v) && v === "et0") v = "temp";
    const V = VARS[v], e = medido && (a.estaciones || []).find((y) => (y.variables || []).includes(v === "et0" ? "ET0" : "temperatura")), s = S.find((y) => y.dia === sel && y[v] !== null);
    const ult = S.filter((y) => y.tipo === "pasado" && y[v] !== null).pop(), huecos = S.filter((y) => y.tipo === "pasado" && y[v] === null).length, atraso = ult ? -1 - ult.i : 0, lejos = e && (e.nivel === "lejos" || e.km > 15);
    const de = e ? `Medido en la estación ${esc(e.nombre)}, a ${f(e.km, 1)} km${lejos ? `${esNum(e.desnivel_m) && Math.abs(e.desnivel_m) >= 100 ? ` y ${f(Math.abs(e.desnivel_m))} m más ${e.desnivel_m < 0 ? "abajo" : "arriba"}` : ""}. <b>Está lejos: solo orienta, y no se compara con el pronóstico</b>` : ""}.${e.nivel === "sin comprobar" ? " Desnivel con el predio sin comprobar." : ""}` : hay(v) ? "<b>Lo pasado no está medido:</b> es un modelo de NASA para un cuadro de unos 50 km, que suele suavizar el calor. Solo orienta." : x.cargandoM ? "Buscando lo pasado…" : `Falta lo pasado: ${esc(x.errorM || "todavía no hay datos")}.`;
    return `<h4>Cómo viene el clima</h4><div class="row vars" role="group" aria-label="Qué mostrar">${Object.entries(VARS).filter(([n]) => n !== "et0" || hay("et0")).map(([n, y]) => `<button class="b" data-v="${n}" aria-pressed="${n === v}">${y.b}</button>`).join("")}</div>
      <p><b>${esc(V.t)}, ${V.u}.</b> ${hay(v) ? esc(frase(S, v)) : ""}</p>${tendenciaSvg(S, v, sel, lejos)}
      <p class="note" data-c="dia" role="status">${s ? `<b>${esc(May(diaTxt(s.dia)))}: ${f(s[v], V.d)} ${V.u}</b>, ${s.tipo === "pronostico" ? "pronosticado" : medido ? "medido" : "modelado"}.` : "Toca el gráfico para ver un día."}</p>
      ${lejos ? '<p class="warn">Estación lejana: solo referencia.</p>' : !e && hay(v) ? '<p class="warn">Lo pasado es un modelo, no una medición.</p>' : ""}${medido && atraso > 3 ? `<p class="warn">Medido solo hasta el ${esc(diaTxt(ult.dia))}.</p>` : ""}
      <details class="more" data-d="metodo"${x.met ? " open" : ""}><summary>Fundamentos y metodología</summary>
      <p class="note">${v === "temp" ? '<span class="punto"></span> 30 °C o más. ' : ""}Línea ${lejos ? "gris" : "continua"}: lo que pasó${lejos ? " en otro lugar" : ""}. Punteada: pronóstico${v === "et0" && S.some((y) => y.tipo === "pronostico" && y.et0 !== null) ? " estimado, puede errar 1 mm o más; desde el cuarto día es solo tendencia" : ""}. ${v === "et0" ? `${S.some((y) => y.tipo === "pronostico" && y.et0 !== null) ? "" : "Sin pronóstico de ET0: todavía no está probado aquí. "}No es cuánto regar. ` : ""}${de}${ult && atraso > 0 ? ` Llega hasta el ${esc(diaTxt(ult.dia))}.` : ""}${ult && huecos > atraso ? ` Faltan ${huecos - atraso} días: quedan como hueco.` : ""}</p></details>`;
  }
  const tag = (t, c = "st0") => `<span class="st ${c}">${esc(t)}</span>`;
  const May = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  function filaDia(d, hoy) {
    const q = d.tipo === "hora" ? `a las ${d.hora} h` : d.tipo === "resto" ? `máxima desde las ${d.desde} h` : `máxima, ${d.hora} h`;
    return `<tr data-dia="${d.dia}" data-tipo="${d.tipo}"><th scope="row">${d.dia === hoy ? "Hoy" : esc(May(diaTxt(d.dia)))}</th><td><b>${f(d.T)}°</b><small>${q}</small></td><td>${f(d.H)}${esNum(d.H) ? " %" : ""}</td><td>${f(d.dpv, 1)}</td></tr>`;
  }
  const cabDia = '<thead><tr><th scope="col">Día</th><th scope="col">Temp. (°C)</th><th scope="col">Hum.</th><th scope="col">DPV (kPa)</th></tr></thead>';
  const tabla = (cuerpo, cab) => `<table class="tabla-cl${cab === cabDia ? " dias" : ""}">${cab}<tbody>${cuerpo}</tbody></table>`;
  const media = (nombre, xs, campo, d) => (xs.some((x) => esNum(campo(x))) ? `<tr><th scope="row">${nombre}</th>${xs.map((x) => `<td>${f(campo(x), d)}</td>`).join("")}</tr>` : "");
  const rango = (a, b) => { const c = (d) => { const s = String(d); const x = /^\d{8}$/.test(s) ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6)}` : s; return new Date(x + "T12:00:00Z").toLocaleDateString("es-CL", { timeZone: "UTC", day: "numeric", month: "short" }); }; return `${esc(c(a))} a ${esc(c(b))}`; };
  function observadoHtml(a) {
    if (!a || !(a.periodos || []).length) return '<p class="note">Sin mediciones de estaciones cargadas para este predio.</p>';
    const xs = a.periodos, ult = xs.map((x) => String(x.hasta)).sort().pop(), viejo = Math.round((Date.parse(diaLocal(Date.now())) - Date.parse(ult)) / 864e5), dc = a.dias_calor || {}, peor = dc.peor || {}, est = (a.estaciones || []).filter((e) => Array.isArray(e.variables) && e.variables.length); // una estación sin variables usadas no se cita
    return `<div data-c="observado"><p class="note">${tag("medido en estación", "st1")} Hasta el ${esc(diaTxt(ult))}${viejo > 3 ? ` (<b>hace ${viejo} días</b>)` : ""}. Promedios por día.${est[0] && est[0].nivel === "lejos" ? " <b>Estación lejana: en el predio la mínima y la humedad pueden ser bastante distintas.</b>" : ""}</p>` +
      tabla(media("Máxima (°C)", xs, (x) => x.tmax_media, 1) + media("Mínima (°C)", xs, (x) => x.tmin_media, 1) + media("Humedad (%)", xs, (x) => x.hr_media) + media("Radiación (MJ/m²)", xs, (x) => x.rad_mj, 1) + media("DPV 10–18 h (kPa), calculado", xs, (x) => x.dpv_10_18, 1) + media("ET0 (mm), calculada por la red", xs, (x) => x.et0_mm, 1),
        `<thead><tr><th scope="col">Exterior</th>${xs.map((x) => `<th scope="col">${rango(x.desde, x.hasta)}</th>`).join("")}</tr></thead>`) +
      (Array.isArray(dc.fechas) ? `<p class="note">Días de ${f(dc.umbral)} °C o más${dc.desde ? ` desde el ${esc(diaTxt(dc.desde))}` : ""}: <b>${dc.fechas.length}</b>${peor.fecha ? `; el más exigente, ${esc(diaTxt(peor.fecha))}: hasta ${f(peor.tmax, 1)} °C, humedad mínima ${f(peor.hr)} % y DPV hasta ${f(peor.dpv, 1)} kPa` : ""}.</p>` : "") +
      (est.length ? `<p class="note">${est.map((e) => `<b>${esc(e.nombre || e.codigo)}</b>${esNum(e.km) ? `, a ${f(e.km, 1)} km` : ""}: ${esc(e.variables.join(", "))}`).join(" · ")}.</p>` : "") +
      ((a.limites || []).length ? `<details class="more" data-d="limites"><summary>Límites de estas mediciones</summary>${a.limites.map((x) => `<p class="note">${esc(x)}</p>`).join("")}</details>` : "") + "</div>";
  }
  const modeladoHtml = (m) => tabla(media("Máxima (°C)", m.tramos, (x) => x.tmax.m, 1) + media("Mínima (°C)", m.tramos, (x) => x.tmin.m, 1) + media("Humedad (%)", m.tramos, (x) => x.hr.m) + media("Radiación (MJ/m²)", m.tramos, (x) => x.rad.m, 1),
      `<thead><tr><th scope="col">Exterior</th>${m.tramos.map((x) => `<th scope="col">${rango(x.desde, x.hasta)}</th>`).join("")}</tr></thead>`) +
    `<p class="note">${tag("modelo", "st0")} NASA POWER, cuadros de unos 50 km (radiación, unos 100 km): solo orienta, y suele suavizar el calor. Con dato en el último tramo: temperatura ${m.tramos[m.tramos.length - 1].tmax.n} de ${m.tramos[m.tramos.length - 1].dias} días, radiación ${m.tramos[m.tramos.length - 1].rad.n}. Consultado ${esc(cuando(m.en))}.</p>`;

  function pintar(el, x) {
    const { predio, p, c, a, error, cargando } = x, hoy = diaLocal(Date.now()), abiertos = [...el.querySelectorAll("details[open][data-d]")].map((d) => d.dataset.d);
    const dias = c ? porDia(c.horas) : [], act = c && c.horas.filter((h) => Math.abs(Date.parse(h.t) - Date.now()) <= 36e5).sort((m, n) => Math.abs(Date.parse(m.t) - Date.now()) - Math.abs(Date.parse(n.t) - Date.now()))[0];
    const L = luna(), R = distancia(), lluvia = dias.slice(0, 3).filter((d) => d.lluvia >= 0.1), sinDato = dias.slice(0, 3).some((d) => d.lluvia === null), sesgo = a && a.sesgo_pronostico && a.sesgo_pronostico.texto;
    const viejo = c && Date.now() >= c.expira;
    const ubic = `<div class="row"><button class="b" data-c="gps">Usar el GPS de aquí</button></div><p class="note">Úsalo solo si estás en el predio.</p>
      <form data-c="manual" class="row" onsubmit="return false"><input type="text" name="lat" placeholder="Latitud, ej.: −33,45" aria-label="Latitud"><input type="text" name="lon" placeholder="Longitud, ej.: −70,66" aria-label="Longitud"><button class="b">Usar estas coordenadas</button></form>
      <label class="b">Cargar archivo de clima<input type="file" data-c="archivo" accept=".json,application/json"></label>`;
    el.innerHTML = `<div class="clima"><h3>Clima exterior · ${esc(predio.nombre)}</h3>
      <p class="note">Adentro del invernadero: sin medición.</p><section data-c="orientacion">${orientacionHtml(x)}</section>` +
      (!p ? `<p data-c="sin-punto"><b>Falta saber dónde está este predio.</b> No tiene coordenada en la ficha ni capturas suficientes con GPS.</p>${ubic}` :
        (error ? `<p class="err" data-c="error">MET Norway ${esc(error)}.${c ? " Se muestra la última consulta." : " Todavía no hay una consulta guardada de este predio."}</p>` : "") +
        (cargando && !c ? '<p class="note">Consultando el pronóstico…</p>' : "") +
        (c ? `<p>${tag("pronóstico")} <span class="note" data-c="fecha">${viejo ? "<b>Guardado</b>: consultado" : "Consultado"} ${esc(cuando(c.en))}${cargando ? " · actualizando…" : ""}</span></p>` +
          (dias.length ? (act ? `<p data-c="ahora">Cerca de las ${horaLocal(act.t)} h: <b>${f(act.T)} °C</b>, humedad ${f(act.H)} %, DPV ${f(dpv(act.T, act.H), 1)} kPa.</p>` : "") + tabla(dias.slice(0, 3).map((d) => filaDia(d, hoy)).join(""), cabDia) +
            `<p class="note">${lluvia.length ? "Lluvia: " + lluvia.map((d) => `${d.dia === hoy ? "hoy" : esc(diaTxt(d.dia))} ${f(d.lluvia, 1)} mm`).join(", ") + "." : sinDato ? "Lluvia: sin dato completo." : "Sin lluvia en estos días."}</p>` : '<p class="err">Lo guardado ya venció: no cubre el día de hoy. Hace falta señal para actualizarlo.</p>') +
          (sesgo ? `<p class="warn" data-c="sesgo">${esc(sesgo)}</p>` : "") : "")) +
      (p || (a && a.diario) ? '<section data-c="tendencia"></section>' : "") +
      (L && R ? lunaSvg(L, R) : "") + (L && R ? '<details class="more" data-d="luna"><summary>Fechas de la Luna</summary>' : "") + `<p data-c="luna">${L ? `🌙 ${esc(May(diaTxt(hoy)))}. ${esc(May(L.fase))}.${L.principal ? "" : ` ${esc(May(L.proxima))}: ${esc(cuando(L.proxima_en))}.`}` : "🌙 Fase lunar no disponible para esta fecha."}${R ? ` Punto ${esc(R.proximo)}: ${esc(cuando(R.proximo_en))}, ${f(R.proximo_km)} km; ahí la savia pasa a ${R.acerca ? "descendente" : "ascendente"}.` : ""}</p>` + (L && R ? "</details>" : "") +
      (p ? `<div class="row"><button class="b" data-c="actualizar">Actualizar</button></div><p class="note" data-c="msg" role="status"></p>` : '<p class="note" data-c="msg" role="status"></p>') +
      (p && dias.length > 3 ? `<details class="more" data-d="dias"><summary>Días siguientes</summary>${tabla(dias.slice(3).map((d) => filaDia(d, hoy)).join(""), cabDia)}<p class="note">Es la temperatura de la hora indicada, no la máxima del día: el pronóstico lejano viene cada 6 horas.</p></details>` : "") +
      (p || a ? `<details class="more" data-d="recientes"><summary>Últimas semanas</summary>${observadoHtml(a)}${p ? `<div data-c="modelo"><button class="b" data-c="ver-modelo">Ver también el clima modelado (con señal)</button></div>` : ""}<p class="note">Sirve para comparar períodos. No es una indicación de riego: afuera y adentro la demanda es distinta.</p></details>` : "") +
      (p ? `<details class="more" data-d="donde"><summary>Ubicación, fuentes y método</summary><p class="note" data-c="ubicacion">Punto usado: ${f(p.lat, 4)}, ${f(p.lon, 4)}. ${esc(May(p.texto))}.${c && esNum(c.altitud) ? ` Altitud que usa el pronóstico: ${f(c.altitud)} m.` : ""}</p>${ubic}
        <p class="note">Pronóstico: <a href="https://api.met.no" target="_blank" rel="noopener">MET Norway</a> (CC BY 4.0), modelo global de unos 9 km, sin corrección local. En pruebas de FitoClima en la V Región erró en promedio 1,3 a 1,6 °C hasta 3 días, y más en días de calor. DPV: es la «sed» del aire; más alto, más agua pide la planta. Calculado con la temperatura y la humedad de esa misma hora. ET0 pronosticada: calculada por FitoPulso con ese pronóstico (Penman-Monteith FAO-56), provisional. Luna: fase, fechas y distancia calculadas (centro a centro); savia según el modelo 4D de FitoPulso, sin comprobar en ensayo. En el dibujo, la Tierra y la Luna no están a escala; la regla de distancia sí. ${c && c.emitido ? ` Pronóstico emitido ${esc(cuando(c.emitido))}.` : ""}${a && a.fuentes ? " Estaciones: " + esc([...new Set([].concat(a.fuentes).map((x) => (x && x.nombre) || x))].join("; ")) + "." : ""}</p></details>` : "") + "</div>";
    for (const d of el.querySelectorAll("details[data-d]")) if (abiertos.includes(d.dataset.d)) d.open = true;
    pintarTendencia(el, x);
  }
  function pintarTendencia(el, x) {
    const z = el.querySelector('[data-c="tendencia"]'); if (!z) return;
    z.innerHTML = tendenciaHtml(x, x.v || "temp", x.sel);
    for (const b of z.querySelectorAll("[data-v]")) b.onclick = () => { x.v = b.dataset.v; pintarTendencia(el, x); z.querySelector(`[data-v="${x.v}"]`).focus(); };
    const m = z.querySelector("details"); if (m) m.ontoggle = () => { x.met = m.open; };
    const g = z.querySelector("svg.tend"); if (g) g.onclick = (e) => { const r = g.getBoundingClientRect(), i = Math.round(((e.clientX - r.left) / r.width * 344 - 30) / 306 * (ATRAS + ADELANTE)) - ATRAS; x.sel = masDias(diaLocal(Date.now()), Math.max(-ATRAS, Math.min(ADELANTE, i))); pintarTendencia(el, x); };
  }

  const turnos = new WeakMap(); // si se cambia de predio mientras se consulta, la respuesta tardía no se pinta
  async function mostrar(el, predio) {
    const turno = {}; turnos.set(el, turno); const vigente = () => turnos.get(el) === turno;
    if (!predio || !predio.id || predio.id === "varios") { el.dataset.predio = ""; el.innerHTML = '<p class="note">Elige un predio para ver su clima.</p>'; return; }
    const id = predio.id; if (el.dataset.predio !== id) { el.dataset.predio = id; el.innerHTML = '<p class="note">Consultando…</p>'; } // nunca queda a la vista el clima del predio anterior
    const p = await punto(id); if (!vigente()) return;
    const x = { predio, p, a: leer("archivo", id), c: null, m: null, error: "", cargando: false }, g = leer("pron", id); if (p && g && mismo(g.punto, p)) x.c = g;
    const pinta = () => { pintar(el, x); eventos(); };
    const msg = (t) => { const m = el.querySelector('[data-c="msg"]'); if (m) m.textContent = t; };
    const usar = (q) => { guardar("punto", id, { ...q, en: new Date().toISOString() }); mostrar(el, predio); };
    async function traer() {
      x.cargando = true; pinta();
      try { x.c = await pronostico(id, p); x.error = ""; } catch (e) { x.error = e.message; }
      x.cargando = false; if (vigente()) pinta();
    }
    function eventos() {
      const q = (c) => el.querySelector(`[data-c="${c}"]`);
      if (q("actualizar")) q("actualizar").onclick = async () => { if (x.cargando) return; if (x.c && !x.error && Date.now() < x.c.expira) { msg(`Ya tienes el último. Habrá uno nuevo desde ${cuando(x.c.expira)}.`); return; } await traer(); };
      if (q("gps")) q("gps").onclick = () => {
        if (!navigator.geolocation) { msg("Este navegador no da la ubicación."); return; } msg("Buscando el GPS…");
        navigator.geolocation.getCurrentPosition((g) => { if (!vigente()) return;
          const n = { lat: +g.coords.latitude.toFixed(5), lon: +g.coords.longitude.toFixed(5) }; if (!enChile(n)) { msg("El GPS da un punto fuera de Chile; no se usó."); return; }
          const d = p ? km(p, n) : 0; if (d > 20 && !q("gps").dataset.si) { q("gps").dataset.si = "1"; q("gps").textContent = "Sí, usar este punto"; msg(`Estás a unos ${f(d)} km del punto de este predio. Si de verdad estás en el predio, toca de nuevo.`); return; }
          usar({ ...n, modo: "gps", texto: `GPS del teléfono (±${Math.round(g.coords.accuracy)} m), tomado ${cuando(g.timestamp)}, sin confirmar` });
        }, (e) => msg(e.code === 1 ? "El permiso de ubicación está denegado. Puedes escribir las coordenadas." : "El GPS todavía no tiene posición. Intenta de nuevo al aire libre."), { enableHighAccuracy: true, timeout: 30000, maximumAge: 60000 });
      };
      if (q("manual")) q("manual").onsubmit = (e) => { e.preventDefault(); const v = (n) => { const s = q("manual").elements[n].value.trim().replace(/[−–]/g, "-").replace(",", "."); return s ? Number(s) : NaN; }, n = { lat: v("lat"), lon: v("lon") };
        if (!enChile(n)) { msg("Esas coordenadas no están en Chile. Revisa el signo menos."); return; } usar({ ...n, modo: "manual", texto: "escrita a mano, sin confirmar" }); };
      if (q("archivo")) q("archivo").onchange = async (e) => { const a = e.target.files[0]; if (!a) return; try { const ids = cargarArchivo(await a.text()); if (!ids.includes(id)) { msg(`Archivo cargado, pero no trae datos de ${predio.nombre}.`); return; } await mostrar(el, predio); const m = el.querySelector('[data-c="msg"]'); if (m) m.textContent = "Archivo de clima cargado."; } catch (err) { msg(err.message); } };
      if (q("ver-modelo")) q("ver-modelo").onclick = async () => { const d = q("modelo"); d.innerHTML = '<p class="note">Consultando…</p>'; try { const m = await modelado(id, p); if (d.isConnected) d.innerHTML = modeladoHtml(m); } catch (e) { const v = leer("modelo", id); if (d.isConnected) d.innerHTML = `<p class="err">NASA POWER ${esc(e.message)}.</p>` + (v && mismo(v.punto, p) ? modeladoHtml(v) : ""); } };
    }
    /* Sin estación cargada, lo pasado sale solo del modelo: así un predio nuevo tiene su gráfico desde el primer día. */
    async function pasado() {
      const v = leer("modelo", id); if (v && mismo(v.punto, p)) x.m = v; x.cargandoM = true; pinta();
      try { x.m = await modelado(id, p); x.errorM = ""; } catch (e) { x.errorM = `NASA POWER ${e.message}`; }
      x.cargandoM = false; if (vigente()) pintarTendencia(el, x);
    }
    pinta(); await Promise.all([p && !(x.c && Date.now() < x.c.expira) ? traer() : null, p && !(x.a && x.a.diario) ? pasado() : null]);
  }

  /* Al elegir un predio que ya tiene punto elegido, archivo o una consulta anterior, el pronóstico se renueva solo para tenerlo sin señal. */
  let espera = null;
  document.addEventListener("fp:sel", (e) => { clearTimeout(espera); const id = (e.detail || {}).predio; if (!id || id === "varios") return;
    espera = setTimeout(async () => { if (!navigator.onLine || !(leer("punto", id) || leer("archivo", id) || leer("pron", id))) return;
      const p = await punto(id); if (!p) return; const q = `${k("pron", id)}|${p.lat.toFixed(4)},${p.lon.toFixed(4)}`; if (Date.now() - (falló.get(q) || 0) < 3e5) return;
      pronostico(id, p).catch(() => {}); }, 1500); });

  /* Acceso desde la captura: se abre encima y al cerrar todo sigue igual (no cambia de página ni toca lo pendiente). */
  const dlg = document.getElementById("dlgClima"), btn = document.getElementById("clima");
  if (dlg && btn) {
    btn.onclick = () => { const s = document.getElementById("predio"), o = s.selectedOptions[0]; dlg.showModal(); dlg.scrollTop = 0; mostrar(document.getElementById("climaIn"), s.value ? { id: s.value, nombre: s.value === "otro" ? "donde estás" : o.textContent } : null); };
    document.getElementById("climaCerrar").onclick = () => dlg.close();
  }
  /* Una línea para la ficha de suelo: el día de hoy del pronóstico ya guardado, sin consultar nada. */
  function resumen(id) { const c = leer("pron", id), hoy = diaLocal(Date.now()), d = c && porDia(c.horas).find((x) => x.dia === hoy); return d ? `Clima de afuera, hoy (pronóstico): ${f(d.T)} °C ${d.tipo === "maxima" ? "de máxima" : `a las ${d.hora} h`}, humedad ${f(d.H)} % y DPV ${f(d.dpv, 1)} kPa. Es contexto: no indica cuánto regar.` : ""; }
  return { mostrar, resumen, serie, frase, et0, punto, porDia, dpv, luna, distancia, lunaSvg, cargarArchivo, LUNAS, APSIDES };
})();
