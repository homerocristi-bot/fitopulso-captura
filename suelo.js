/* Panel «Suelo» de la ficha (instrucción 0012): las mediciones de FitoPocket ya hechas, para mirarlas, compararlas y conversar sobre ellas.
   - Datos: el respaldo de Medir (formato fitopulso_ng_paquete_v1) se carga una vez y queda en este teléfono, bajo el prefijo «fp-central»
     (se borra al salir de la sesión; el original sigue en Medir). La base guarda las mismas mediciones, pero sus funciones de lectura
     todavía entregan solo el texto, no los valores: por eso aquí solo se avisa cuántas faltan.
   - Lo medido y lo supuesto van separados: mover un control no cambia ninguna medición, ni la ficha, ni se guarda.
   - Bolsa (suelo removido) y terreno nunca se comparan entre sí; una repetición nunca se muestra como profundidad.
   - Aquí no se dan indicaciones de riego (la orientación, con sus reglas, está en orientacion.js y se ve en Clima), lavado ni fertilización. Los cálculos viven en suelo-calculo.js. */
window.FPSuelo = (function () {
  "use strict";
  const C = window.FPSueloCalculo, TZ = "America/Santiago", SEP = 30 * 6e4; // más de 30 min sin medir en un punto = otra visita
  const PARECIDO = { hum: 3, cambio: 5, temp: 1.5 }; // criterios provisorios de FitoPocket (FP-GUI-1 y FP-PRO-6), sin validar en terreno
  const VARS = { hum: { nombre: "Humedad", u: "%", d: 1, cambio: "puntos" }, ce: { nombre: "CE aparente", u: "dS/m", d: 3, cambio: "dS/m" }, temp: { nombre: "Temperatura", u: "°C", d: 1, cambio: "°C" } };
  const esc = (x) => String(x ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const esNum = (x) => typeof x === "number" && isFinite(x);
  const f = (x, d = 0) => (esNum(x) ? (Math.abs(x) < 0.5 * 10 ** -d ? 0 : x).toLocaleString("es-CL", { minimumFractionDigits: d, maximumFractionDigits: d }).replace("-", "−") : "sin dato");
  const signo = (x, d) => (x > 0 && f(x, d) !== f(0, d) ? "+" : "") + f(x, d);
  const fecha = (t, o) => new Date(t).toLocaleString("es-CL", { timeZone: TZ, hourCycle: "h23", ...o });
  const cuando = (t) => fecha(t, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }), hora = (t) => fecha(t, { hour: "2-digit", minute: "2-digit" }), dia = (t) => new Date(t).toLocaleDateString("en-CA", { timeZone: TZ });
  const media = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const lapso = (min) => (min < 60 ? `${min} min` : min < 2880 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${Math.round(min / 1440)} días`);

  /* ---- lo guardado en este teléfono (por persona y predio) ---- */
  const quien = () => { try { return (window.FPSesion && FPSesion.usuario()) || "sin-sesion"; } catch (e) { return "sin-sesion"; } };
  const k = (id) => `fp-central:suelo:${quien()}:${id}`;
  const leer = (id) => { try { return JSON.parse(localStorage.getItem(k(id))) || null; } catch (e) { return null; } };

  /* ---- respaldo de Medir → mediciones ---- */
  const canon = (v) => (Array.isArray(v) ? "[" + v.map(canon).join(",") + "]" : v && typeof v === "object" ? "{" + Object.keys(v).filter((x) => v[x] !== undefined).sort().map((x) => JSON.stringify(x) + ":" + canon(v[x])).join(",") + "}" : JSON.stringify(v));
  async function huella(r) { const { sha256, ...x } = r, b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canon(x))); return [...new Uint8Array(b)].map((n) => n.toString(16).padStart(2, "0")).join(""); }
  async function interpretar(txt) {
    let p; try { p = JSON.parse(txt); } catch (e) { throw new Error("El archivo no se puede leer."); }
    if (!p || p.formato !== "fitopulso_ng_paquete_v1" || !Array.isArray(p.hechos) || !Array.isArray(p.lugares)) throw new Error("No es un respaldo de mediciones de FitoPocket.");
    for (const r of [...p.hechos, ...p.lugares]) if (r.sha256 && r.sha256 !== await huella(r)) throw new Error("El respaldo está alterado o dañado; no se cargó nada.");
    const L = new Map(p.lugares.map((l) => [l.id, l])), subir = (id, nivel) => { let l = L.get(id), n = 0; while (l && l.nivel !== nivel && n++ < 6) l = L.get(l.padre); return l && l.nivel === nivel ? l : null; };
    const anulados = new Set((p.vinculos || []).filter((v) => v.relacion === "anula").map((v) => v.a_hecho).concat(p.hechos.filter((h) => h.tipo === "anulacion").map((h) => (h.datos || {}).anula)));
    const vivos = p.hechos.filter((h) => !anulados.has(h.id)), por = {};
    const caja = (predio) => (por[predio.id] = por[predio.id] || { nombre: predio.nombre || predio.codigo, generado: p.creado_en || null, mediciones: [], riegos: [], anuladas: 0 });
    const notas = new Map(), altas = new Map(); for (const h of vivos) { const d = h.datos || {}; if (h.tipo === "nota" && d.sobre) notas.set(d.sobre, [notas.get(d.sobre), h.texto].filter(Boolean).join(" · ")); if (d.evento === "alta_punto" && d.nota) altas.set(h.lugar_id, d.nota); }
    for (const h of p.hechos) {
      const d = h.datos || {}, predio = subir(h.lugar_id, "predio"); if (!predio) continue;
      if (h.tipo === "riego" && !anulados.has(h.id)) { const s = subir(h.lugar_id, "sector"); if (s) caja(predio).riegos.push({ id: h.id, sector_id: s.id, en: h.hecho_en, fuente: d.informado_por ? "informado por " + d.informado_por : d.fuente || "" }); }
      if (!/^medicion/.test(h.tipo) || !esNum(d.hum_raw)) continue;
      if (anulados.has(h.id)) { caja(predio).anuladas++; continue; }
      const s = subir(h.lugar_id, "sector"), pt = subir(h.lugar_id, "punto"), m = d.muestra || {}, bolsa = d.clase === "lectura_en_bolsa";
      caja(predio).mediciones.push({ id: h.id, en: h.hecho_en, sector_id: s && s.id, sector: s ? s.codigo : "sin sector", punto_id: pt && pt.id, punto: pt && pt.codigo, modo: bolsa ? "bolsa" : "campo",
        prof: !bolsa && esNum(d.prof) ? d.prof : null, muestra: bolsa && esNum(m.desde_cm) && esNum(m.hasta_cm) ? `${m.desde_cm}–${m.hasta_cm} cm` : null, rep: bolsa ? d.repeticion || null : null,
        hum_raw: d.hum_raw, ce_raw: d.ce_raw, temp_raw: d.temp_raw, hum: d.hum_raw / 10, ce: esNum(d.ce_raw) ? d.ce_raw / 1000 : null, temp: esNum(d.temp_raw) ? d.temp_raw / 10 : null,
        n: d.n_lecturas || null, instrumento: d.instrumento || null, calibracion: d.calibracion || null, autor: h.autor || null, refiere: m.analisis_referido || null, riego_min: esNum(d.riego_min) ? d.riego_min : null, hora: /estimada|calculada/.test(d.hora || "") ? d.hora : null, nota: [d.apreciacion_asesor, notas.get(h.id), pt && altas.get(pt.id)].filter(Boolean).join(" · ") });
    }
    return por;
  }
  /* Se suma a lo que ya había: cargar dos veces el mismo respaldo no duplica, y una medición anulada después se retira. */
  async function cargarArchivo(txt) {
    const por = await interpretar(txt), ids = Object.keys(por).filter((id) => por[id].mediciones.length); if (!ids.length) throw new Error("El respaldo no trae mediciones de suelo.");
    const p = JSON.parse(txt), fuera = new Set((p.vinculos || []).filter((v) => v.relacion === "anula").map((v) => v.a_hecho)), listos = [];
    for (const id of ids) { const ya = leer(id) || { mediciones: [], riegos: [] }, une = (a, b) => [...new Map([...a, ...b].map((x) => [x.id, x])).values()].filter((x) => !fuera.has(x.id));
      const antes = ya.mediciones.length, v = { ...por[id], mediciones: une(ya.mediciones, por[id].mediciones), riegos: une(ya.riegos, por[id].riegos) };
      try { localStorage.setItem(k(id), JSON.stringify(v)); } catch (e) { throw new Error("No queda espacio en el teléfono para guardarlo."); } listos.push({ id, nombre: v.nombre, total: v.mediciones.length, nuevas: v.mediciones.length - antes }); }
    return listos;
  }

  /* ---- visitas a un punto (terreno) y muestras (bolsa) ---- */
  function conjuntos(d) {
    const ms = [...d.mediciones].sort((a, b) => (a.en < b.en ? -1 : 1)), abiertos = new Map(), out = [];
    for (const m of ms) {
      const clave = m.modo === "bolsa" ? `b|${m.sector_id}|${m.muestra}|${dia(m.en)}` : `c|${m.punto_id || m.sector_id}`, x = abiertos.get(clave), t = Date.parse(m.en);
      const corta = x && m.modo === "campo" && (t - Date.parse(x.hasta) > SEP || d.riegos.some((r) => r.sector_id === m.sector_id && r.en > x.hasta && r.en <= m.en));
      if (x && !corta) { x.lecturas.push(m); x.hasta = m.en; continue; }
      const y = { id: m.id, modo: m.modo, en: m.en, hasta: m.en, sector_id: m.sector_id, sector: m.sector, punto_id: m.punto_id, punto: m.punto, muestra: m.muestra, lecturas: [m] }; abiertos.set(clave, y); out.push(y);
    }
    for (const x of out) {
      const g = new Map(); for (const m of x.lecturas) { const c = x.modo === "bolsa" ? x.muestra || "profundidad sin dato" : m.prof === null ? "sin dato" : m.prof; if (!g.has(c)) g.set(c, []); g.get(c).push(m); }
      x.capas = [...g].map(([prof, ls]) => ({ prof, ls, ...Object.fromEntries(["hum", "ce", "temp"].map((v) => [v, media(ls.map((l) => l[v]).filter(esNum))])) })).sort((a, b) => (esNum(a.prof) ? a.prof : 999) - (esNum(b.prof) ? b.prof : 999));
      const r = x.modo === "campo" ? d.riegos.filter((r) => r.sector_id === x.sector_id && r.en <= x.en).sort((a, b) => (a.en < b.en ? 1 : -1))[0] : null; x.riego = r ? { ...r, min: Math.round((Date.parse(x.en) - Date.parse(r.en)) / 6e4) } : x.modo === "campo" && x.lecturas[0].riego_min !== null ? { min: x.lecturas[0].riego_min, fuente: "según el equipo" } : null;
      // Medir guarda 20 y 30 cm como 10 al repetir un punto el mismo día (FP-GUI-1 §4)
      x.dudosa = x.modo === "campo" && x.capas.some((c) => c.prof === 10 && c.ls.length > 1) && !(x.capas.some((c) => c.prof === 20) && x.capas.some((c) => c.prof === 30));
    }
    return out.reverse();
  }
  const lugar = (x) => (x.punto && x.punto.startsWith(x.sector) ? x.punto : x.sector + (x.punto ? " · " + x.punto : "")), nombre = (x) => (x.modo === "bolsa" ? `${x.sector} · bolsa ${x.muestra || ""}` : lugar(x)) + `, ${cuando(x.en)}`;
  const capaTxt = (p) => (esNum(p) ? p + " cm" : p);

  /* ---- pantalla: lo medido ---- */
  const tag = (t, c = "st0") => `<span class="st ${c}">${esc(t)}</span>`;
  const tabla = (cab, cuerpo) => `<table class="tabla-cl"><thead><tr>${cab.map((x) => `<th scope="col">${x}</th>`).join("")}</tr></thead><tbody>${cuerpo}</tbody></table>`;
  const rango = (c, v) => { const xs = c.ls.map((l) => l[v]).filter(esNum); return xs.length > 1 ? `<small>${f(Math.min(...xs), VARS[v].d)} a ${f(Math.max(...xs), VARS[v].d)}</small>` : ""; };
  const reps = (c) => (c.ls.length > 1 ? `<small>promedio de ${c.ls.length}</small>` : "");
  function unaHtml(x) {
    return tabla([x.modo === "bolsa" ? "Muestra" : "Prof.", "Humedad (%)", "CE aparente (dS/m)", "Temp. (°C)"], x.capas.map((c) => `<tr data-capa="${esc(c.prof)}"><th scope="row">${esc(capaTxt(c.prof))}${reps(c)}</th>${["hum", "ce", "temp"].map((v) => `<td>${f(c[v], VARS[v].d)}${rango(c, v)}</td>`).join("")}</tr>`).join(""));
  }
  const grado = (d) => { const n = Math.round(Math.abs(d) * 10) / 10; return n < PARECIDO.hum ? 0 : n < PARECIDO.cambio ? 1 : 2; }; // mismos límites que orientacion.js
  const comparables = (a, b) => esNum(a.hum) && esNum(b.hum) && esNum(a.temp) && esNum(b.temp) && Math.abs(a.hum - b.hum) <= PARECIDO.hum && Math.abs(a.temp - b.temp) <= PARECIDO.temp;
  function dosHtml(a, b, v) {
    const V = VARS[v], profs = [...new Set([...a.capas, ...b.capas].map((c) => c.prof))].sort((x, y) => (esNum(x) ? x : 999) - (esNum(y) ? y : 999));
    const filas = profs.map((p) => { const x = a.capas.find((c) => c.prof === p), y = b.capas.find((c) => c.prof === p), hay = x && y && esNum(x[v]) && esNum(y[v]), d = hay ? y[v] - x[v] : null;
      const lee = !hay ? "falta una" : v === "hum" ? ["sin cambio distinguible", "dudoso, repetir", d > 0 ? "posible alza" : "posible baja"][grado(d)] : v === "ce" ? (comparables(x, y) ? "comparable" : "no comparable") : "";
      return `<tr data-capa="${esc(p)}"><th scope="row">${esc(capaTxt(p))}</th><td>${x ? f(x[v], V.d) + reps(x) : "—"}</td><td>${y ? f(y[v], V.d) + reps(y) : "—"}</td><td>${hay ? `<b>${signo(d, V.d)}</b>` : "—"}${lee ? `<small>${lee}</small>` : ""}</td></tr>`; }).join("");
    return tabla([a.modo === "bolsa" ? "Muestra" : "Prof.", `A <small>${esc(cuando(a.en))}</small>`, `B <small>${esc(cuando(b.en))}</small>`, `${a.modo === "bolsa" || a.sector_id !== b.sector_id ? "Diferencia" : "Cambio"} (${V.cambio})`], filas);
  }
  /* Perfil: profundidad hacia abajo, valor hacia el lado. A hueco y punteado, B lleno. */
  function perfilSvg(a, b, v, s) {
    const capas = (x) => (x ? x.capas.filter((c) => esNum(c.prof) && esNum(c[v])) : []), A = capas(a), B = capas(b); if (A.length < 2 && B.length < 2) return "";
    const marcas = s && v === "hum" ? [["PMP est.", 100 * s.pmp], ["CC est.", 100 * s.cc]] : [], xs = [...A, ...B].map((c) => c[v]).concat(marcas.map((m) => m[1])), W = 340, H = 190, L = 44, T = 24, piso = Math.max(30, ...[...A, ...B].map((c) => c.prof)) + 5;
    let x0 = Math.min(...xs), x1 = Math.max(...xs); const m = Math.max((x1 - x0) * 0.12, v === "ce" ? 0.05 : 1); x0 = Math.max(0, x0 - m); x1 += m;
    const X = (n) => L + (n - x0) / (x1 - x0) * (W - L - 14), Y = (p) => T + p / piso * (H - T - 24), d = v === "ce" ? 2 : 0;
    const serie = (cs, cls, hueco) => (cs.length ? `<g class="${cls}"><path class="ln" d="${cs.map((c, i) => `${i ? "L" : "M"}${X(c[v]).toFixed(1)},${Y(c.prof).toFixed(1)}`).join(" ")}"${hueco ? ' stroke-dasharray="6 4"' : ""}/>${cs.map((c) => `<circle class="${hueco ? "pt-ded" : "pt"}" cx="${X(c[v]).toFixed(1)}" cy="${Y(c.prof).toFixed(1)}" r="4.5"/>`).join("")}</g>` : "");
    return `<svg class="graf-an" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(VARS[v].nombre)} según la profundidad">` + [...new Set([...A, ...B].map((c) => c.prof))].map((p) => `<line class="rej" x1="${L}" x2="${W - 14}" y1="${Y(p)}" y2="${Y(p)}"/><text x="${L - 6}" y="${Y(p) + 4}" text-anchor="end">${p} cm</text>`).join("") +
      marcas.map(([t, n]) => `<line class="eje" x1="${X(n)}" x2="${X(n)}" y1="${T}" y2="${H - 24}" stroke-dasharray="2 3"/><text x="${X(n)}" y="${T - 6}" text-anchor="middle">${t}</text>`).join("") + `<line class="eje" x1="${L}" x2="${W - 14}" y1="${H - 24}" y2="${H - 24}"/><text x="${L}" y="${H - 8}">${f(x0, d)}</text><text x="${(L + W - 14) / 2}" y="${H - 8}" text-anchor="middle">${esc(VARS[v].nombre)} (${VARS[v].u})</text><text x="${W - 14}" y="${H - 8}" text-anchor="end">${f(x1, d)}</text>` +
      (b ? serie(A, "sc1", true) + serie(B, "sc0", false) : serie(A, "sc0", false)) + `</svg>` + (b ? '<div class="an-ley"><span class="sc1"><i class="sw"></i>A, punto hueco</span><span class="sc0"><i class="sw"></i>B, punto lleno</span></div>' : "");
  }
  /* Evolución de un mismo punto: una línea por profundidad, con sus riegos anotados. */
  function evolucionSvg(xs, riegos, v) {
    const ps = [10, 20, 30].concat([...new Set(xs.flatMap((x) => x.capas.map((c) => c.prof)).filter((p) => esNum(p) && ![10, 20, 30].includes(p)))]), series = ps.map((p, i) => ({ p, i, pts: xs.flatMap((x) => x.capas.filter((c) => c.prof === p && esNum(c[v])).map((c) => [Date.parse(x.en), c[v]])).sort((a, b) => a[0] - b[0]) })).filter((s) => s.pts.length);
    const ts = series.flatMap((s) => s.pts.map((q) => q[0])), ys = series.flatMap((s) => s.pts.map((q) => q[1])); if (new Set(ts).size < 2) return "";
    const t0 = Math.min(...ts), t1 = Math.max(...ts), W = 340, H = 200, L = 40, T = 22, d = v === "ce" ? 2 : 0; let y0 = Math.min(...ys), y1 = Math.max(...ys); const m = Math.max((y1 - y0) * 0.12, v === "ce" ? 0.05 : 1); y0 = Math.max(0, y0 - m); y1 += m;
    const X = (t) => L + 6 + (t - t0) / (t1 - t0) * (W - L - 22), Y = (n) => H - 24 - (n - y0) / (y1 - y0) * (H - 24 - T);
    return `<svg class="graf-an" viewBox="0 0 ${W} ${H}" role="img" aria-label="Evolución de ${esc(VARS[v].nombre)} en el mismo punto"><text x="4" y="12">${esc(VARS[v].nombre)} (${VARS[v].u})</text><line class="eje" x1="${L}" x2="${L}" y1="${T}" y2="${H - 24}"/><line class="eje" x1="${L}" x2="${W - 10}" y1="${H - 24}" y2="${H - 24}"/><text x="${L - 4}" y="${Y(y1) + 8}" text-anchor="end">${f(y1, d)}</text><text x="${L - 4}" y="${Y(y0)}" text-anchor="end">${f(y0, d)}</text><text x="${L}" y="${H - 8}">${esc(cuando(t0))}</text><text x="${W - 10}" y="${H - 8}" text-anchor="end">${esc(cuando(t1))}</text>` +
      riegos.filter((r) => Date.parse(r.en) >= t0 && Date.parse(r.en) <= t1).map((r) => `<line class="eje" stroke-dasharray="2 3" x1="${X(Date.parse(r.en))}" x2="${X(Date.parse(r.en))}" y1="${T}" y2="${H - 24}"/><text x="${X(Date.parse(r.en))}" y="${T - 2}" text-anchor="middle">riego</text>`).join("") +
      series.map((s) => `<g class="sc${s.i % 8}"><path class="ln" d="${s.pts.map((q, i) => `${i ? "L" : "M"}${X(q[0]).toFixed(1)},${Y(q[1]).toFixed(1)}`).join(" ")}"/>${s.pts.map((q) => `<circle class="pt" r="4" cx="${X(q[0]).toFixed(1)}" cy="${Y(q[1]).toFixed(1)}"/>`).join("")}</g>`).join("") + `</svg><div class="an-ley">${series.map((s) => `<span class="sc${s.i % 8}"><i class="sw"></i>${s.p} cm</span>`).join("")}</div>`;
  }
  const originales = (x) => `<table class="tabla-cl"><thead><tr><th scope="col">${x.modo === "bolsa" ? "Repetición" : "Prof."}</th><th scope="col">Hora</th><th scope="col">Hum. %</th><th scope="col">CE</th><th scope="col">°C</th></tr></thead><tbody>${x.lecturas.map((m) => `<tr data-id="${esc(m.id)}"><th scope="row">${x.modo === "bolsa" ? esc(m.rep || "sin dato") : esc(capaTxt(m.prof === null ? "sin dato" : m.prof))}</th><td>${esc(hora(m.en))}</td><td>${f(m.hum, 1)}</td><td>${f(m.ce, 3)}</td><td>${f(m.temp, 1)}</td></tr>`).join("")}</tbody></table>`;
  function contexto(x, cual = "", metodo = false) {
    const m = x.lecturas[0], notas = [...new Set(x.lecturas.map((l) => l.nota).filter(Boolean))], ns = [...new Set(x.lecturas.map((l) => l.n).filter(Boolean))], cal = [...new Set(x.lecturas.map((l) => l.calibracion).filter(Boolean))], ins = [...new Set(x.lecturas.map((l) => l.instrumento).filter(Boolean))];
    const bolsa = x.modo === "bolsa", de = cual ? `<b>${cual}</b>` : "";
    if (metodo) return `<p class="note">${de}${bolsa ? "Suelo removido: no representa la humedad ni la CE del sector en terreno. " : ""}Sonda ${ins.length ? esc(ins.join(", ")) : "sin dato"}, calibración ${cal.length ? esc(cal.join(", ")) : "sin dato"}${ns.length ? `; cada valor es la última de ${ns.join(" o ")} lecturas seguidas` : ""}.${m.refiere ? ` Anotado al medir: «${esc(m.refiere)}».` : ""}${x.dudosa ? " Medir puede guardar 20 y 30 cm como 10 al repetir un punto el mismo día." : ""}</p>`;
    return `<p class="note">${de}${bolsa ? tag("suelo en bolsa", "st2") + " No representa el terreno." : tag("medido en terreno", "st1") + (x.riego ? ` Último riego: ${lapso(x.riego.min)} antes${x.riego.fuente ? " (" + esc(x.riego.fuente) + ")" : ""}.` : " Riego previo: sin dato.")}${m.hora ? ` <b>Hora ${esc(m.hora)}</b>, no exacta.` : ""}${notas.length ? ` Nota: «${esc(notas.join(" · "))}».` : ""}</p>` +
      (x.dudosa ? '<p class="warn" data-c="dudosa">Dato dudoso: más de una lectura a 10 cm. Revisar antes de usarlo.</p>' : "");
  }

  /* ---- pantalla: lo supuesto ---- */
  function sueloDe(S) {
    if (S.proc === "medida") { const a = S.arena, c = S.arcilla; if (esNum(a) && esNum(c) && a >= 0 && c >= 0 && a + c <= 100) return { ...C.suelo(a, c), nombre: `${f(a)} % arena, ${f(c)} % arcilla` }; return null; }
    const t = C.TEXTURAS.find((x) => x.id === S.tex); return t ? { ...C.suelo(t.arena, t.arcilla), nombre: t.nombre } : null;
  }
  const PROC = { supuesta: "supuesta para probar", informada: "informada, sin análisis", medida: "medida en laboratorio" };
  function escalaHtml(c, s, letra) {
    const h = c.hum / 100, a = C.agua(h, s), pc = (x) => (100 * Math.max(0, Math.min(1, x / s.phi))).toFixed(1), ad = Math.round(100 * a.disponible);
    const lee = a.sobrePoros ? "Más agua que poros: revisa la textura o la lectura." : a.sobreCC > 0.0005 ? `<b>Sobre CC</b>: ${f(100 * a.sobreCC, 1)} puntos de excedente.` : a.bajoPMP > 0.0005 ? `<b>Bajo PMP</b>: faltan ${f(100 * a.bajoPMP, 1)} puntos para llegar a PMP.` : "Entre PMP y CC.";
    return `<div class="escala" data-capa="${esc(c.prof)}"><p><b>${letra ? letra + " · " : ""}${esc(capaTxt(c.prof))}</b>: ${f(c.hum, 1)} % de humedad. Agua disponible estimada <b data-c="ad">${f(ad)} %</b>${a.rango ? ` <span class="note">(entre ${f(Math.round(100 * a.rango[0]))} y ${f(Math.round(100 * a.rango[1]))} por el error del modelo)</span>` : ' <span class="note">(sin rango fiable: esta textura retiene muy poca agua)</span>'}. Aire ${f(100 * a.aire, 1)} %. ${lee}</p>
      <div class="barra" aria-hidden="true"><i class="util" style="left:${pc(s.pmp)}%;width:${(pc(s.cc) - pc(s.pmp)).toFixed(1)}%"></i><i class="aqui" style="left:${pc(h)}%"></i></div></div>`;
  }
  function texturaHtml(S, a, b) {
    const s = sueloDe(S), xs = b ? [["A", a], ["B", b]] : [["", a]];
    return `<p class="note">${tag("supuesto", "st0")} Cambiar la textura no cambia la medición ni se guarda. Textura del sector en la ficha: no registrada aquí.</p>
      <div class="row"><label>Textura <select data-c="tex"><option value="">No se sabe</option>${C.TEXTURAS.map((t) => `<option value="${t.id}"${S.tex === t.id ? " selected" : ""}>${t.nombre}</option>`).join("")}</select></label>
      <label>De dónde sale <select data-c="proc">${Object.entries(PROC).map(([i, t]) => `<option value="${i}"${S.proc === i ? " selected" : ""}>${t}</option>`).join("")}</select></label></div>` +
      (S.proc === "medida" ? `<form data-c="granulo" class="row" onsubmit="return false"><label>Arena % <input type="text" inputmode="decimal" name="arena" value="${esNum(S.arena) ? f(S.arena) : ""}"></label><label>Arcilla % <input type="text" inputmode="decimal" name="arcilla" value="${esNum(S.arcilla) ? f(S.arcilla) : ""}"></label><button class="b">Usar</button></form>` : "") +
      (!s ? `<p data-c="sin-textura">${S.proc === "medida" ? "Escribe la arena y la arcilla del análisis (suman 100 % o menos)." : "Sin textura no se puede decir si el suelo está húmedo o seco: el mismo 25 % es distinto en arena y en arcilla."}</p>` :
        `<div data-c="agua">${xs.map(([l, x]) => x.capas.filter((c) => esNum(c.hum)).map((c) => escalaHtml(c, s, l)).join("")).join("")}</div>
        <p class="note">${esc(s.nombre)} (${PROC[S.proc]}): PMP ${f(100 * s.pmp, 1)} %, CC ${f(100 * s.cc, 1)} %, poros ${f(100 * s.phi, 1)} %. Son valores estimados por textura con 2 % de materia orgánica, no medidos: CC puede errar unos 5 puntos y PMP unos 2. La misma textura se aplica a todas las profundidades, y la sonda no está calibrada para este suelo.${a.modo === "bolsa" ? " <b>En una bolsa el suelo está suelto: sirve para conversar, no para saber cómo está el sector.</b>" : ""}</p>
        <p class="note"><b>Agua disponible estimada = (humedad − PMP) ÷ (CC − PMP)</b>: 0 % es marchitez y 100 % es capacidad de campo. Medir usa otra escala, la reserva sobre el umbral de riego, donde 0 % es el momento de regar: no compares los dos porcentajes. La pantalla de FitoPocket corta en 0 y 100 %: 118 % aquí y 100 % allá pueden ser el mismo cálculo. ${esc(C.VERSION)}.</p>`);
  }
  const base = (S, a, b) => { const x = b || a, cs = x.capas.filter((c) => esNum(c.hum) && c.hum > 0); return cs.find((c) => String(c.prof) === S.capa) || cs[0] || null; };
  /* Concentración relativa con la misma sal: humedad de partida ÷ humedad final. Un riego largo frente a cuatro cortos con la misma pérdida total. */
  function salSvg(h0, h1) {
    const W = 340, H = 150, L = 34, T = 16, N = 4, maxX = h0 / h1, Y = (v) => H - 22 - (v - 1) / (maxX - 1) * (H - 22 - T), X = (t) => L + t * (W - L - 10);
    const curva = (n) => { let p = ""; for (let i = 0; i < n; i++) for (let j = 0; j <= 12; j++) { const h = h0 - (h0 - h1) / n * j / 12; p += `${p ? "L" : "M"}${X((i + j / 12) / n).toFixed(1)},${Y(h0 / h).toFixed(1)} `; } return p; };
    return `<svg class="graf-an" viewBox="0 0 ${W} ${H}" role="img" aria-label="Concentración de la sal entre riegos"><line class="eje" x1="${L}" x2="${L}" y1="${T}" y2="${H - 22}"/><line class="eje" x1="${L}" x2="${W - 10}" y1="${H - 22}" y2="${H - 22}"/><text x="${L - 4}" y="${T + 6}" text-anchor="end">×${f(maxX, 1)}</text><text x="${L - 4}" y="${H - 22}" text-anchor="end">×1</text><text x="${(L + W) / 2}" y="${H - 6}" text-anchor="middle">tiempo (mismo gasto total de agua)</text><g class="sc2"><path class="ln" d="${curva(1)}"/></g><g class="sc1"><path class="ln" d="${curva(N)}"/></g></svg>
      <div class="an-ley"><span class="sc2"><i class="sw"></i>un riego: llega a ×${f(maxX, 2)}</span><span class="sc1"><i class="sw"></i>repartido en ${N}: llega a ×${f(h0 / (h0 - (h0 - h1) / N), 2)}</span></div>`;
  }
  function salResultado(S, c) {
    const h0 = c.hum, h1 = S.h1 ?? h0, x = h0 / h1, igual = Math.abs(h1 - h0) < 0.05;
    return `<p data-c="factor">${igual ? "Mueve la humedad para ver qué pasa con la misma cantidad de sal." : x > 1 ? `Si baja de ${f(h0, 1)} % a ${f(h1, 1)} %, la misma sal queda en menos agua: <b>${f(x, 2)} veces más concentrada</b>.` : `Si sube de ${f(h0, 1)} % a ${f(h1, 1)} %, la misma sal se reparte en más agua: queda al <b>${f(100 * x)} %</b> de la concentración, sin contar la sal que traiga el riego.`}</p>` + (x > 1.02 ? salSvg(h0, h1) : "");
  }
  function salesHtml(S, a, b) {
    const c = base(S, a, b); if (!c) return '<p class="note">Sin humedad medida para simular.</p>';
    const cs = (b || a).capas.filter((x) => esNum(x.hum) && x.hum > 0), h1 = S.h1 ?? c.hum;
    return `<p>${tag("medido", "st1")} CE aparente ${f(c.ce, 3)} dS/m con ${f(c.hum, 1)} % de humedad y ${f(c.temp, 1)} °C (${esc(nombre(b || a))}, ${esc(capaTxt(c.prof))}).</p>
      <p class="note">La CE aparente mezcla sal, agua, temperatura y suelo. Solo se compara entre lecturas con humedad y temperatura parecidas (hasta ${PARECIDO.hum} puntos y ${f(PARECIDO.temp, 1)} °C, criterio provisorio) y, mejor, en el mismo punto y profundidad.</p>` +
      (cs.length > 1 ? `<div class="chips" data-c="capas">${cs.map((x) => `<button class="chip" data-capa="${esc(x.prof)}" aria-pressed="${x === c}">${esc(capaTxt(x.prof))}</button>`).join("")}</div>` : "") +
      `<p>${tag("simulación", "st0")} <label><span>¿Y si la humedad fuera <b data-c="h1">${f(h1, 1)}</b> %?</span> <input type="range" data-c="sim" min="5" max="50" step="0.5" value="${h1}" aria-label="Humedad supuesta"></label></p><div class="row"><button class="b" data-c="volver-sim">Volver a lo medido</button></div>
      <div data-c="sal">${salResultado(S, c)}</div>
      <p class="note"><b>Regla usada:</b> la cantidad de sal no cambia. No incluye lavado, absorción por la planta, precipitación, sal que aporta el riego o el fertilizante, ni agua que entra o sale por los lados. Por eso muestra la dirección, no el valor real.</p>
      <p class="note"><b>Frecuencia:</b> con el mismo gasto de agua, regar más seguido deja secar menos entre riegos y la concentración sube menos. <b>Redistribución:</b> el agua arrastra sal hacia el borde del bulbo y hacia abajo, y se junta donde el suelo más se seca. Un punto no lo muestra: hay que comparar 10, 20 y 30 cm y distintas distancias al gotero.</p>
      <p class="note"><b>Ojo con la sonda:</b> si el suelo se seca, puede leer menos CE aunque la sal quede más concentrada. Una CE aparente más baja no significa menos sal.</p>
      <p class="warn" data-c="pendiente"><b>CE del agua del suelo y CE normalizada: pendientes de corregir.</b> El cálculo actual del equipo tiene un error conocido y no se muestra aquí. Tampoco uses esas cifras de la pantalla de FitoPocket para decidir riego, lavado, fertilización ni diagnóstico. Para la sal, la referencia es el extracto de laboratorio.</p>`;
  }

  /* ---- laboratorio y base: se relacionan por sector, fecha y análisis; si no hay, se dice ---- */
  async function relacionados(id, sector, d) {
    const rpc = window.__central && window.__central.rpc; if (!rpc) return "";
    let t = "";
    try { const { datos } = await rpc("app_linea", { p_lugar: id, p_limite: 400 }), aqui = new Set(d ? d.mediciones.map((m) => m.id) : []), falta = (datos || []).filter((x) => /^medicion/.test(x.tipo) && !x.corregido && !aqui.has(x.id)).length;
      if (falta) t += `<p class="note" data-c="falta">La base tiene ${falta} ${falta === 1 ? "medición" : "mediciones"} de este predio cuyos valores no están en este teléfono: por ahora la base entrega solo su texto. Se ven aquí al cargar su respaldo.</p>`; } catch (e) {}
    if (!sector) return t;
    try { const { datos } = await rpc("app_analisis", { p_predio: id }), P = window.FPAnalisis && FPAnalisis.preparar(datos), xs = P ? P.filas.filter((x) => x.clase === "suelo" && x.lugar_id === sector.id).sort((a, b) => (a.fecha < b.fecha ? 1 : -1)).slice(0, 3) : [];
      t += xs.length ? `<p class="note" data-c="lab"><b>Laboratorio, suelo de ${esc(sector.codigo)}:</b> ${xs.map((x) => `${esc(x.fecha)}${x.anioConfirmado ? "" : " (año deducido)"}, CE ${x.par.ce == null ? "sin dato" : (esNum(x.par.ce) ? f(x.par.ce, 2) : esc(x.par.ce)) + " " + esc(x.unidad.ce)}`).join("; ")}. Tipo de extracto: no indicado en la base. No es la misma medida que la CE aparente de la sonda.</p>` : `<p class="note" data-c="lab"><b>Laboratorio:</b> sin análisis de suelo de ${esc(sector.codigo)} en la base.</p>`;
    } catch (e) { t += `<p class="note" data-c="lab"><b>Laboratorio:</b> no se pudo consultar ahora.</p>`; }
    return t;
  }

  /* ---- panel ---- */
  const estados = new Map(), turnos = new WeakMap(); // lo elegido dura mientras la app está abierta; nunca se guarda
  async function mostrar(el, predio, sectorId) {
    const turno = {}; turnos.set(el, turno); const vigente = () => turnos.get(el) === turno;
    if (!predio || !predio.id || predio.id === "varios" || predio.id === "otro") { el.innerHTML = '<p class="note">Elige un predio para ver sus mediciones de suelo.</p>'; return; }
    const id = predio.id, d = leer(id), S = estados.get(k(id)) || { v: "hum", proc: "supuesta", tex: "" }; estados.set(k(id), S);
    const cs = d ? conjuntos(d) : [], sectores = [...new Map(cs.map((x) => [x.sector_id, { id: x.sector_id, codigo: x.sector }])).values()].sort((x, y) => (+x.codigo.replace(/\D/g, "") || 0) - (+y.codigo.replace(/\D/g, "") || 0));
    if (sectorId !== undefined && S.pedido !== sectorId) { S.pedido = sectorId; S.sector = sectores.some((x) => x.id === sectorId) ? sectorId : ""; S.a = S.b = null; S.h1 = null; }
    const cargar = `<label class="b">Cargar mediciones (respaldo de Medir)<input type="file" data-c="archivo" accept=".json,application/json"></label>`, pie = '<p class="note" data-c="msg" role="status"></p><div data-c="rel"></div>';
    const msg = (t) => { const m = el.querySelector('[data-c="msg"]'); if (m) m.textContent = t; };
    const q = (c) => el.querySelector(`[data-c="${c}"]`);
    const conArchivo = () => { q("archivo").onchange = async (e) => { const a = e.target.files[0]; if (!a) return;
      try { const r = await cargarArchivo(await a.text()); if (!vigente()) return; const mio = r.find((x) => x.id === id); if (!mio) { msg(`Ese respaldo es de ${r.map((x) => x.nombre).join(", ")}, no de ${predio.nombre}. Quedó guardado en ese predio.`); return; }
        S.a = S.b = null; S.h1 = null; await mostrar(el, predio); const m = el.querySelector('[data-c="msg"]'); if (m) m.textContent = mio.nuevas ? `${mio.nuevas === 1 ? "Cargada 1 medición nueva" : `Cargadas ${mio.nuevas} mediciones nuevas`}; hay ${mio.total} en total.` : `Sin mediciones nuevas: las ${mio.total} ya estaban.`; } catch (err) { if (vigente()) msg(err.message); } e.target.value = ""; }; };
    const pedido = S.pedido && !sectores.some((x) => x.id === S.pedido) && window.__central && ((window.__central.predio() || {}).sectores || []).find((x) => x.id === S.pedido);
    if (!cs.length) { el.innerHTML = `<div class="clima suelo"><h3>Suelo · ${esc(predio.nombre)}</h3><p data-c="vacio">Este teléfono no tiene mediciones de FitoPocket de este predio.</p>${cargar}${pie}</div>`; conArchivo(); const t = await relacionados(id, pedido || null, null); if (vigente() && q("rel")) q("rel").innerHTML = t; return; }

    function pintar() {
      const ver = cs.filter((x) => !S.sector || x.sector_id === S.sector), a0 = ver.find((x) => x.id === S.a) || ver[0]; S.a = a0.id;
      const pares = cs.filter((x) => x.modo === a0.modo && x.id !== a0.id); const b0 = pares.find((x) => x.id === S.b) || null; if (!b0) S.b = null;
      const [a, b] = !b0 ? [a0, null] : a0.en <= b0.en ? [a0, b0] : [b0, a0]; // A es siempre la más antigua
      const sector = sectores.find((x) => x.id === (S.sector || a0.sector_id)), previa = !b0 && a0.modo === "campo" && cs.find((x) => x.modo === "campo" && x.sector_id === a0.sector_id && x.en < a0.en);
      const abiertos = [...el.querySelectorAll("details[open][data-d]")].map((x) => x.dataset.d), s = sueloDe(S), mismos = cs.filter((x) => x.modo === "campo" && x.punto_id && x.punto_id === a0.punto_id);
      const riegos = b ? d.riegos.filter((r) => r.sector_id === b.sector_id && r.en > a.hasta && r.en <= b.en) : [], evo = mismos.length > 1 ? evolucionSvg(mismos, d.riegos.filter((r) => r.sector_id === a0.sector_id), S.v) : "";
      const avisos = !b ? [] : [a.sector_id !== b.sector_id ? "Son sectores distintos: no es un cambio." : a.modo === "campo" && a.punto_id !== b.punto_id ? "Son dos puntos distintos: parte de la diferencia puede ser del lugar." : "", a.lecturas[0].instrumento !== b.lecturas[0].instrumento ? "Se midió con sondas distintas." : "", a.modo === "campo" && a.sector_id === b.sector_id ? (riegos.length ? `Entre ambas hay ${riegos.length === 1 ? "un riego anotado" : riegos.length + " riegos anotados"}: ${riegos.map((r) => cuando(r.en)).join(", ")}.` : "No hay un riego anotado entre ambas.") : ""].filter(Boolean);
      const op = (x, sel) => `<option value="${esc(x.id)}"${sel ? " selected" : ""}>${esc(nombre(x))}</option>`, clima = window.FPClima && FPClima.resumen ? FPClima.resumen(id) : "";
      const ctx = (m) => (!b ? contexto(a, "", m) : contexto(a, "", m) === contexto(b, "", m) ? contexto(a, "A y B: ", m) : contexto(a, "A: ", m) + contexto(b, "B: ", m));
      el.innerHTML = `<div class="clima suelo"><h3>Suelo · ${esc(predio.nombre)}</h3><p class="note">Lo que midió FitoPocket. No es una indicación de riego.</p>` +
        (pedido ? `<p class="note" data-c="sin-sector">Sin mediciones en ${esc(pedido.codigo)}; se muestran las del predio.</p>` : "") +
        (sectores.length > 1 ? `<div class="chips" data-c="sectores"><button class="chip" data-s="" aria-pressed="${!S.sector}">Todos</button>${sectores.map((x) => `<button class="chip" data-s="${esc(x.id)}" aria-pressed="${S.sector === x.id}">${esc(x.codigo)}</button>`).join("")}</div>` : "") +
        `<label>Medición <select data-c="a">${ver.map((x) => op(x, x === a0)).join("")}</select></label>` +
        (pares.length ? `<label>Comparar con <select data-c="b"><option value="">nada</option>${pares.map((x) => op(x, x === b0)).join("")}</select></label>` : "") +
        (previa ? `<div class="row"><button class="b" data-c="antes" data-b="${esc(previa.id)}">Comparar con la anterior: ${esc(lugar(previa))}, ${esc(cuando(previa.en))}</button></div>` : "") +
        (b ? `<div data-c="medido"><p><b>A</b> ${esc(nombre(a))}<br><b>B</b> ${esc(nombre(b))}</p>` : '<div data-c="medido">') +
        (b || evo || a0.capas.length > 1 ? `<div class="chips" data-c="vars">${Object.entries(VARS).map(([i, V]) => `<button class="chip" data-v="${i}" aria-pressed="${S.v === i}">${V.nombre}</button>`).join("")}</div>` : "") +
        (b ? dosHtml(a, b, S.v) : unaHtml(a)) + perfilSvg(a, b, S.v, s) +
        avisos.map((x) => `<p class="note" data-c="aviso">${esc(x)}</p>`).join("") + ctx(false) + "</div>" +
        `<details class="more" data-d="fund"><summary>Fundamentos y metodología</summary>` +
        (b && S.v === "hum" ? `<p class="note">Menos de ${PARECIDO.hum} puntos no se distingue del error de la sonda; de ${PARECIDO.hum} a menos de ${PARECIDO.cambio} es dudoso; ${PARECIDO.cambio} o más es un posible cambio. Criterio provisorio de FitoPocket, probado en bolsa y no en terreno.</p>` : b && S.v === "ce" ? `<p class="note">«No comparable»: cambió la humedad más de ${PARECIDO.hum} puntos o la temperatura más de ${f(PARECIDO.temp, 1)} °C, y eso mueve la CE aunque haya la misma sal.</p>` : "") +
        ctx(true) + "</details>" +
        (evo ? `<details class="more" data-d="evo"><summary>Evolución de ${esc(a0.punto)}</summary>${evo}</details>` : "") +
        `<details class="more" data-d="orig"><summary>Lecturas originales (${a.lecturas.length + (b ? b.lecturas.length : 0)})</summary>${b ? "<p><b>A</b></p>" : ""}${originales(a)}${b ? `<p><b>B</b></p>${originales(b)}` : ""}</details>` +
        `<details class="more" data-d="tex"><summary>Según la textura: agua disponible estimada y aire</summary><div data-c="textura">${texturaHtml(S, a, b)}</div></details>` +
        `<details class="more" data-d="sal"><summary>Sales: qué pasa si se seca o se moja</summary><div data-c="sales">${salesHtml(S, a, b)}</div></details>` +
        (clima ? `<p class="note" data-c="clima">${esc(clima)}</p>` : "") + `<div class="row">${cargar}</div>` + (d.anuladas ? `<p class="note">${d.anuladas} ${d.anuladas === 1 ? "medición anulada" : "mediciones anuladas"} en Medir: no se muestran.</p>` : "") + pie + "</div>";
      for (const x of el.querySelectorAll("details[data-d]")) if (abiertos.includes(x.dataset.d)) x.open = true;
      conArchivo();
      const pone = (n) => { Object.assign(S, n); pintar(); };
      if (q("sectores")) q("sectores").onclick = (e) => { const x = e.target.closest("[data-s]"); if (x) pone({ sector: x.dataset.s, a: null, b: null, h1: null }); };
      q("a").onchange = (e) => pone({ a: e.target.value, b: null, h1: null }); if (q("b")) q("b").onchange = (e) => pone({ b: e.target.value, h1: null }); if (q("antes")) q("antes").onclick = () => pone({ b: q("antes").dataset.b, h1: null });
      if (q("vars")) q("vars").onclick = (e) => { const x = e.target.closest("[data-v]"); if (x) pone({ v: x.dataset.v }); };
      q("tex").onchange = (e) => pone({ tex: e.target.value, proc: S.proc === "medida" ? "supuesta" : S.proc }); q("proc").onchange = (e) => pone({ proc: e.target.value });
      if (q("granulo")) q("granulo").onsubmit = (e) => { e.preventDefault(); const n = (c) => { const t = q("granulo").elements[c].value.trim().replace(",", "."); return t ? Number(t) : NaN; }; pone({ arena: n("arena"), arcilla: n("arcilla") }); };
      if (q("capas")) q("capas").onclick = (e) => { const x = e.target.closest("[data-capa]"); if (x) pone({ capa: x.dataset.capa, h1: null }); };
      const capa = base(S, a, b); if (q("sim")) q("sim").oninput = (e) => { S.h1 = +e.target.value; q("h1").textContent = f(S.h1, 1); q("sal").innerHTML = salResultado(S, capa); };
      if (q("volver-sim")) q("volver-sim").onclick = () => pone({ h1: null });
      const clave = sector && sector.id; relacionados(id, sector, d).then((t) => { if (vigente() && q("rel") && (S.sector || a0.sector_id) === clave && S.a === a0.id) q("rel").innerHTML = t; });
    }
    pintar();
  }

  /* Acceso desde la captura: se abre encima y al cerrar todo sigue igual. */
  const dlg = document.getElementById("dlgSuelo"), btn = document.getElementById("suelo");
  if (dlg && btn) {
    btn.onclick = () => { const s = document.getElementById("predio"), sec = window.__fp && window.__fp.sel ? window.__fp.sel().sector : ""; dlg.showModal(); dlg.scrollTop = 0; mostrar(document.getElementById("sueloIn"), s.value ? { id: s.value, nombre: s.selectedOptions[0].textContent } : null, /^sec_/.test(sec || "") ? sec : ""); };
    document.getElementById("sueloCerrar").onclick = () => dlg.close();
  }
  return { mostrar, cargarArchivo, interpretar, conjuntos, medidos: (id) => { const d = leer(id); return d ? conjuntos(d) : []; } };
})();
