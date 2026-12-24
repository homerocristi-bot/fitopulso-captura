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
    // Evolución (pedido del director 24-12): TODO en un solo gráfico, con un eje por escala (pH, dS/m, ppm…), y fechas a elegir.
    // Color = sector; trazo y forma del punto = parámetro. Valores no numéricos («>20») no van en la línea: arriba se escribe «NO3 >20» con el color del sector;
    // el punto hueco sigue marcando el año deducido y el rojo, el valor dudoso.
    const todas = P.filas.filter((f) => f.clase === clase);
    const secs = [...new Set(todas.map((f) => f.lugar_id))].map((id) => ({ id, cod: (P.lug[id] || {}).nivel === "sector" ? P.lug[id].codigo : "Predio" })).sort((a, b) => numSector(a.cod) - numSector(b.cod));
    const paramsT = ORDEN.filter((k) => todas.some((f) => typeof f.par[k] === "number")).concat([...new Set(todas.flatMap((f) => Object.keys(f.par).filter((k) => typeof f.par[k] === "number")))].filter((k) => !ORDEN.includes(k)).sort());
    const unidadT = (k) => (todas.find((f) => f.unidad[k]) || { unidad: {} }).unidad[k] || "";
    let selS = (estado.sectores || []).filter((id) => secs.some((x) => x.id === id));
    if (!selS.length) selS = [enSector && secs.some((x) => x.id === estado.lugar) ? estado.lugar : (secs[0] || {}).id].filter(Boolean);
    let selP = (estado.params || (estado.param ? [estado.param] : [])).filter((k) => paramsT.includes(k));
    if (!selP.length && paramsT.length) selP = [paramsT[0]];
    const color = (id) => secs.findIndex((x) => x.id === id) % 8;
    // fechas: desde / hasta (vacío = sin límite) y atajos
    const fechasT = todas.map((f) => f.fecha).sort(), fMin = fechasT[0] || "", fMax = fechasT[fechasT.length - 1] || "";
    const desde = estado.desde || "", hasta = estado.hasta || "", hoy = new Date().toISOString().slice(0, 10);
    const atras = (meses) => { const d = new Date(); d.setMonth(d.getMonth() - meses); return d.toISOString().slice(0, 10); };
    const atajos = [["todo", "Todo", "", ""], ["12", "Último año", atras(12), ""], ["6", "6 meses", atras(6), ""]];
    const enRango = (x) => (!desde || x >= desde) && (!hasta || x <= hasta);
    h += `<h3>Evolución</h3><p class="note">Toque parámetros y sectores para verlos juntos. Cada escala tiene su eje.</p>`;
    h += `<div class="chips" id="anParams" data-sel="${esc(selP.join(","))}">${paramsT.map((k) => `<button class="chip" data-p="${esc(k)}" aria-pressed="${selP.includes(k)}">${esc(nombre(k))}</button>`).join("")}</div>`;
    h += `<div class="chips" id="anSectores" data-sel="${esc(selS.join(","))}">${secs.map((x) => `<button class="chip sc${color(x.id)}" data-s="${esc(x.id)}" aria-pressed="${selS.includes(x.id)}"><i class="sw"></i>${esc(x.cod)}</button>`).join("")}</div>`;
    h += `<div class="an-fechas" id="anFechas" data-desde="${esc(desde)}" data-hasta="${esc(hasta)}"><div class="chips">${atajos.map(([id, t, d, a]) => `<button class="chip" data-r="${id}" data-d="${d}" data-a="${a}" aria-pressed="${desde === d && hasta === a}">${t}</button>`).join("")}</div>` +
      // el calendario es el del teléfono, pero la fecha elegida se MUESTRA siempre como día-mes-año (el campo nativo la pinta según el idioma del navegador)
      `<label>Desde <span class="fecha-btn"><span>${desde ? esc(fechaCorta(desde)) : "el inicio"}</span><input type="date" id="anDesde" value="${esc(desde)}" min="${esc(fMin)}" max="${esc(fMax || hoy)}" aria-label="Desde"></span></label>` +
      `<label>Hasta <span class="fecha-btn"><span>${hasta ? esc(fechaCorta(hasta)) : "hoy"}</span><input type="date" id="anHasta" value="${esc(hasta)}" min="${esc(fMin)}" max="${esc(hoy)}" aria-label="Hasta"></span></label></div>`;
    const serie = (id, k) => todas.filter((f) => f.lugar_id === id && typeof f.par[k] === "number" && enRango(f.fecha)).map((f) => ({ x: f.fecha, y: f.par[k], ded: !f.anioConfirmado, dud: f.dudosos.has(k) })).sort((a, b) => a.x.localeCompare(b.x));
    const fuera = (id, k) => todas.filter((f) => f.lugar_id === id && f.par[k] != null && typeof f.par[k] !== "number" && enRango(f.fecha)).map((f) => ({ x: f.fecha, v: String(f.par[k]) }));
    const series = [];
    selP.forEach((k, pi) => selS.forEach((id) => series.push({ k, pi, nom: nombre(k), uni: unidadT(k), cod: (secs.find((x) => x.id === id) || {}).cod, c: color(id), pts: serie(id, k), fuera: fuera(id, k) })));
    h += grafico(series, selP.map((k, pi) => ({ k, pi, nom: nombre(k), uni: unidadT(k) })), selS.map((id) => ({ cod: (secs.find((x) => x.id === id) || {}).cod, c: color(id) })), desde, hasta);
    return h;
  }

  const TRAZOS = ["", "7 4", "2 3", "10 3 2 3"];
  function marca(forma, x, y, cls, titulo) {
    const t = titulo ? `<title>${titulo}</title>` : "";
    if (forma === 1) return `<rect x="${(x - 3.5).toFixed(1)}" y="${(y - 3.5).toFixed(1)}" width="7" height="7" class="${cls}">${t}</rect>`;
    if (forma === 2) return `<path d="M${x.toFixed(1)},${(y - 4.5).toFixed(1)} L${(x + 4.5).toFixed(1)},${(y + 3.5).toFixed(1)} L${(x - 4.5).toFixed(1)},${(y + 3.5).toFixed(1)} Z" class="${cls}">${t}</path>`;
    if (forma === 3) return `<path d="M${x.toFixed(1)},${(y - 4.5).toFixed(1)} L${(x + 4.5).toFixed(1)},${y.toFixed(1)} L${x.toFixed(1)},${(y + 4.5).toFixed(1)} L${(x - 4.5).toFixed(1)},${y.toFixed(1)} Z" class="${cls}">${t}</path>`;
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.8" class="${cls}">${t}</circle>`;
  }

  /* Un solo gráfico: fecha en x; un eje y por unidad (el primero a la izquierda, los demás a la derecha). */
  function grafico(series, params, sectores, desde, hasta) {
    const conDatos = series.filter((s) => s.pts.length), fueraT = series.flatMap((s) => s.fuera.map((f) => Object.assign({ s }, f)));
    if (!conDatos.length && !fueraT.length) return `<p class="note">Sin valores ${desde || hasta ? "en esas fechas " : ""}para lo elegido.</p>`;
    // ejes: uno por unidad (pH no tiene unidad: su propio eje)
    const ejes = []; for (const p of params) { const u = p.uni && p.uni !== "pH" ? p.uni : p.nom; let e = ejes.find((x) => x.u === u); if (!e) ejes.push(e = { u, ps: [] }); e.ps.push(p); p.eje = ejes.indexOf(e); }
    for (const e of ejes) { const ys = conDatos.filter((s) => e.ps.some((p) => p.k === s.k)).flatMap((s) => s.pts.map((q) => q.y));
      let a = ys.length ? Math.min(...ys) : 0, b = ys.length ? Math.max(...ys) : 1; if (a === b) { a -= Math.abs(a) * 0.1 || 1; b += Math.abs(b) * 0.1 || 1; }
      const m = (b - a) * 0.08; e.y0 = a - m; e.y1 = b + m; }
    const ANCHO_EJE = 38, W = 360, H = 260, L = 40, R = 10 + ANCHO_EJE * (ejes.length - 1), T = 30, B = 26;
    const xsT = conDatos.flatMap((s) => s.pts.map((p) => Date.parse(p.x))).concat(fueraT.map((f) => Date.parse(f.x)));
    let x0 = desde ? Date.parse(desde) : Math.min(...xsT), x1 = hasta ? Date.parse(hasta) : Math.max(...xsT);
    if (!desde && !hasta && x0 === x1) { x0 -= 864e5 * 15; x1 += 864e5 * 15; } else if (x0 >= x1) x1 = x0 + 864e5;
    const X = (t) => L + ((t - x0) / (x1 - x0)) * (W - L - R);
    const Y = (e, v) => T + (1 - (v - e.y0) / (e.y1 - e.y0)) * (H - T - B);
    let g = `<line x1="${L}" y1="${H - B}" x2="${W - R}" y2="${H - B}" class="eje"/>`;
    ejes.forEach((e, i) => { const x = i === 0 ? L : W - R + ANCHO_EJE * (i - 1), izq = i === 0, an = izq ? "end" : "start", dx = izq ? -4 : 4;
      g += `<line x1="${x}" y1="${T}" x2="${x}" y2="${H - B}" class="eje"/>`;
      for (const v of [e.y0 + (e.y1 - e.y0) * 0.08 / 1.16, (e.y0 + e.y1) / 2, e.y1 - (e.y1 - e.y0) * 0.08 / 1.16]) { const y = Y(e, v);
        g += `<line x1="${x}" y1="${y.toFixed(1)}" x2="${x + (izq ? -3 : 3)}" y2="${y.toFixed(1)}" class="eje"/><text x="${x + dx}" y="${(y + 3.5).toFixed(1)}" text-anchor="${an}">${num(+v.toPrecision(3))}</text>`;
        if (izq) g += `<line x1="${L}" y1="${y.toFixed(1)}" x2="${W - R}" y2="${y.toFixed(1)}" class="rej"/>`; }
      g += `<text x="${x}" y="${T - 16}" text-anchor="${izq ? "start" : "middle"}" class="eje-tit">${esc(e.u)}</text>`; });
    const fx = [x0, (x0 + x1) / 2, x1].map((t) => new Date(t).toISOString().slice(0, 10));
    g += `<text x="${L}" y="${H - 8}">${esc(fechaCorta(fx[0]))}</text><text x="${((L + W - R) / 2).toFixed(1)}" y="${H - 8}" text-anchor="middle">${esc(fechaCorta(fx[1]))}</text><text x="${W - R}" y="${H - 8}" text-anchor="end">${esc(fechaCorta(fx[2]))}</text>`;
    for (const s of conDatos) { const e = ejes[params.find((p) => p.k === s.k).eje], xs = s.pts.map((p) => Date.parse(p.x)), forma = s.pi % 4;
      g += `<g class="sc${s.c}"><path d="${s.pts.map((p, i) => `${i ? "L" : "M"}${X(xs[i]).toFixed(1)},${Y(e, p.y).toFixed(1)}`).join(" ")}" class="ln"${TRAZOS[forma] ? ` stroke-dasharray="${TRAZOS[forma]}"` : ""}/>` +
        s.pts.map((p, i) => marca(forma, X(xs[i]), Y(e, p.y), p.dud ? "pt-dud" : p.ded ? "pt-ded" : "pt", `${esc(s.cod)} · ${esc(s.nom)} · ${esc(fechaCorta(p.x))}${p.ded ? " (año deducido)" : ""}: ${num(p.y)} ${esc(s.uni)}${p.dud ? " — dudoso" : ""}`)).join("") + "</g>"; }
    for (const f of fueraT) g += `<g class="sc${f.s.c}"><text x="${X(Date.parse(f.x)).toFixed(1)}" y="${T - 3}" text-anchor="middle" class="fuera">${esc(f.s.nom)} ${esc(f.v)}<title>${esc(f.s.cod)} · ${esc(f.s.nom)} · ${esc(fechaCorta(f.x))}: ${esc(f.v)} (fuera de la escala del laboratorio)</title></text></g>`;
    const n = conDatos.reduce((a, s) => a + s.pts.length, 0), solos = series.filter((s) => !s.pts.length && !s.fuera.length).map((s) => s.cod + " " + s.nom);
    const muestra = (pi) => `<svg class="ley" viewBox="0 0 30 12" width="30" height="12"><line x1="1" y1="6" x2="29" y2="6"${TRAZOS[pi % 4] ? ` stroke-dasharray="${TRAZOS[pi % 4]}"` : ""}/>${marca(pi % 4, 15, 6, "pt")}</svg>`;
    const lado = (i) => (i === 0 ? "eje izquierdo" : ejes.length === 2 ? "eje derecho" : `eje derecho ${i}`);
    const leyenda = `<div class="an-ley">${params.map((p) => `<span>${muestra(p.pi)} ${esc(p.nom)}${p.uni && p.uni !== "pH" ? " <small>" + esc(p.uni) + "</small>" : ""} <small class="note">(${lado(p.eje)})</small></span>`).join("")}` +
      `${sectores.map((x) => `<span class="sc${x.c}"><i class="sw"></i>${esc(x.cod)}</span>`).join("")}</div>`;
    return `<svg class="graf-an" viewBox="0 0 ${W} ${H}" role="img" aria-label="Evolución de ${esc(params.map((p) => p.nom).join(", "))} en ${esc(sectores.map((x) => x.cod).join(", "))}">${g}</svg>` + leyenda +
      `<p class="note">${n} valor(es)${n === 1 ? " — hay un solo análisis: no hay evolución que dibujar" : ""}${fueraT.length ? ` · arriba, con el color del sector: ${fueraT.length} valor(es) fuera de la escala del laboratorio (p. ej. «${esc(fueraT[0].s.nom)} ${esc(fueraT[0].v)}»), sin línea` : ""}${solos.length ? " · sin datos: " + esc(solos.join(", ")) : ""}. Punto hueco = año deducido; rojo = valor dudoso.</p>`;
  }

  /* Conecta los botones del panel; cambiar devuelve el nuevo estado a quien llama. */
  function conectar(el, estado, cambiar) {
    const alternar = (lista, v) => (lista.includes(v) ? (lista.length > 1 ? lista.filter((x) => x !== v) : lista) : lista.concat(v));
    const sel = (id) => { const c = el.querySelector(id); return c && c.dataset.sel ? c.dataset.sel.split(",") : []; };
    const c = el.querySelector("#anClases"); if (c) c.onclick = (e) => { const b = e.target.closest("[data-c]"); if (b) cambiar(Object.assign({}, estado, { clase: b.dataset.c, params: null, desde: "", hasta: "" })); };
    const p = el.querySelector("#anParams"); if (p) p.onclick = (e) => { const b = e.target.closest("[data-p]"); if (b) cambiar(Object.assign({}, estado, { params: alternar(sel("#anParams"), b.dataset.p), sectores: sel("#anSectores") })); };
    const s = el.querySelector("#anSectores"); if (s) s.onclick = (e) => { const b = e.target.closest("[data-s]"); if (b) cambiar(Object.assign({}, estado, { params: sel("#anParams"), sectores: alternar(sel("#anSectores"), b.dataset.s) })); };
    const base = () => ({ params: sel("#anParams"), sectores: sel("#anSectores") });
    const f = el.querySelector("#anFechas"); if (f) {
      f.onclick = (e) => { const b = e.target.closest("[data-r]"); if (b) cambiar(Object.assign({}, estado, base(), { desde: b.dataset.d, hasta: b.dataset.a })); };
      f.onchange = (e) => { if (e.target.id === "anDesde" || e.target.id === "anHasta") cambiar(Object.assign({}, estado, base(), { desde: f.querySelector("#anDesde").value, hasta: f.querySelector("#anHasta").value })); }; }
  }
  return { preparar, html, conectar };
})();
