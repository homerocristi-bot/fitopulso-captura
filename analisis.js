/* NG-ENT-1 etapa 1 · Panel «Análisis» de la ficha del predio. Solo LEE: recibe la respuesta de public.app_analisis(predio)
   (análisis vigentes con sus marcas de corregido, dudoso y año deducido) y la muestra de forma sencilla:
   tipo de análisis → tabla por fecha (y sector) → evolución de un parámetro en el sector elegido.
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
    // Evolución de un parámetro: solo dentro de un sector (en el predio se elige primero el sector)
    h += `<h3>Evolución</h3>`;
    if (!enSector) h += '<p class="note">Elija un sector arriba para ver cómo cambió cada parámetro en el tiempo.</p>';
    else {
      const param = params.includes(estado.param) ? estado.param : params[0];
      h += `<div class="chips" id="anParams">${params.map((k) => `<button class="chip" data-p="${esc(k)}" aria-pressed="${k === param}">${esc(nombre(k))}</button>`).join("")}</div>`;
      h += grafico(filas.filter((f) => typeof f.par[param] === "number").map((f) => ({ x: f.fecha, y: f.par[param], ded: !f.anioConfirmado, dud: f.dudosos.has(param) })).sort((a, b) => a.x.localeCompare(b.x)), nombre(param), unidad(param));
    }
    return h;
  }

  /* Línea simple: fecha en x, valor en y; puntos huecos = año deducido, rojos = dudoso. */
  function grafico(pts, nom, uni) {
    if (pts.length < 2) return `<p class="note">${pts.length ? "Hay un solo análisis de " + esc(nom) + " en este sector." : "Sin valores de " + esc(nom) + "."}</p>`;
    const W = 340, H = 160, L = 40, R = 10, T = 12, B = 28;
    const xs = pts.map((p) => Date.parse(p.x)), x0 = Math.min(...xs), x1 = Math.max(...xs) || x0 + 1;
    const ys = pts.map((p) => p.y); let y0 = Math.min(...ys), y1 = Math.max(...ys); if (y0 === y1) { y0 -= 1; y1 += 1; }
    const X = (t) => L + ((t - x0) / (x1 - x0 || 1)) * (W - L - R), Y = (v) => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
    const linea = pts.map((p, i) => `${i ? "L" : "M"}${X(xs[i]).toFixed(1)},${Y(p.y).toFixed(1)}`).join(" ");
    const marcas = pts.map((p, i) => `<circle cx="${X(xs[i]).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="3.5" class="${p.dud ? "pt-dud" : p.ded ? "pt-ded" : "pt"}"><title>${esc(fechaCorta(p.x))}${p.ded ? " (año deducido)" : ""}: ${num(p.y)} ${esc(uni)}${p.dud ? " — dudoso" : ""}</title></circle>`).join("");
    return `<svg class="graf-an" viewBox="0 0 ${W} ${H}" role="img" aria-label="Evolución de ${esc(nom)}">
      <line x1="${L}" y1="${H - B}" x2="${W - R}" y2="${H - B}" class="eje"/><line x1="${L}" y1="${T}" x2="${L}" y2="${H - B}" class="eje"/>
      <text x="${L - 4}" y="${Y(y1) + 4}" text-anchor="end">${num(y1)}</text><text x="${L - 4}" y="${Y(y0) + 4}" text-anchor="end">${num(y0)}</text>
      <text x="${L}" y="${H - 8}">${esc(fechaCorta(pts[0].x))}</text><text x="${W - R}" y="${H - 8}" text-anchor="end">${esc(fechaCorta(pts[pts.length - 1].x))}</text>
      <path d="${linea}" class="ln"/>${marcas}</svg><p class="note">${esc(nom)}${uni && uni !== "pH" ? " (" + esc(uni) + ")" : ""} · ${pts.length} análisis. Punto hueco = año deducido; rojo = valor dudoso.</p>`;
  }

  /* Conecta los botones del panel; cambiar devuelve el nuevo estado a quien llama. */
  function conectar(el, estado, cambiar) {
    const c = el.querySelector("#anClases"); if (c) c.onclick = (e) => { const b = e.target.closest("[data-c]"); if (b) cambiar(Object.assign({}, estado, { clase: b.dataset.c })); };
    const p = el.querySelector("#anParams"); if (p) p.onclick = (e) => { const b = e.target.closest("[data-p]"); if (b) cambiar(Object.assign({}, estado, { param: b.dataset.p })); };
  }
  return { preparar, html, conectar };
})();
