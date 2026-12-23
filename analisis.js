/* NG-ENT-1 etapa 1 · Panel «Análisis» de la ficha del predio. Solo LEE: recibe la respuesta de public.app_analisis(predio)
   (análisis vigentes con sus marcas de corregido, dudoso y año deducido) y la muestra de forma sencilla:
   tipo de análisis → tabla por fecha (y sector) → evolución de varios parámetros en varios sectores.
   Sin dependencias ni red: todo se dibuja aquí (SVG propio). */
window.FPAnalisis = (function () {
  const esc = (x) => String(x ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const CLASES = { suelo: "Suelo", savia_ecp: "Savia (pecíolo)", savia_lam: "Savia (lámina)", agua: "Agua", foliar: "Foliar", solucion: "Solución" };
  const ORDEN = ["ph", "ce", "no3", "nh4", "p", "k", "ca", "mg", "na", "cl", "so4", "hco3", "brix"];
  const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const num = (v) => (typeof v === "number" ? v.toLocaleString("es-CL", { maximumFractionDigits: 2 }) : esc(v));
  const fechaCorta = (f) => { const [y, m, d] = String(f || "").split("-"); return y && m && d ? `${+d}-${MESES[+m - 1]}-${y}` : esc(f); };
  const numSector = (c) => { const d = String(c || "").replace(/\D/g, ""); return d ? +d : 1e6; };

  /* Prepara la respuesta una vez: lugares, clases presentes y filas con sus marcas. */
  function preparar(ex) {
    if (!ex || !Array.isArray(ex.analisis)) return null;
    const lug = {}; (ex.lugares || []).forEach((l) => (lug[l.id] = l));
    const filas = ex.analisis.map((a) => {
      const d = a.datos || {}, par = {}, unidad = {};
      Object.entries(d.parametros || {}).forEach(([k, v]) => { if (v && typeof v === "object" && v.valor != null) { par[k.toLowerCase()] = v.valor; unidad[k.toLowerCase()] = v.unidad || ""; } });
      const cambios = {}; ((d.correccion || {}).cambios || []).forEach((c) => (cambios[String(c.parametro).toLowerCase()] = c.valor_original));
      const dudosos = new Set(((a.dudoso || {}).parametros || []).map((p) => String(p).toLowerCase()));
      const l = lug[a.lugar_id] || {};
      return { id: a.id, lugar_id: a.lugar_id, sector: l.nivel === "sector" ? l.codigo : "Predio", fecha: a.fecha || String(a.hecho_en || "").slice(0, 10),
               clase: String(d.clase || "suelo"), par, unidad, cambios, dudosos, motivoDudoso: (a.dudoso || {}).motivo || "",
               anioConfirmado: a.anio_confirmado !== false, sub: d.submuestra && d.submuestra.n, evidencias: a.evidencias || [] };
    });
    return { predio: ex.predio, lug, filas };
  }

  /* estado = {lugar, clase, param}; devuelve el html del panel. */
  function html(P, estado) {
    if (!P) return '<p class="note">Sin análisis en la base para este predio.</p>';
    const enSector = estado.lugar && estado.lugar !== P.predio;
    const base = P.filas.filter((f) => !enSector || f.lugar_id === estado.lugar);
    if (!base.length) return `<p class="note">Sin análisis registrados ${enSector ? "en este sector" : "en este predio"}.</p>`;
    const cuenta = {}; base.forEach((f) => (cuenta[f.clase] = (cuenta[f.clase] || 0) + 1));
    const clases = Object.keys(cuenta).sort((a, b) => Object.keys(CLASES).indexOf(a) - Object.keys(CLASES).indexOf(b));
    const clase = clases.includes(estado.clase) ? estado.clase : clases[0];
    const filas = base.filter((f) => f.clase === clase)
      .sort((a, b) => (b.fecha.localeCompare(a.fecha)) || (numSector(a.sector) - numSector(b.sector)) || ((a.sub || 0) - (b.sub || 0)));
    const params = ORDEN.filter((k) => filas.some((f) => k in f.par)).concat([...new Set(filas.flatMap((f) => Object.keys(f.par)))].filter((k) => !ORDEN.includes(k)).sort());
    const unidad = (k) => (filas.find((f) => f.unidad[k]) || { unidad: {} }).unidad[k] || "";
    const nombre = (k) => ({ ph: "pH", ce: "CE", brix: "Brix", ca: "Ca", mg: "Mg", na: "Na", cl: "Cl", fe: "Fe", mn: "Mn", zn: "Zn", cu: "Cu" }[k] || k.toUpperCase());
    const deducidos = filas.filter((f) => !f.anioConfirmado).length, corr = filas.filter((f) => Object.keys(f.cambios).length).length, dud = filas.filter((f) => f.dudosos.size).length;

    let h = `<div class="chips" id="anClases">${clases.map((c) => `<button class="chip" data-c="${esc(c)}" aria-pressed="${c === clase}">${esc(CLASES[c] || c)} · ${cuenta[c]}</button>`).join("")}</div>`;
    h += `<p class="note">${filas.length} análisis, del más reciente al más antiguo.` +
      (deducidos ? ` <b>${deducidos}</b> con año deducido (marcado «?»).` : "") + (corr ? ` <b>${corr}</b> corregido(s) (✎).` : "") + (dud ? ` <b>${dud}</b> con valor dudoso (⚠).` : "") + "</p>";
    h += `<div class="tabla-an"><table><thead><tr><th>Fecha</th>${enSector ? "" : "<th>Sector</th>"}${params.map((k) => `<th>${esc(nombre(k))}${unidad(k) && unidad(k) !== "pH" ? `<br><small>${esc(unidad(k))}</small>` : ""}</th>`).join("")}</tr></thead><tbody>`;
    for (const f of filas) {
      h += `<tr data-id="${esc(f.id)}"><td>${fechaCorta(f.fecha)}${f.anioConfirmado ? "" : '<abbr title="año deducido, no confirmado">?</abbr>'}${f.sub ? ` <small>m${esc(f.sub)}</small>` : ""}</td>${enSector ? "" : `<td>${esc(f.sector)}</td>`}`;
      for (const k of params) {
        const v = f.par[k], c = k in f.cambios, d = f.dudosos.has(k);
        h += `<td${d ? ' class="dud"' : ""}>${v == null ? "" : num(v)}${c ? `<abbr title="corregido; antes ${esc(f.cambios[k])}">✎</abbr>` : ""}${d ? `<abbr title="${esc("dudoso: " + f.motivoDudoso)}">⚠</abbr>` : ""}</td>`;
      }
      h += "</tr>";
    }
    h += "</tbody></table></div>";
    // Evolución: varios parámetros y varios sectores (pedido del director 23-12). Un gráfico por parámetro (pH, CE y ppm no
    // comparten escala), uno debajo del otro con las mismas fechas, y una línea de color por sector. Valores no numéricos
    // («>20») no se dibujan; el punto hueco sigue marcando el año deducido.
    const todas = P.filas.filter((f) => f.clase === clase);
    const secs = [...new Set(todas.map((f) => f.lugar_id))].map((id) => ({ id, cod: (P.lug[id] || {}).nivel === "sector" ? P.lug[id].codigo : "Predio" })).sort((a, b) => numSector(a.cod) - numSector(b.cod));
    const paramsT = ORDEN.filter((k) => todas.some((f) => typeof f.par[k] === "number")).concat([...new Set(todas.flatMap((f) => Object.keys(f.par).filter((k) => typeof f.par[k] === "number")))].filter((k) => !ORDEN.includes(k)).sort());
    const unidadT = (k) => (todas.find((f) => f.unidad[k]) || { unidad: {} }).unidad[k] || "";
    let selS = (estado.sectores || []).filter((id) => secs.some((x) => x.id === id));
    if (!selS.length) selS = [enSector && secs.some((x) => x.id === estado.lugar) ? estado.lugar : (secs[0] || {}).id].filter(Boolean);
    let selP = (estado.params || (estado.param ? [estado.param] : [])).filter((k) => paramsT.includes(k));
    if (!selP.length && paramsT.length) selP = [paramsT[0]];
    const color = (id) => secs.findIndex((x) => x.id === id) % 8;
    h += `<h3>Evolución</h3><p class="note">Toque varios parámetros y varios sectores para compararlos.</p>`;
    h += `<div class="chips" id="anParams" data-sel="${esc(selP.join(","))}">${paramsT.map((k) => `<button class="chip" data-p="${esc(k)}" aria-pressed="${selP.includes(k)}">${esc(nombre(k))}</button>`).join("")}</div>`;
    h += `<div class="chips" id="anSectores" data-sel="${esc(selS.join(","))}">${secs.map((x) => `<button class="chip sc${color(x.id)}" data-s="${esc(x.id)}" aria-pressed="${selS.includes(x.id)}"><i class="sw"></i>${esc(x.cod)}</button>`).join("")}</div>`;
    const serie = (id, k) => todas.filter((f) => f.lugar_id === id && typeof f.par[k] === "number").map((f) => ({ x: f.fecha, y: f.par[k], ded: !f.anioConfirmado, dud: f.dudosos.has(k) })).sort((a, b) => a.x.localeCompare(b.x));
    const todasX = selP.flatMap((k) => selS.flatMap((id) => serie(id, k).map((p) => Date.parse(p.x))));
    const rango = todasX.length ? [Math.min(...todasX), Math.max(...todasX)] : null;
    for (const k of selP) h += grafico(selS.map((id) => ({ cod: (secs.find((x) => x.id === id) || {}).cod, c: color(id), pts: serie(id, k) })), nombre(k), unidadT(k), rango);
    return h;
  }

  /* Un gráfico por parámetro: fecha en x (mismo rango para todos), valor en y; una línea por sector.
     Puntos huecos = año deducido, rojos = dudoso. */
  function grafico(series, nom, uni, rango) {
    const conDatos = series.filter((s) => s.pts.length);
    const titulo = `<p class="graf-tit"><b>${esc(nom)}</b>${uni && uni !== "pH" ? " <small>" + esc(uni) + "</small>" : ""}</p>`;
    if (!conDatos.length) return titulo + `<p class="note">Sin valores de ${esc(nom)} en los sectores elegidos.</p>`;
    const W = 340, H = 150, L = 40, R = 10, T = 10, B = 24;
    let [x0, x1] = rango; if (x0 === x1) { x0 -= 864e5 * 15; x1 += 864e5 * 15; }
    const ys = conDatos.flatMap((s) => s.pts.map((p) => p.y)); let y0 = Math.min(...ys), y1 = Math.max(...ys); if (y0 === y1) { y0 -= 1; y1 += 1; }
    const X = (t) => L + ((t - x0) / (x1 - x0)) * (W - L - R), Y = (v) => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
    const dib = conDatos.map((s) => { const xs = s.pts.map((p) => Date.parse(p.x));
      return `<g class="sc${s.c}"><path d="${s.pts.map((p, i) => `${i ? "L" : "M"}${X(xs[i]).toFixed(1)},${Y(p.y).toFixed(1)}`).join(" ")}" class="ln"/>` +
        s.pts.map((p, i) => `<circle cx="${X(xs[i]).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="3.5" class="${p.dud ? "pt-dud" : p.ded ? "pt-ded" : "pt"}"><title>${esc(s.cod)} · ${esc(fechaCorta(p.x))}${p.ded ? " (año deducido)" : ""}: ${num(p.y)} ${esc(uni)}${p.dud ? " — dudoso" : ""}</title></circle>`).join("") + "</g>"; }).join("");
    const f0 = new Date(x0).toISOString().slice(0, 10), f1 = new Date(x1).toISOString().slice(0, 10);
    const n = conDatos.reduce((a, s) => a + s.pts.length, 0);
    if (n === 1) return titulo + `<p class="note">Hay un solo análisis de ${esc(nom)} en ${esc(conDatos[0].cod)} (${esc(fechaCorta(conDatos[0].pts[0].x))}: ${num(conDatos[0].pts[0].y)} ${esc(uni)}): no hay evolución que dibujar.</p>`;
    const solos = series.filter((s) => !s.pts.length).map((s) => s.cod);
    return titulo + `<svg class="graf-an" viewBox="0 0 ${W} ${H}" role="img" aria-label="Evolución de ${esc(nom)} en ${esc(conDatos.map((s) => s.cod).join(", "))}">
      <line x1="${L}" y1="${H - B}" x2="${W - R}" y2="${H - B}" class="eje"/><line x1="${L}" y1="${T}" x2="${L}" y2="${H - B}" class="eje"/>
      <text x="${L - 4}" y="${Y(y1) + 4}" text-anchor="end">${num(y1)}</text><text x="${L - 4}" y="${Y(y0) + 4}" text-anchor="end">${num(y0)}</text>
      <text x="${L}" y="${H - 6}">${esc(fechaCorta(f0))}</text><text x="${W - R}" y="${H - 6}" text-anchor="end">${esc(fechaCorta(f1))}</text>
      ${dib}</svg><p class="note">${esc(nom)}${uni && uni !== "pH" ? " (" + esc(uni) + ")" : ""} · ${n} análisis${solos.length ? " · sin datos en " + esc(solos.join(", ")) : ""}. Punto hueco = año deducido; rojo = valor dudoso.</p>`;
  }

  /* Conecta los botones del panel; cambiar devuelve el nuevo estado a quien llama. */
  function conectar(el, estado, cambiar) {
    const alternar = (lista, v) => (lista.includes(v) ? (lista.length > 1 ? lista.filter((x) => x !== v) : lista) : lista.concat(v));
    const sel = (id) => { const c = el.querySelector(id); return c && c.dataset.sel ? c.dataset.sel.split(",") : []; };
    const c = el.querySelector("#anClases"); if (c) c.onclick = (e) => { const b = e.target.closest("[data-c]"); if (b) cambiar(Object.assign({}, estado, { clase: b.dataset.c, params: null })); };
    const p = el.querySelector("#anParams"); if (p) p.onclick = (e) => { const b = e.target.closest("[data-p]"); if (b) cambiar(Object.assign({}, estado, { params: alternar(sel("#anParams"), b.dataset.p), sectores: sel("#anSectores") })); };
    const s = el.querySelector("#anSectores"); if (s) s.onclick = (e) => { const b = e.target.closest("[data-s]"); if (b) cambiar(Object.assign({}, estado, { params: sel("#anParams"), sectores: alternar(sel("#anSectores"), b.dataset.s) })); };
  }
  return { preparar, html, conectar };
})();
