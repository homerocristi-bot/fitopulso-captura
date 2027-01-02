/* Mediciones de una estación en el panel «Clima» (encargo del 02-01-2027). Solo aire exterior.
   Cada estación se guarda UNA vez y los predios solo apuntan a ella: así una estación sirve a varios predios y un predio puede tomar
   cada variable de una estación distinta, sin cambiar este código. En el archivo privado del panel (fitopulso-clima-v1):
   estaciones: [{ formato: "fitopulso-estacion-v1", naturaleza: "observacion_exterior", codigo, nombre, fuente, descargado_utc,
     campos: ["t","temp_c","hr_pct","radiacion_wm2","marcas"], lecturas: [["2026-01-01T00:15Z",20.1,80,0,""]…],   (últimos días, cada 15 minutos)
     campos_dia: ["dia","tmax_c","tmin_c","hr_pct","rad_mj","lecturas","marcadas"], dias: [["2026-01-01",27,18,70,24.1,96,0]…] }]   (días de Chile)
   Lo arma herramientas/resumen_medido.py, con las reglas de cálculo de cada día.
   predios: [{ predio_id, punto, medido: [{ estacion: código, variables: ["temp_c","hr_pct","radiacion_wm2"], km, desnivel_m, nivel: "cerca"|"lejos", criterio, ubicacion, nota }] }]
   Lo marcado como dudoso no se dibuja; lo que falta queda como hueco. Lo medido y lo pronosticado nunca se unen en una sola línea.
   Este archivo es público: no lleva datos, nombres ni ids reales. */
(function (raiz) {
  "use strict";
  const TZ = "America/Santiago", HORA = 36e5, ATRAS = 72, ADELANTE = 48, ATRASO = 50; // horas; 50 es el mismo límite de la alerta de FitoClima
  const esNum = (x) => typeof x === "number" && isFinite(x), oNulo = (x) => x === null || esNum(x);
  const esc = (x) => String(x ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const f = (x, d = 0) => (esNum(x) ? x.toLocaleString("es-CL", { minimumFractionDigits: d, maximumFractionDigits: d }) : "sin dato");
  const cuando = (t) => new Date(t).toLocaleString("es-CL", { timeZone: TZ, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const diaTxt = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("es-CL", { timeZone: "UTC", day: "numeric", month: "short" });
  const diaLocal = (t) => new Date(t).toLocaleDateString("en-CA", { timeZone: TZ });
  const VARS = { T: { b: "Temperatura", u: "°C", col: 1, marca: "temp_c", d: 1 }, H: { b: "Humedad", u: "%", col: 2, marca: "hr_pct", d: 0 }, R: { b: "Radiación", u: "W/m²", col: 3, marca: "radiacion_wm2", d: 0 } };

  const T_UTC = /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?Z$/;
  const COLS = Object.values(VARS).map((v) => v.marca);
  function estacionBien(e) {
    return !!e && e.formato === "fitopulso-estacion-v1" && e.naturaleza === "observacion_exterior" && !!e.codigo && !!e.nombre && !!e.fuente && T_UTC.test(e.descargado_utc) &&
      Array.isArray(e.lecturas) && e.lecturas.length > 0 && e.lecturas.every((l, i, a) => Array.isArray(l) && l.length === 5 && T_UTC.test(l[0]) && oNulo(l[1]) && oNulo(l[2]) && oNulo(l[3]) && typeof l[4] === "string" && (!i || Date.parse(l[0]) > Date.parse(a[i - 1][0]))) &&
      Array.isArray(e.dias) && e.dias.every((d) => Array.isArray(d) && d.length === 7 && /^\d{4}-\d\d-\d\d$/.test(d[0]) && d.slice(1, 5).every(oNulo) && esNum(d[5]) && esNum(d[6]));
  }
  /* Enlaces de un predio: cada variable sale de una sola estación. */
  function enlacesBien(ms, codigos) {
    if (!Array.isArray(ms)) return false; const vs = ms.flatMap((m) => (m && Array.isArray(m.variables) ? m.variables : [null]));
    return vs.every((v) => COLS.includes(v)) && new Set(vs).size === vs.length && ms.every((m) => codigos.includes(m.estacion) && esNum(m.km) && m.km >= 0 && (m.desnivel_m == null || esNum(m.desnivel_m)) && ["cerca", "lejos"].includes(m.nivel));
  }
  const dudoso = (l, v) => l[4].split(/[;,|\s]+/).some((x) => x.split(":")[0] === VARS[v].marca);
  const valor = (l, v) => (dudoso(l, v) ? null : l[VARS[v].col]);

  /* Puntos del gráfico: [hora, valor]; un hueco corta la línea. */
  function tramos(xs, salto) { const out = []; let t = []; for (const [h, n] of xs) { if (n === null || (t.length && h - t[t.length - 1][0] > salto)) { if (t.length) out.push(t); t = []; } if (n !== null) t.push([h, n]); } if (t.length) out.push(t); return out; }
  function series(m, c, v, ahora) {
    const med = m.est.lecturas.map((l) => [Date.parse(l[0]), valor(l, v)]).filter(([h]) => h >= ahora - ATRAS * HORA && h <= ahora);
    const pro = v === "R" ? [] : ((c && c.horas) || []).map((h) => [Date.parse(h.t), esNum(h[v]) ? h[v] : null]).filter(([h]) => h >= ahora - HORA && h <= ahora + ADELANTE * HORA);
    return { med, pro, tm: tramos(med, 31 * 6e4), tp: tramos(pro, HORA + 1) };
  }
  const X0 = 38, X1 = 336, Y0 = 160, Y1 = 22, LARGO = ATRAS + ADELANTE;
  function svg(S, v, ahora, sel) {
    const ns = [...S.med, ...S.pro].map((x) => x[1]).filter((n) => n !== null); if (!ns.length) return "";
    const paso = v === "T" ? 5 : v === "H" ? 25 : 500, lo = v === "T" ? Math.floor(Math.min(...ns) / paso) * paso : 0, hi = v === "H" ? 100 : Math.max(lo + 2 * paso, Math.ceil(Math.max(...ns) / paso) * paso);
    const X = (t) => X0 + (X1 - X0) * ((t - ahora) / HORA + ATRAS) / LARGO, Y = (n) => Y0 - (Y0 - Y1) * (n - lo) / (hi - lo), eje = [], dias = [], xh = X(ahora);
    for (let n = lo; n <= hi; n += paso) eje.push(n);
    for (let t = Math.ceil((ahora - ATRAS * HORA) / HORA) * HORA; t < ahora + ADELANTE * HORA; t += HORA) if (diaLocal(t) !== diaLocal(t - HORA)) dias.push(t);
    const linea = (ts, k) => ts.map((t) => (t.length > 1 ? `<path data-t="${k}" class="${k}" d="M${t.map(([h, n]) => `${X(h).toFixed(1)},${Y(n).toFixed(1)}`).join("L")}"/>` : `<circle data-t="${k}" class="solo" cx="${X(t[0][0]).toFixed(1)}" cy="${Y(t[0][1]).toFixed(1)}" r="2.5"/>`)).join("");
    return `<svg class="med" viewBox="0 0 344 192" role="img" aria-label="${esc(`${VARS[v].b}: medida en los últimos 3 días${S.pro.length ? " y pronosticada para los 2 siguientes" : ", sin pronóstico"}.`)}">
      <rect class="fut" x="${xh.toFixed(1)}" y="${Y1}" width="${(X1 - xh).toFixed(1)}" height="${Y0 - Y1}"/>
      ${eje.map((n) => `<line class="rej" x1="${X0}" x2="${X1}" y1="${Y(n).toFixed(1)}" y2="${Y(n).toFixed(1)}"/><text x="${X0 - 5}" y="${(Y(n) + 4).toFixed(1)}" text-anchor="end">${f(n)}</text>`).join("")}
      ${dias.map((t) => `<line class="rej" x1="${X(t).toFixed(1)}" x2="${X(t).toFixed(1)}" y1="${Y1}" y2="${Y0}"/>${X(t) + 46 <= X1 ? `<text x="${(X(t) + 30).toFixed(1)}" y="${Y0 + 15}" text-anchor="middle">${esc(diaTxt(diaLocal(t)))}</text>` : ""}`).join("")}
      <line class="hoy" x1="${xh.toFixed(1)}" x2="${xh.toFixed(1)}" y1="${Y1 - 6}" y2="${Y0}"/><text class="n" x="${xh.toFixed(1)}" y="12" text-anchor="middle">ahora</text>
      ${linea(S.tm, "medido")}${linea(S.tp, "pronos")}
      ${sel ? `<circle class="selp" cx="${X(sel[0]).toFixed(1)}" cy="${Y(sel[1]).toFixed(1)}" r="5"/>` : ""}
      <text class="n" x="${((X0 + xh) / 2).toFixed(1)}" y="190" text-anchor="middle">medido</text><text class="n" x="${((xh + X1) / 2).toFixed(1)}" y="190" text-anchor="middle">${v === "R" ? "sin pronóstico" : "pronosticado"}</text></svg>`;
  }
  function html(ms, c, v, sel, ahora) {
    const de = (k) => ms.find((m) => m.variables.includes(VARS[k].marca)), hay = ["T", "H", "R"].filter(de), m = de(v), V = VARS[v], unica = ms.length === 1;
    const ultima = (x, ks) => [...x.est.lecturas].reverse().find((l) => Date.parse(l[0]) <= ahora && ks.some((k) => valor(l, k) !== null)), nombres = (x) => hay.filter((k) => de(k) === x).map((k) => VARS[k].b.toLowerCase()).join(" y ");
    const lugar = (x) => `${unica ? "" : `${esc(nombres(x).replace(/^./, (y) => y.toUpperCase()))}: `}<b>${esc(x.est.nombre)}, a unos ${f(x.km, 1)} km del predio${esNum(x.desnivel_m) ? ` y unos ${f(Math.abs(Math.round(x.desnivel_m)))} m más ${x.desnivel_m < 0 ? "abajo" : "arriba"}` : ""}.</b>`;
    const edad = (t) => { const h = (ahora - t) / HORA; return h < 1 ? "hace menos de una hora" : h < 48 ? `hace ${f(Math.floor(h))} h` : `hace ${f(Math.floor(h / 24))} días`; };
    const U = new Map(ms.map((x) => [x, ultima(x, hay.filter((k) => de(k) === x))])), atraso = ms.filter((x) => !U.get(x) || ahora - Date.parse(U.get(x)[0]) > ATRASO * HORA);
    const S = series(m, c, v, ahora), n = m.est.lecturas.filter((l) => dudoso(l, v) && Date.parse(l[0]) >= ahora - ATRAS * HORA).length, g = svg(S, v, ahora, sel);
    const dias = new Map(); for (const x of ms) for (const d of x.est.dias) { const r = dias.get(d[0]) || [null, null, null, null, 0]; if (de("T") === x) { r[0] = d[1]; r[1] = d[2]; } if (de("H") === x) r[2] = d[3]; if (de("R") === x) r[3] = d[4]; r[4] += d[6]; dias.set(d[0], r); }
    const filas = [...dias].sort((a, b) => (a[0] < b[0] ? 1 : -1));
    return `<h4>Medido en ${unica ? "la estación" : "estaciones"}</h4>${ms.map((x, i) => `<p class="note" data-c="med-lugar">${lugar(x)}${i === ms.length - 1 ? " Aire de afuera." : ""}</p>`).join("")}
      ${ms.some((x) => x.nivel === "lejos") ? '<p class="warn" data-c="med-lejos">Estación lejana: solo orienta.</p>' : ""}
      <div class="med-ult" data-c="med-ult">${hay.map((k) => { const l = U.get(de(k)); return `<div><small>${VARS[k].b}</small><b>${l ? f(valor(l, k), VARS[k].d) : "sin dato"}</b><small>${l && dudoso(l, k) ? "dudosa" : VARS[k].u}</small></div>`; }).join("")}</div>
      ${ms.map((x) => (U.get(x) ? `<p class="note" data-c="med-hasta"><b>Última medición${unica ? "" : ` (${esc(nombres(x))})`}:</b> ${esc(cuando(U.get(x)[0]))} (${edad(Date.parse(U.get(x)[0]))}).</p>` : "")).join("")}
      ${atraso.length ? `<p class="warn" data-c="med-atraso">Mediciones atrasadas${unica ? "" : ` en ${esc(atraso.map((x) => x.est.nombre).join(" y "))}`}: no llegó la descarga diaria.</p>` : ""}
      <div class="row med-vars" role="group" aria-label="Qué mostrar">${hay.map((k) => `<button class="b" data-mv="${k}" aria-pressed="${k === v}">${VARS[k].b}</button>`).join("")}</div>
      ${g || '<p class="note">Sin mediciones de los últimos 3 días.</p>'}
      ${g ? `<p class="note" data-c="med-sel" role="status">${sel ? `<b>${esc(cuando(sel[0]))}: ${f(sel[1], V.d)} ${V.u}</b>, ${sel[2]}.` : `${V.b} en ${V.u}. Toca el gráfico para ver un valor.`}</p>` : ""}
      ${n ? `<p class="note" data-c="med-dudosas">${n === 1 ? "1 lectura dudosa no se dibuja" : `${f(n)} lecturas dudosas no se dibujan`}.</p>` : ""}
      ${filas.length ? `<details class="more" data-d="med-historial"><summary>Historial por día</summary><table class="tabla-cl"><thead><tr><th scope="col">Día</th><th scope="col">Máx. °C</th><th scope="col">Mín. °C</th><th scope="col">Hum. %</th><th scope="col">Rad. MJ/m²</th></tr></thead><tbody>${filas.map(([d, r]) => `<tr><th scope="row">${esc(diaTxt(d))}${r[4] ? "\u00a0*" : ""}</th>${r.slice(0, 4).map((x, i) => `<td>${esNum(x) ? f(x, i === 2 ? 0 : 1) : "–"}</td>`).join("")}</tr>`).join("")}</tbody></table>
        <p class="note">Humedad: promedio del día. Radiación: total del día, estimado. «–»: faltan lecturas.${filas.some(([, r]) => r[4]) ? " *: se descartaron lecturas dudosas." : ""}</p></details>` : ""}
      <details class="more" data-d="med-fuente"><summary>Fuente y límites</summary>${ms.map((x) => `<p class="note">${esc(x.est.nombre)}, estación ${esc(x.est.codigo)}. Fuente: ${esc(x.est.fuente)}. Última descarga: ${esc(cuando(x.est.descargado_utc))}. ${esNum(x.desnivel_m) ? "Distancia y desnivel estimados" : "Distancia estimada"}${x.ubicacion ? `, ${esc(x.ubicacion)}` : ""}.${x.criterio ? ` ${esc(x.criterio)}.` : ""}${x.nota ? ` ${esc(x.nota)}` : ""}</p>`).join("")}
        <p class="note">Se mide cada 15 minutos y se descarga una vez al día. No representa el interior del invernadero. La diferencia entre lo medido y lo pronosticado incluye la distancia entre la estación y el predio. MET Norway no pronostica radiación.</p></details>`;
  }
  /* x: estado del panel (x.c, el pronóstico). ms: enlaces del predio con su estación en .est. Solo repinta su propia sección. */
  function pintar(z, x, todos) {
    if (!z) return; const ms = todos.filter((m) => m.est && m.variables.length); if (!ms.length) { z.innerHTML = ""; return; }
    const abiertos = [...z.querySelectorAll("details[open][data-d]")].map((d) => d.dataset.d), ahora = Date.now(), fuente = (k) => ms.find((m) => m.variables.includes(VARS[k].marca)), v = x.mv && fuente(x.mv) ? x.mv : ["T", "H", "R"].find(fuente), m = fuente(v);
    z.innerHTML = html(ms, x.c, v, x.ms, ahora);
    for (const d of z.querySelectorAll("details[data-d]")) d.open = abiertos.includes(d.dataset.d);
    for (const b of z.querySelectorAll("[data-mv]")) b.onclick = () => { x.mv = b.dataset.mv; x.ms = null; pintar(z, x, ms); z.querySelector(`[data-mv="${x.mv}"]`).focus(); };
    const g = z.querySelector("svg.med"); if (g) g.onclick = (e) => {
      const r = g.getBoundingClientRect(), t = ahora + (((e.clientX - r.left) / r.width * 344 - X0) / (X1 - X0) * LARGO - ATRAS) * HORA, S = series(m, x.c, v, ahora);
      const cerca = [...S.med.map((p) => [...p, "medido"]), ...S.pro.map((p) => [...p, "pronosticado"])].filter((p) => p[1] !== null).sort((a, b) => Math.abs(a[0] - t) - Math.abs(b[0] - t))[0];
      x.ms = cerca && Math.abs(cerca[0] - t) <= 2 * HORA ? cerca : null; pintar(z, x, ms); };
  }
  const api = { estacionBien, enlacesBien, pintar, html, series, tramos };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else raiz.FPMedido = api;
})(typeof self !== "undefined" ? self : globalThis);
