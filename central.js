/* NG-INT-3 + NG-ENT-1 + NG-UNI · Ficha del predio sobre el núcleo ng: Inicio del día, Buscar y Ficha, y «Enviar por WhatsApp».
   Solo LEE el núcleo con las funciones public.app_* (RLS de ng con los permisos de quien entra). No escribe en la base.
   Sin señal muestra la última consulta guardada en este teléfono, con su hora. Las consultas guardadas son de UNA persona:
   llevan su usuario en la clave, se borran al salir, y en este teléfono no puede entrar otra persona sin borrar sus datos.
   El predio y el sector son los mismos elegidos arriba para la captura (una sola elección). */
(function () {
  const VERSION = "central 2026.12.28-u22";
  const API = FPSesion.API_BASE, CLAVE = FPSesion.CLAVE_PUBLICA; // clave publicable del proyecto (no secreta)
  const $ = (id) => document.getElementById(id);
  const esc = (x) => String(x ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fecha = (s) => { if (!s) return ""; const d = new Date(s); return isNaN(d) ? s : d.toLocaleDateString("es-CL", { day: "2-digit", month: "short", year: "numeric", timeZone: "America/Santiago" }); };
  const hora = (s) => new Date(s).toLocaleString("es-CL", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "America/Santiago" });
  const CLASE = { "declarado, sin comprobar": ["declarado, sin comprobar", "st0"], "declarado y comprobado por el asesor": ["declarado y comprobado", "st1"], "declarado y descartado por el asesor": ["declarado, descartado", "stE"],
    "medición": ["medición", "st1"], "observación directa": ["observado", "st1"], "anotación del asesor": ["anotación", "st1"], "hipótesis sin validar": ["hipótesis sin validar", "st0"], "diagnóstico validado por el asesor": ["diagnóstico validado", "st2"],
     "hecho documentado": ["original", "st1"], "decisión registrada": ["decisión", "st2"], "interpretación o propuesta validada por el asesor": ["validada", "st1"], "interpretación o propuesta sin validar": ["propuesta sin validar", "st0"] };
  const TIPO = { observacion: "observación", medicion_suelo: "medición de suelo", medicion: "medición", analisis: "análisis", documento: "documento", parametro_suelo: "parámetro de suelo", interpretacion: "interpretación", calculo: "cálculo", recomendacion: "recomendación", aprobacion: "aprobación", validacion: "validación", programacion: "orden", ejecucion: "ejecución", riego: "riego", nota: "nota", evento: "evento", verificacion: "verificación", evaluacion: "evaluación", suspension: "suspensión" };
  const st = (c) => { const [t, k] = CLASE[c] || [c || "", "st0"]; return `<span class="st ${k}">${esc(t)}</span>`; };

  /* ---- lectura del núcleo: RPC con la sesión de la app; copia local para abrir sin señal ---- */
  const LOCAL = "fp-central"; // prefijo de todo lo que la ficha guarda en este navegador
  const PROP = "fp-ng-propietario"; // persona dueña de los datos de este teléfono
  const clave = (uid, fn, args) => LOCAL + ":" + uid + ":" + fn + ":" + JSON.stringify(args);
  function limpiarLocal() { for (const k of Object.keys(localStorage)) if (k.startsWith(LOCAL)) localStorage.removeItem(k); }
  async function rpc(fn, args = {}) {
    const uid = FPSesion.usuario(); const k = uid ? clave(uid, fn, args) : null;
    try {
      if (!uid) throw Object.assign(new Error("Entra con tu usuario (sección 4) para ver la ficha de tus predios."), { sinSesion: true });
      const token = await FPSesion.token(); if (!token) throw new Error("sesión vencida o sin señal");
      const r = await fetch(API + "/rest/v1/rpc/" + fn, { method: "POST", headers: { apikey: CLAVE, authorization: "Bearer " + token, "content-type": "application/json" }, body: JSON.stringify(args) });
      const b = await r.json().catch(() => null);
      if (!r.ok) throw new Error((b && (b.message || b.error)) || "el servidor respondió " + r.status);
      try { localStorage.setItem(k, JSON.stringify({ en: new Date().toISOString(), datos: b })); } catch (e) {}
      return { datos: b, en: null };
    } catch (e) {
      // sin señal o con la sesión vencida: lo último consultado por ESTA persona (nunca lo de otra)
      const c = k && !e.sinSesion ? JSON.parse(localStorage.getItem(k) || "null") : null;
      if (c) return { datos: c.datos, en: c.en };
      throw e;
    }
  }
  const aviso = (en) => (en ? `<p class="note"><b>Sin conexión:</b> se muestra lo consultado el ${esc(hora(en))}.</p>` : "");
  const falla = (el, e) => { el.innerHTML = `<p class="err">${esc(e.message || e)}</p>`; };

  /* ---- predio actual ---- */
  let predios = [], predio = "", lugar = "";
  const SINTETICO = (p) => !window.FP_MOSTRAR_PRUEBA && (/^org-/.test(String(p.org_id || "")) || /^org-/.test(String(p.id || "")));
  const elegido = () => (window.__fp ? window.__fp.sel() : { predio: "", sector: "" });
  async function cargarPredios() {
    const { datos, en } = await rpc("app_predios"); predios = (datos || []).filter((p) => !SINTETICO(p));
    // con señal, la ficha de predios del teléfono (la que usa la captura sin señal) se arma desde la base
    if (!en && window.__fp && window.__fp.fichaDesdeBase) { try { const r = await window.__fp.fichaDesdeBase(datos || []); if (r.cambio) $("ceEstado").textContent = "Predios del teléfono actualizados desde la base."; } catch (e) {} }
    seguir(elegido());
    if ($("cePredio")) $("cePredio").innerHTML = predios.length ? predios.map((p) => `<option value="${esc(p.id)}"${p.id === predio ? " selected" : ""}>${esc(p.nombre || p.codigo)}</option>`).join("") : '<option value="">Sin predios con acceso</option>';
    $("bqPredio").innerHTML = '<option value="">Todos mis predios</option>' + predios.map((p) => `<option value="${esc(p.id)}"${p.id === predio ? " selected" : ""}>${esc(p.nombre || p.codigo)}</option>`).join("");
  }
  const predioAct = () => predios.find((p) => p.id === predio);
  /* la ficha sigue la elección de arriba (predio y sector de la captura) */
  function seguir(sel) {
    const p = predios.find((x) => x.id === sel.predio);
    predio = p ? p.id : ""; lugar = p && (p.sectores || []).some((s) => s.id === sel.sector) ? sel.sector : p ? p.id : "";
    if ($("cePredio")) $("cePredio").value = predio; if ($("bqPredio") && predio) $("bqPredio").value = predio;
  }
  const SIN_PREDIO = '<p class="note">Elige arriba, en «1. Predio y sector», uno de tus predios para ver su ficha.</p>';

  /* ---- pestañas ---- */
  let pestana = "inicio";
  function mostrar(t) {
    pestana = t;
    for (const b of document.querySelectorAll("#ceTabs [data-t]")) b.setAttribute("aria-selected", b.dataset.t === t);
    for (const x of ["inicio", "buscar", "ficha"]) $("ce-" + x).hidden = x !== t;
    if (t === "inicio") inicio(); if (t === "ficha") ficha();
  }

  /* ---- 1. Inicio del día ---- */
  let ultimoInicio = null;
  async function inicio() {
    const el = $("ceInicio"); if (!predio) { el.innerHTML = predios.length ? SIN_PREDIO : '<p class="note">Entra con tu usuario (sección 4) para ver tus predios.</p>'; return; }
    el.innerHTML = '<p class="note">Consultando…</p>';
    try {
      const { datos: d, en } = await rpc("app_inicio", { p_predio: predio }); ultimoInicio = d;
      const f = d.ficha || {}; const nov = d.novedades || []; const pend = f.pendientes || []; const car = f.carencias_y_reingresos_activos || [];
      el.innerHTML = aviso(en) +
        `<p class="note">${d.ultimo_informe ? `Último informe: <b>${esc(fecha(d.ultimo_informe.fecha))}</b>. ` : "Sin informe registrado. "}Novedades desde ${esc(fecha(d.desde) || "el inicio")}: <b>${nov.length}</b>${d.sin_validar ? ` · <b>${d.sin_validar}</b> propuesta(s) sin validar` : ""}.</p>` +
        `<h3>Para el encargado</h3>` + hojaHtml(d) +
        (car.length ? `<h3>Carencias y reingresos activos</h3>` + car.map((c) => `<div class="item"><b>${esc(c.producto || "")}</b><span class="note">aplicado ${esc(fecha(c.aplicado))} · no entrar antes de ${esc(hora(c.reingreso_desde))} · cosechar desde ${esc(fecha(c.cosechar_desde))}</span></div>`).join("") : "") +
        (pend.length ? `<h3>Decisiones pendientes</h3>` + pend.map((p) => `<div class="item">${esc(p.que || p.hecho)}<span class="note">falta ${esc(p.falta)}${p.vencida ? " · <b>vencida</b>" : ""}</span></div>`).join("") : "") +
        `<h3>Novedades por revisar</h3>` + (nov.length ? nov.slice(0, 15).map((n) => `<div class="item"><span><b>${esc(n.lugar)}</b> · ${esc(TIPO[n.tipo] || n.tipo)} · ${esc(fecha(n.fecha))}</span>${n.texto ? `<span>${esc(n.texto.slice(0, 220))}</span>` : ""}<span class="note">${esc((n.motivos || []).join(" · "))}</span></div>`).join("") + (nov.length > 15 ? `<p class="note">y ${nov.length - 15} más (búscalas en «Buscar»).</p>` : "") : '<p class="note">Nada nuevo desde el último informe.</p>');
      armarHoja();
    } catch (e) { falla(el, e); }
  }

  /* ---- hoja de tareas por WhatsApp (sin API: se abre WhatsApp con el texto y tú eliges el contacto) ---- */
  const productos = (t) => Array.isArray(t.productos) && t.productos.length ? t.productos.map((p) => (Array.isArray(p) ? p.join(" ") : String(p))).join(" · ") : "";
  function hojaHtml(d) {
    const t = d.para_encargado || [];
    if (!t.length) return '<p class="note">No hay decisiones de la última visita para enviar.</p>';
    const env = JSON.parse(localStorage.getItem("fp-central-enviada:" + predio) || "null");
    return `<div class="lista" id="ceTareas">${t.map((x, i) => `<label class="chk"><input type="checkbox" data-i="${i}" checked> <span><b>${esc(x.es_predio ? "Todo el predio" : x.lugar)}</b>: ${esc(x.texto)}${productos(x) ? `<br><span class="note">${esc(productos(x))}</span>` : ""}</span></label>`).join("")}</div>
      <label for="ceHoja">Mensaje (puedes corregirlo antes de enviar)</label><textarea id="ceHoja" rows="10"></textarea>
      <div class="row"><button class="b p" id="ceWhats">Enviar por WhatsApp</button><button class="b" id="ceCopiar">Copiar texto</button></div>
      <p class="note" id="ceHojaMsg">${env ? `Última hoja enviada desde este teléfono: ${esc(hora(env.en))} (${env.n} tarea(s)).` : "Se abre WhatsApp con el texto listo; eliges al encargado y tocas enviar."}</p>`;
  }
  function textoHoja(d, sel) {
    const p = predioAct(); const hoy = new Date().toLocaleDateString("es-CL", { weekday: "long", day: "2-digit", month: "2-digit", timeZone: "America/Santiago" });
    const t = (d.para_encargado || []).filter((_, i) => sel.includes(i));
    const lineas = t.map((x, i) => {
      let s = `${i + 1}. ${x.es_predio ? "Todo el predio" : x.lugar}: ${x.texto}`;
      if (productos(x)) s += `\n   Productos: ${productos(x)}`;
      if (Array.isArray(x.orden) && x.orden.length) s += `\n   Orden: ${x.orden.join(" → ")}`;
      if (x.reingreso_h) s += `\n   No entrar hasta ${x.reingreso_h} h después de aplicar.`;
      return s;
    });
    const aplic = t.some((x) => productos(x));
    return `FitoPulso · ${p ? p.nombre || p.codigo : ""} · tareas (${hoy})\n\n${lineas.join("\n\n")}\n\n` + (aplic ? "Aplicaciones: nunca en domingo; si cae domingo, pasa al lunes.\n" : "") +
      "Cuando termines, responde con el número y «hecho» (ej.: «2 hecho»). Si puedes, manda una foto o un audio. Si algo no se pudo hacer, dime el número y por qué.";
  }
  /* La hoja enviada queda en el teléfono con el id de la decisión y el lugar de cada número: así las respuestas «2 hecho»
     se emparejan sin ambigüedad (NG-INT-4). No se guarda el nombre ni el teléfono de nadie. */
  function guardarHoja(txt, idx) {
    const p = predioAct(); if (!p || !txt || !ultimoInicio) return;
    const t = (ultimoInicio.para_encargado || []).filter((_, i) => idx.includes(i));
    const lugarId = (x) => x.es_predio ? p.id : ((p.sectores || []).find((s) => s.codigo === x.lugar) || (p.sectores || []).find((s) => s.nombre === x.lugar) || {}).id || p.id;
    const en = new Date().toISOString(), k = "fp-central-hojas:" + p.id;
    const hojas = JSON.parse(localStorage.getItem(k) || "[]");
    const norm = (x) => x.replace(/\s+/g, " ").trim();
    if (hojas.length && norm(hojas[hojas.length - 1].texto) === norm(txt)) return; // mismo texto (copiar y luego enviar): una sola hoja
    hojas.push({ id: "hoja:" + p.id + ":" + en.replace(/[-:.]/g, "").slice(0, 15), en, predio: p.id, org_id: p.org_id, predio_nombre: p.nombre || p.codigo, texto: txt,
      tareas: t.map((x, i) => ({ n: i + 1, hecho: x.id, lugar_id: lugarId(x), lugar: x.es_predio ? "Todo el predio" : x.lugar, texto: x.texto })) });
    localStorage.setItem(k, JSON.stringify(hojas.slice(-20)));
  }
  function armarHoja() {
    const box = $("ceTareas"); if (!box || !ultimoInicio) return;
    const sel = () => [...box.querySelectorAll("input:checked")].map((x) => +x.dataset.i);
    const rehacer = () => { $("ceHoja").value = textoHoja(ultimoInicio, sel()); };
    box.onchange = rehacer; rehacer();
    $("ceWhats").onclick = () => {
      const txt = $("ceHoja").value.trim(); if (!txt) return;
      localStorage.setItem("fp-central-enviada:" + predio, JSON.stringify({ en: new Date().toISOString(), n: sel().length }));
      guardarHoja(txt, sel());
      $("ceHojaMsg").textContent = "Abriendo WhatsApp… elige al encargado y toca enviar.";
      window.open("https://wa.me/?text=" + encodeURIComponent(txt), "_blank", "noopener");
    };
    $("ceCopiar").onclick = async () => { guardarHoja($("ceHoja").value.trim(), sel()); try { await navigator.clipboard.writeText($("ceHoja").value); $("ceHojaMsg").textContent = "Texto copiado."; } catch (e) { $("ceHoja").select(); } };
  }

  /* ---- 2. Buscar ---- */
  const fila = (r) => `<div class="item"><span><b>${esc(fecha(r.fecha))}</b> · ${esc(r.lugar)} · ${esc(TIPO[r.tipo] || r.tipo)} ${st(r.clase_informacion)}${r.corregido ? ' <span class="st stE">corregido</span>' : ""}</span>
    ${r.texto ? `<span>${esc(r.texto.slice(0, 300))}</span>` : ""}${r.archivos ? `<span class="note">📎 ${r.archivos} archivo(s) original(es): audio o foto guardados en OneDrive</span>` : ""}</div>`;
  async function buscar() {
    const el = $("ceBuscar"); const q = $("bqTexto").value.trim(); if (!q) { el.innerHTML = '<p class="note">Escribe una o más palabras. Ej.: «polilla S7», «desinfección», «trampa».</p>'; return; }
    el.innerHTML = '<p class="note">Buscando…</p>';
    try {
      const args = { p_q: q, p_predio: $("bqPredio").value || null, p_tipo: $("bqTipo").value || null, p_desde: $("bqDesde").value || null, p_hasta: $("bqHasta").value || null, p_limite: 100 };
      const { datos, en } = await rpc("app_buscar", args);
      el.innerHTML = aviso(en) + `<p class="note">${datos.length} resultado(s), del más reciente al más antiguo.</p>` + datos.map(fila).join("");
    } catch (e) { falla(el, e); }
  }

  /* ---- 3. Ficha del predio o sector: entorno de trabajo del asesor (NG-ENT-1 etapa 1) ----
     Un solo contexto (predio + sector elegido) y paneles que lo usan. Cada herramienta futura (Informes, Fertilización,
     Chat FitoPulso) se agrega como un panel más de PANELES: lee el mismo contexto y la misma base, sin copiar datos. */
  let panel = localStorage.getItem("fp-central-panel") || "pendientes";
  const contexto = () => { const p = predioAct(); return p ? { predio: p.id, org: p.org_id, lugar: lugar || p.id, sector: lugar && lugar !== p.id ? (p.sectores || []).find((s) => s.id === lugar) || null : null } : null; };
  // Cuatro botones (pedido del director 23-12): lo que falta hacer, cada visita completa, los análisis y los documentos que se abren.
  // «Resumen» y «Línea de tiempo» salen (repetían lo mismo); «Informes» y «Chat» salen hasta que funcionen.
  const PANELES = [
    { id: "pendientes", nombre: "Pendientes" },
    { id: "visitas", nombre: "Visitas" },
    { id: "analisis", nombre: "Análisis" },
    { id: "suelo", nombre: "Suelo" }, // mediciones de FitoPocket; todo en suelo.js
    { id: "clima", nombre: "Clima" }, // exterior; todo en clima.js
    { id: "documentos", nombre: "Informes" }, // id antiguo: así se recuerda la pestaña elegida
  ];
  let fichaAct = null, lineaAct = [], enAct = null, consultasAct = [], aplicadoAct = [];
  /* Consultas: lo de la base más lo que está solo en este teléfono. Si la base todavía no tiene la función, se ven las del teléfono. */
  async function leerConsultas(p, l) {
    let base = []; try { base = (await rpc("app_consultas", { p_lugar: l, p_todas: true })).datos || []; } catch (e) {}
    return FPConsultas.juntar(base, window.__fp ? await window.__fp.allRegs() : [], p, l);
  }
  const GRUPO = (x) => (x.tipo === "analisis" ? "analisis" : /^medicion/.test(x.tipo) ? "medicion" : x.tipo === "ejecucion" ? "ejecucion" : x.tipo === "recomendacion" ? (x.clase_informacion === "interpretación o propuesta sin validar" ? "propuesta" : "recomendacion") : x.tipo === "observacion" ? "visita" : x.tipo === "documento" ? "nota" : "");
  async function vinculables(ps) {
    const out = [];
    for (const p of ps) { if (!predios.some((x) => x.id === p)) continue; const { datos } = await rpc("app_linea", { p_lugar: p, p_limite: 150 });
      for (const x of datos || []) { const g = GRUPO(x); if (g && !x.corregido && !/^declarado|^anotación/.test(x.clase_informacion)) out.push({ id: x.id, en: x.fecha, grupo: g, clase: x.clase_informacion, lugar: x.lugar, texto: x.texto || TIPO[x.tipo] || x.tipo }); } }
    return out;
  }
  /* Todo lo del predio que sirve de antecedente. Cada lectura es independiente: si una falta (o la base no la tiene), siguen las otras. */
  async function antecedentes(p) {
    const leer = async (fn, a) => { try { return (await rpc(fn, a)).datos; } catch (e) { return null; } };
    const { datos: linea } = await rpc("app_linea", { p_lugar: p, p_limite: 150 }), [aplicaciones, analisis] = await Promise.all([leer("app_aplicaciones", { p_lugar: p }), leer("app_analisis", { p_predio: p })]);
    return { linea: linea || [], aplicaciones: aplicaciones || [], analisis };
  }
  async function ficha() {
    const el = $("ceFicha"); const p = predioAct(); if (!p) { el.innerHTML = predios.length ? SIN_PREDIO : '<p class="note">Entra con tu usuario (sección 4) para ver tus predios.</p>'; return; }
    if (!lugar || (lugar !== p.id && !(p.sectores || []).some((s) => s.id === lugar))) lugar = p.id;
    if (!PANELES.some((x) => x.id === panel)) panel = "pendientes";
    el.innerHTML = '<p class="note">Consultando…</p>';
    try {
      const [{ datos: f, en }, { datos: linea }] = await Promise.all([rpc("app_ficha", { p_lugar: lugar }), rpc("app_linea", { p_lugar: lugar, p_limite: 400 })]);
      consultasAct = await leerConsultas(p.id, lugar);
      try { aplicadoAct = (await rpc("app_aplicaciones", { p_lugar: lugar })).datos || []; } catch (e) { aplicadoAct = []; }
      fichaAct = f; lineaAct = linea || []; enAct = en;
      const L = f.lugar || {};
      const chips = `<div class="chips" id="ceLugares"><button class="chip" data-l="${esc(p.id)}" aria-pressed="${lugar === p.id}">Todo el predio</button>${(p.sectores || []).map((s) => `<button class="chip" data-l="${esc(s.id)}" aria-pressed="${lugar === s.id}">${esc(s.codigo)}</button>`).join("")}</div>`;
      const datosFijos = [L.superficie_ha ? `superficie ${L.superficie_ha} ha` : "", L.poste ? `poste ${L.poste}` : ""].filter(Boolean).join(" · ");
      el.innerHTML = chips + aviso(en) +
        `<h3>${esc(L.nivel === "predio" ? L.nombre || L.codigo : (L.codigo || "") + (f.padre ? " · " + (f.padre.nombre || f.padre.codigo) : ""))}</h3>` +
        (datosFijos ? `<p class="note">${esc(datosFijos)}.</p>` : "") +
        `<div class="tabs paneles" id="cePaneles" role="tablist">${PANELES.map((x) => `<button data-panel="${x.id}" role="tab" aria-selected="${x.id === panel}">${esc(x.nombre)}${x.previsto ? " <small>(previsto)</small>" : ""}</button>`).join("")}</div>` +
        `<div id="cePanel"></div>`;
      $("ceLugares").onclick = (e) => { const b = e.target.closest("[data-l]"); if (!b) return; lugar = b.dataset.l;
        // misma elección para la captura: elegir un sector aquí lo elige también arriba (si el sector está en la ficha del teléfono)
        if (window.__fp) window.__fp.elegir(p.id, lugar === p.id ? "predio" : lugar); ficha(); };
      $("cePaneles").onclick = (e) => { const b = e.target.closest("[data-panel]"); if (b) abrirPanel(b.dataset.panel); };
      abrirPanel(panel);
    } catch (e) { falla(el, e); }
  }
  function abrirPanel(id) {
    panel = id; localStorage.setItem("fp-central-panel", id);
    for (const b of document.querySelectorAll("#cePaneles [data-panel]")) b.setAttribute("aria-selected", b.dataset.panel === id);
    const el = $("cePanel"); if (!el) return;
    ({ pendientes: panelPendientes, visitas: panelVisitas, analisis: panelAnalisis, suelo: panelSuelo, clima: panelClima, documentos: panelDocumentos }[id] || panelPendientes)(el);
  }
  const panelSuelo = (el) => { const p = predioAct(); FPSuelo.mostrar(el, p && { id: p.id, nombre: p.nombre || p.codigo }, lugar === (p && p.id) ? "" : lugar); };
  const panelClima = (el) => { const p = predioAct(); FPClima.mostrar(el, p && { id: p.id, nombre: p.nombre || p.codigo }); };
  /* Lo aplicado va aparte de lo recomendado y con su etiqueta: una declaración del encargado no es una aplicación comprobada. */
  const cuanto = (a) => esc(a.estado) + (a.cantidad ? `: ${esc(a.cantidad)}` : "");
  const aplicadoHtml = (a) => `<div class="item"><span><b>${cuanto(a)}</b> ${st(a.clase)}</span><span>${esc((a.texto || "").slice(0, 260))}</span>` +
    `<span class="note">${/^declarado/.test(a.clase) ? "declarado" : "registrado"} el ${esc(fecha(a.en))}${a.fecha_desconocida ? " · fecha de aplicación: sin dato" + (a.periodo ? " (" + esc(a.periodo) + ")" : "") : ""}</span>` +
    (a.de.length ? `<details class="more"><summary>Lo recomendado (${a.de.length})</summary>${a.de.map((r) => `<div class="hx"><span class="note">${esc(fecha(r.en))}</span> ${esc(r.texto)}${r.vigente ? "" : ' <span class="st stE">reemplazada</span>'}</div>`).join("")}</details>` : '<span class="note">Sin recomendación vinculada.</span>') + "</div>";
  const estadoDe = (x) => { const a = aplicadoAct.find((y) => y.de.some((r) => r.id === x.hecho)); return a && a.estado !== "aplicado" ? cuanto(a) + (/^declarado/.test(a.clase) ? " (declarado)" : "") : esc(x.estado) + (/^(sin programar|programada)$/.test(x.estado) ? " · sin registro de aplicación" : ""); };
  /* ---- Pendientes y Visitas: se calculan aquí con lo que la base ya entrega (app_linea, app_ficha, app_consultas,
     app_aplicaciones). No se escribe nada. Lo reemplazado (corregido = ya no vigente) queda visible y rotulado. ---- */
  const diaLocal = (s) => { const d = new Date(s); return isNaN(d) ? String(s || "").slice(0, 10) : d.toLocaleDateString("en-CA", { timeZone: "America/Santiago" }); };
  // un informe se carga días después de la visita: su día es el de su identificador (inf:<predio>:<AAAA-MM-DD>:…)
  const diaDe = (r) => { const m = /^inf:[^:]+:(\d{4}-\d{2}-\d{2}):/.exec(r.id || ""); return m && r.tipo !== "ejecucion" && r.tipo !== "nota" ? m[1] : diaLocal(r.fecha); };
  const diaTxt = (d) => fecha(d + "T12:00:00");
  const horaTxt = (s) => new Date(s).toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit", timeZone: "America/Santiago" });
  // código del informe (regla NG-INF-2 desde el próximo informe: «LLUTA N.º 1 · Versión 2» / «… · Anexo A»); los anteriores no lo tienen
  const codigoDe = (r) => { const m = /([A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑ ]*N\.?º\s*\d+\s*·\s*(?:Versión\s*\d+|Anexo\s*[A-Z0-9]+))/.exec(r.texto || ""); return m ? m[1].trim() : ""; };
  const reemplazado = '<span class="st stE">reemplazado</span>';
  const deVisita = (r) => r.tipo === "observacion" && !!(r.texto || "").trim(); // lo dictado o escrito en terreno; sin texto = solo foto o audio
  // la ruta del original (OneDrive) va aparte y en chico: en el teléfono no se abre y tapaba el texto
  const texto = (r) => { const m = /^([^]*?)\s*Ruta: (\S[^]*)$/.exec(r.texto || ""); return m ? `<div class="txt">${esc(m[1])}</div><span class="note ruta">Original: ${esc(m[2])}</span>` : `<div class="txt">${esc(r.texto || "")}</div>`; };
  const esPredio = (l) => { const p = predioAct() || {}, f = fichaAct || {}, L = f.lugar || {}, P = f.padre || {}; return [p.nombre, p.codigo, L.nivel === "predio" ? L.nombre : P.nombre, L.nivel === "predio" ? L.codigo : P.codigo].filter(Boolean).includes(l); };
  const porLugar = (xs) => { const g = new Map(); for (const r of xs) { const k = esPredio(r.lugar) ? "Todo el predio" : r.lugar; if (!g.has(k)) g.set(k, []); g.get(k).push(r); } return [...g].sort((a, b) => (a[0] === "Todo el predio" ? -1 : b[0] === "Todo el predio" ? 1 : a[0] < b[0] ? -1 : 1)); };
  function visitas() {
    const g = new Map();
    for (const r of lineaAct) { const k = diaDe(r); if (!g.has(k)) g.set(k, []); g.get(k).push(r); }
    return [...g].map(([dia, xs]) => {
      const dicto = xs.filter(deVisita).sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
      const archivos = xs.filter((r) => r.tipo === "observacion" && !(r.texto || "").trim()).length;
      const docs = xs.filter((r) => r.tipo === "documento" && /^inf:/.test(r.id || ""));
      const recs = xs.filter((r) => r.tipo === "recomendacion" && r.clase_informacion !== "interpretación o propuesta sin validar");
      const declarado = xs.filter((r) => /^declarado/.test(r.clase_informacion || ""));
      const analisis = xs.filter((r) => r.tipo === "analisis");
      return { dia, dicto, archivos, docs, recs, declarado, analisis, visita: dicto.length > 0 || archivos > 0 };
    }).filter((v) => v.visita || v.docs.length || v.recs.length).sort((a, b) => (a.dia < b.dia ? 1 : -1));
  }
  const ultimaVisita = () => { const t = lineaAct.filter((r) => r.tipo === "observacion").map((r) => r.fecha).sort(); return t.length ? t[t.length - 1] : null; };

  function panelPendientes(el) {
    const fv = (fichaAct && fichaAct.ficha) || {};
    const abiertas = consultasAct.filter((c) => c.abierta && !c.tranquila);
    const completo = (id, corto) => { const r = lineaAct.find((x) => x.id === id); return (r && r.texto) || corto || id; };
    const sinAplicar = (fv.decisiones_vigentes || []).filter((x) => { const a = aplicadoAct.find((y) => y.de.some((r) => r.id === x.hecho)); return x.estado !== "ejecutada" && !(a && a.estado === "aplicado"); });
    const uv = ultimaVisita();
    const nuevo = uv ? lineaAct.filter((r) => r.fecha > uv && !r.corregido && r.tipo !== "observacion" && r.tipo !== "aprobacion" && r.tipo !== "recomendacion").sort((a, b) => (a.fecha < b.fecha ? -1 : 1)) : [];
    const nuevoHtml = (r) => { const c = r.tipo === "documento" ? codigoDe(r) : "";
      return `<div class="item"><span><b>${esc(fecha(r.fecha))}</b> · ${esc(r.lugar)} · ${esc(r.tipo === "documento" ? "informe emitido" : TIPO[r.tipo] || r.tipo)} ${st(r.clase_informacion)}${c ? ` <b class="codigo">${esc(c)}</b>` : ""}</span>${texto(r)}</div>`; };
    el.innerHTML =
      `<section id="pePreguntas"><h3>Consultas sin responder <small class="note">(${abiertas.length})</small></h3>` +
        (abiertas.length ? "" : '<p class="note">Ninguna.</p>') + FPConsultas.html(consultasAct, { st }).replace(/<h3>Consultas abiertas \(\d+\)<\/h3>(<p class="note">Ninguna\.<\/p>)?/, "") + "</section>" +
      `<section id="peSinAplicar"><h3>Recomendado que no consta como aplicado <small class="note">(${sinAplicar.length})</small></h3>` +
        (sinAplicar.length ? [...new Set(sinAplicar.map((x) => diaLocal(x.fecha)))].map((d) => { const xs = sinAplicar.filter((x) => diaLocal(x.fecha) === d);
          return `<h4>Informe aprobado el ${esc(diaTxt(d))} <small class="note">(${xs.length})</small></h4>` + xs.map((x) => `<div class="item">${texto({ texto: completo(x.hecho, x.opcion || x.producto) })}<span class="note">${estadoDe(x)}${x.heredada ? " · viene del predio" : ""}</span></div>`).join(""); }).join("") +
          '<p class="note">«No consta» quiere decir que no hay registro de aplicación; no que no se haya hecho.</p>' : '<p class="note">Nada pendiente.</p>') +
        (aplicadoAct.length ? `<section id="ceAplicado"><details class="more"><summary>Lo aplicado o declarado (${aplicadoAct.length})</summary>${aplicadoAct.map(aplicadoHtml).join("")}</details></section>` : "") + "</section>" +
      `<section id="peNuevo"><h3>${uv ? `Desde la última visita (${esc(fecha(uv))})` : "Desde la última visita"} <small class="note">(${nuevo.length})</small></h3>` +
        (!uv ? '<p class="note">No hay visitas de terreno registradas en este lugar.</p>' : nuevo.length ? nuevo.map(nuevoHtml).join("") : '<p class="note">Nada nuevo desde esa visita.</p>') + "</section>";
    for (const b of el.querySelectorAll("[data-consulta-reg]")) b.onclick = () => window.__fp.abrir(b.dataset.consultaReg);
  }
  document.addEventListener("fp:consulta", async () => { const p = predioAct(); if (!p || pestana !== "ficha" || !fichaAct) return; consultasAct = await leerConsultas(p.id, lugar || p.id); if (panel === "pendientes" && $("cePanel")) panelPendientes($("cePanel")); });

  function panelVisitas(el) {
    const vs = visitas();
    if (!vs.length) { el.innerHTML = '<p class="note">Todavía no hay visitas ni informes registrados en este lugar.</p>'; return; }
    const doc = (r) => { const c = codigoDe(r); return `<div class="item informe${r.corregido ? " viejo" : ""}"><span>${r.corregido ? reemplazado : '<span class="st st2">vigente</span>'}${c ? ` <b class="codigo">${esc(c)}</b>` : ""} <span class="note">cargado el ${esc(hora(r.fecha))}</span></span>${texto(r)}</div>`; };
    const rec = (r) => `<div class="item${r.corregido ? " viejo" : ""}">${r.corregido ? `<span>${reemplazado}</span>` : ""}${texto(r)}</div>`;
    const una = (v) => {
      const docsV = v.docs.filter((r) => !r.corregido), docsR = v.docs.filter((r) => r.corregido);
      const recV = v.recs.filter((r) => !r.corregido), recR = v.recs.filter((r) => r.corregido);
      const cod = docsV.map(codigoDe).find(Boolean);
      const sub = v.visita ? (docsV.length || recV.length ? "visita e informe" : "visita") : "informe sin visita de terreno";
      return `<article class="visita" data-visita="${v.dia}"><h3>${esc(diaTxt(v.dia))} <small class="note">· ${esc(sub)}</small>${cod ? ` <b class="codigo">${esc(cod)}</b>` : ""}</h3>` +
        (v.dicto.length ? `<h4>Lo que dictó en terreno</h4><p class="note">Transcripción automática de sus audios, sin validar.</p>` +
          porLugar(v.dicto).map(([l, xs]) => `<div class="sector"><b>${esc(l)}</b>${xs.map((r) => `<div class="dicho"><span class="note">${esc(horaTxt(r.fecha))}</span> ${esc(r.texto || "")}${r.clase_informacion !== "interpretación o propuesta sin validar" ? " " + st(r.clase_informacion) : ""}</div>`).join("")}</div>`).join("") : "") +
        (!v.dicto.length && v.archivos ? `<p class="note">${v.archivos} foto(s) o audio(s) sin transcripción (original en OneDrive).</p>` : "") +
        (v.analisis.length ? `<p class="note">Muestras de ese día: ${esc([...new Set(v.analisis.map((r) => r.lugar))].join(", "))} (resultados en «Análisis»).</p>` : "") +
        (docsV.length || recV.length ? `<h4>Lo recomendado (informe aprobado)</h4>` + docsV.map(doc).join("") + porLugar(recV).map(([l, xs]) => `<div class="sector"><b>${esc(l)}</b>${xs.map(rec).join("")}</div>`).join("") : "") +
        (docsR.length || recR.length ? `<details class="more reemplazos"><summary>Reemplazado por una versión posterior (${docsR.length + recR.length})</summary>${docsR.map(doc).join("")}${recR.map(rec).join("")}</details>` : "") +
        (v.declarado.length ? `<h4>Lo declarado sobre lo aplicado</h4>` + v.declarado.map((r) => `<div class="item"><span>${st(r.clase_informacion)}</span>${texto(r)}</div>`).join("") : "") +
        "</article>";
    };
    el.innerHTML = `<p class="note">${vs.length} visita(s) o informe(s), del más reciente al más antiguo. Lo vigente arriba; lo reemplazado queda abajo, rotulado.</p>` +
      una(vs[0]) + (vs.length > 1 ? vs.slice(1).map((v) => `<details class="more visita-ant"><summary>${esc(diaTxt(v.dia))} · ${esc(v.visita ? "visita" : "informe")}${v.docs.filter((r) => !r.corregido).map(codigoDe).find(Boolean) ? " · " + esc(v.docs.filter((r) => !r.corregido).map(codigoDe).find(Boolean)) : ""}</summary>${una(v)}</details>`).join("") : "");
  }
  /* Análisis: una consulta por predio (app_analisis, ~0,3 s en el predio más grande); el sector se filtra aquí sin volver a consultar. */
  const analisisCache = {}; let estadoAn = { clase: "" };
  async function panelAnalisis(el) {
    const c = contexto(); if (!c) return;
    el.innerHTML = '<p class="note">Consultando análisis…</p>';
    try {
      let P = analisisCache[c.predio];
      if (!P) { const { datos, en } = await rpc("app_analisis", { p_predio: c.predio }); P = analisisCache[c.predio] = FPAnalisis.preparar(datos); if (P) P.en = en; }
      if (panel !== "analisis" || !$("cePanel")) return;
      const pintar = () => { el.innerHTML = aviso(P && P.en) + FPAnalisis.html(P, Object.assign({ lugar: c.lugar }, estadoAn)); FPAnalisis.conectar(el, estadoAn, (n) => { estadoAn = { clase: n.clase, params: n.params, sectores: n.sectores, desde: n.desde, hasta: n.hasta }; pintar(); }); };
      pintar();
    } catch (e) { falla(el, e); }
  }
  /* Documentos (NG-FUE-1): los originales vinculados a los datos de este predio o sector (app_fuentes, solo lectura, RLS).
     El original oficial queda en OneDrive (ruta + huella). Si existe copia de consulta privada (PDF aprobados, fotos reducidas),
     se abre con un enlace firmado que dura 5 minutos; la copia tiene su propia huella y apunta al original. */
  const kb = (b) => (!b ? "" : b >= 1048576 ? (b / 1048576).toFixed(1).replace(".", ",") + " MB" : Math.max(1, Math.round(b / 1024)) + " KB");
  let docsAct = [];
  async function panelDocumentos(el) {
    const c = contexto(); if (!c) return;
    el.innerHTML = '<p class="note">Consultando informes…</p>';
    try {
      const leer = async (l) => { const { datos, en } = await rpc("app_fuentes", { p_lugar: l });
        // copias de consulta registradas (E2): si la consulta falla o aún no existe en la base, la lista se muestra igual
        const copias = await rpc("app_copias_consulta", { p_lugar: l }).then((r) => r.datos || []).catch(() => []);
        const porSha = Object.fromEntries(copias.map((x) => [x.sha_original, x.consulta]));
        return { en, docs: (datos || []).map((d) => (porSha[d.sha256] ? Object.assign({}, d, { consulta: porSha[d.sha256] }) : d)) }; };
      const aqui = await leer(c.lugar);
      // En un sector, también los informes de TODO el predio (casi todos se vinculan al predio): rotulados así, sin decir que tratan de ese sector
      let delPredio = [];
      if (c.sector) { const pr = await leer(c.predio); const ya = new Set(aqui.docs.map((d) => d.sha256));
        delPredio = pr.docs.filter((d) => d.grupo === "informe" && !ya.has(d.sha256)).map((d) => Object.assign({}, d, { delPredio: true })); }
      if (panel !== "documentos" || !$("cePanel")) return;
      // Solo lo que se abre: los informes aprobados y lo que tenga copia para abrir (pedidos del director 23-12). Los PDF de laboratorio
      // sin copia no se listan: sus resultados están en «Análisis» y el original sigue en OneDrive y en el catálogo de la base.
      const util = (d) => d.grupo === "informe" || !!(d.consulta && d.consulta.ruta) || !!d.uri;
      const porFecha = (a, b) => String(b.fecha || "").localeCompare(String(a.fecha || ""));
      docsAct = aqui.docs.filter(util).concat(delPredio).sort((a, b) => (a.grupo === "informe" ? 0 : 1) - (b.grupo === "informe" ? 0 : 1) || porFecha(a, b));
      const item = (d, i) => `<div class="item doc" data-doc="${i}"><b>${esc(d.nombre)}</b>` +
        `<span class="note">${esc(fecha(d.fecha))} · ${d.delPredio ? "de todo el predio" : esc((d.lugares || []).join(", "))}${d.bytes ? " · " + kb(d.bytes) : ""}</span>` +
        (d.consulta && d.consulta.ruta ? `<span class="row"><button type="button" data-abrir="${i}">Abrir${d.consulta.reducida ? " (copia reducida)" : ""}</button><button type="button" data-enviar="${i}">${/\.pdf$/i.test(d.nombre || "") ? "Enviar el PDF" : "Enviar el archivo"}</button></span>`
          : d.uri ? `<a href="${esc(d.uri)}" target="_blank" rel="noopener">Abrir</a>` : '<span class="note">Todavía sin copia para abrir en el teléfono (se sube sola desde el PC).</span>') +
        `<span class="note ruta">Original: ${esc(d.ruta)} · huella ${esc(String(d.sha256).slice(0, 12))}…</span></div>`;
      const inf = docsAct.map((d, i) => [d, i]).filter(([d]) => d.grupo === "informe"), otros = docsAct.map((d, i) => [d, i]).filter(([d]) => d.grupo !== "informe");
      el.innerHTML = aviso(aqui.en) + (!docsAct.length ? `<p class="note">Todavía no hay informes ${c.sector ? "de este sector ni del predio" : "de este predio"}.</p>` :
        `<p class="note">${inf.length} informe(s)${c.sector && delPredio.length ? `, ${delPredio.length} de todo el predio` : ""}, del más reciente al más antiguo. El original oficial está en OneDrive.</p>` +
        inf.map(([d, i]) => item(d, i)).join("") +
        (otros.length ? `<h3>Otros archivos con copia <small class="note">(${otros.length})</small></h3>` + otros.map(([d, i]) => item(d, i)).join("") : ""));
      el.onclick = (e) => { const b = e.target.closest("[data-abrir]"); if (b) return abrirCopia(docsAct[+b.dataset.abrir], b);
        const s = e.target.closest("[data-enviar]"); if (s) enviarCopia(docsAct[+s.dataset.enviar], s); };
    } catch (e) { falla(el, e); }
  }

  /* Enlace firmado de 5 minutos para leer la copia de consulta (solo con sesión; la RLS de Storage decide). */
  async function enlaceCopia(d) {
    const token = await FPSesion.token(); if (!token) throw new Error("sin señal o sesión vencida: el documento no se puede abrir ahora");
    const ruta = String(d.consulta.ruta).split("/").map(encodeURIComponent).join("/");
    const r = await fetch(API + "/storage/v1/object/sign/" + encodeURIComponent(d.consulta.bucket || "consulta") + "/" + ruta, { method: "POST", headers: { apikey: CLAVE, authorization: "Bearer " + token, "content-type": "application/json" }, body: JSON.stringify({ expiresIn: 300 }) });
    const b = await r.json().catch(() => null);
    if (!r.ok || !b || !(b.signedURL || b.signedUrl)) throw new Error((b && (b.message || b.error)) || "no se pudo abrir (" + r.status + ")");
    return API + "/storage/v1" + (b.signedURL || b.signedUrl);
  }
  const msgDe = (btn) => btn.closest(".item").querySelector(".msg") || btn.closest(".row, .item").insertAdjacentElement("afterend", Object.assign(document.createElement("span"), { className: "note msg" }));
  /* «Enviar el PDF»: el ARCHIVO, con su nombre original, por el menú de compartir del teléfono (no la dirección del enlace,
     que vence en 5 minutos y es lo que comparte el navegador desde el visor). Si el navegador no comparte archivos, se descarga. */
  const archivosListos = {};
  async function enviarCopia(d, btn) {
    const m = msgDe(btn); m.textContent = "";
    try {
      let f = archivosListos[d.sha256];
      if (!f) { m.textContent = "Preparando el archivo…";
        const r = await fetch(await enlaceCopia(d)); if (!r.ok) throw new Error("no se pudo bajar el PDF (" + r.status + ")");
        const bl = await r.blob(); f = archivosListos[d.sha256] = new File([bl], d.nombre || "informe.pdf", { type: (d.consulta && d.consulta.mime) || bl.type || "application/pdf" }); }
      if (navigator.canShare && navigator.canShare({ files: [f] })) {
        try { await navigator.share({ files: [f], title: d.nombre }); m.textContent = ""; return; }
        catch (e) { if (e && e.name === "AbortError") { m.textContent = ""; return; }
          // la descarga tardó y el navegador ya no acepta el toque: el archivo queda listo y basta otro toque
          if (e && e.name === "NotAllowedError") { m.textContent = "Archivo listo: tóquelo otra vez para enviarlo."; return; } }
      }
      const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(f), download: f.name }); document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      m.textContent = "Este navegador no deja compartir archivos: el archivo quedó en Descargas con su nombre. Desde WhatsApp, adjunte «Documento» y elíjalo ahí.";
    } catch (e) { m.textContent = e.message || String(e); }
  }
  async function abrirCopia(d, btn) {
    const w = window.open("", "_blank"); // se abre ya (en el toque) para que el teléfono no lo bloquee; la dirección llega después
    const m = msgDe(btn);
    try { const url = await enlaceCopia(d); if (w) w.location.href = url; else location.href = url; m.textContent = ""; }
    catch (e) { if (w) w.close(); m.textContent = e.message || String(e); }
  }

  /* ---- primera entrada con contraseña temporal: la persona elige la suya (GoTrue /auth/v1/user) ---- */
  async function claveTemporal() {
    const token = await FPSesion.token(); if (!token) return;
    const r = await fetch(API + "/auth/v1/user", { headers: { apikey: CLAVE, authorization: "Bearer " + token } }); if (!r.ok) return;
    const u = await r.json(); const box = $("ceClave"); if ($("ceClaveUsuario")) $("ceClaveUsuario").value = u.email || "";
    if (!(u.user_metadata && u.user_metadata.cambiar_clave)) { box.hidden = true; return; }
    box.hidden = false;
    $("ceClaveOk").onclick = async () => {
      const a = $("ceClave1").value, b = $("ceClave2").value, m = $("ceClaveMsg");
      if (a.length < 10) { m.textContent = "Usa al menos 10 caracteres."; return; }
      if (a !== b) { m.textContent = "Las dos contraseñas no son iguales."; return; }
      const t = await FPSesion.token();
      const x = await fetch(API + "/auth/v1/user", { method: "PUT", headers: { apikey: CLAVE, authorization: "Bearer " + t, "content-type": "application/json" }, body: JSON.stringify({ password: a, data: { cambiar_clave: false } }) });
      if (!x.ok) { const e = await x.json().catch(() => ({})); m.textContent = "No se pudo cambiar: " + (e.msg || e.message || x.status); return; }
      $("ceClave1").value = $("ceClave2").value = ""; m.textContent = ""; box.hidden = true; $("ceEstado").textContent = "Contraseña guardada. Desde ahora entra con la tuya.";
    };
  }

  /* ---- contraseña por enlace de recuperación al correo (sin contraseñas en ningún chat) ----
     1) «Crear o cambiar mi contraseña por correo» pide a GoTrue /recover un enlace que vuelve a esta misma página.
     2) Al volver, la página trae en el # un acceso de un solo uso (type=recovery): se pide la contraseña nueva y se guarda. */
  const AQUI = location.origin + location.pathname;
  async function pedirEnlace() {
    const m = $("psMsg"), correo = ($("psCorreo").value || "").trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo)) { m.innerHTML = '<span class="err">Escribe tu correo arriba, en «Usuario (correo)», y vuelve a tocar el botón.</span>'; $("psCorreo").focus(); return; }
    m.textContent = "Enviando…";
    try {
      const r = await fetch(API + "/auth/v1/recover?redirect_to=" + encodeURIComponent(AQUI), { method: "POST", headers: { apikey: CLAVE, "content-type": "application/json" }, body: JSON.stringify({ email: correo }) });
      if (r.status === 429) { m.innerHTML = '<span class="err">Ya se pidió un enlace hace poco. Espera unos minutos y revisa tu correo (también «Spam»).</span>'; return; }
      if (!r.ok) { const e = await r.json().catch(() => ({})); m.innerHTML = '<span class="err">No se pudo enviar: ' + esc(e.msg || e.message || e.error_description || r.status) + "</span>"; return; }
      m.textContent = "Listo. Te llegará un correo de Supabase. Ábrelo en este mismo teléfono y toca el enlace: volverás aquí para escribir tu contraseña.";
    } catch (e) { m.innerHTML = '<span class="err">Sin conexión. Inténtalo con señal.</span>'; }
  }
  function enlaceRecuperacion() {
    const h = new URLSearchParams((location.hash || "").replace(/^#/, ""));
    if (!h.get("access_token") && !h.get("error")) return false;
    history.replaceState(null, "", AQUI + location.search);
    const box = $("ceClave");
    if (h.get("error")) { $("ceEstado").innerHTML = '<span class="err">El enlace del correo no sirvió (' + esc(h.get("error_description") || h.get("error")) + '). Pide uno nuevo con «Crear o cambiar mi contraseña por correo» en la sección 4.</span>'; return true; }
    if (h.get("type") !== "recovery") return false;
    const t = h.get("access_token");
    try { $("ceClaveUsuario").value = JSON.parse(atob(t.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).email || ""; } catch (e) {} // para que el gestor de contraseñas guarde el usuario
    box.hidden = false; $("ceClaveTit").textContent = "Escribe tu contraseña nueva";
    $("ceClaveTxt").textContent = "Llegaste desde el enlace de tu correo. Escribe una contraseña que solo tú conozcas (mínimo 10 caracteres). Después entra con tu correo y esa contraseña en la sección 4.";
    box.scrollIntoView({ block: "center" });
    $("ceClaveOk").onclick = async () => {
      const a = $("ceClave1").value, b = $("ceClave2").value, m = $("ceClaveMsg");
      if (a.length < 10) { m.textContent = "Usa al menos 10 caracteres."; return; }
      if (a !== b) { m.textContent = "Las dos contraseñas no son iguales."; return; }
      const x = await fetch(API + "/auth/v1/user", { method: "PUT", headers: { apikey: CLAVE, authorization: "Bearer " + t, "content-type": "application/json" }, body: JSON.stringify({ password: a, data: { cambiar_clave: false } }) }).catch(() => null);
      if (!x || !x.ok) { const e = x ? await x.json().catch(() => ({})) : {}; m.textContent = "No se pudo guardar: " + (e.msg || e.message || (x ? x.status : "sin conexión")) + ". Si el enlace es antiguo, pide uno nuevo."; return; }
      $("ceClave1").value = $("ceClave2").value = ""; m.textContent = ""; box.hidden = true;
      $("ceEstado").textContent = "Contraseña guardada. Ahora entra con tu correo y tu contraseña en la sección 4.";
      const d = $("accBox"); if (d) { d.open = true; d.scrollIntoView({ block: "center" }); }
    };
    return true;
  }
  const recuperando = enlaceRecuperacion();
  if ($("psOlvido")) $("psOlvido").onclick = pedirEnlace;

  /* ---- acceso único: entrar y salir ----
     Este teléfono tiene UNA persona dueña de sus datos (la primera que entra). Otra persona no puede entrar aquí sin antes
     borrar los datos del teléfono (Diagnóstico → Borrar datos), lo que exige que lo capturado ya esté respaldado. */
  const amsg = (h) => { if ($("psMsg")) $("psMsg").innerHTML = h; };
  function estadoAcceso() {
    const uid = FPSesion.usuario(); if ($("psSalir")) $("psSalir").hidden = !uid; if ($("accBox") && !uid) $("accBox").open = true;
    amsg(uid ? `Sesión de <b>${esc(FPSesion.correo() || "tu usuario")}</b> en este teléfono.` : "Sin sesión: la captura y el respaldo funcionan igual; la ficha del predio pide entrar.");
  }
  async function entrar() {
    const correo = ($("psCorreo").value || "").trim(), clave = $("psClave").value;
    if (!correo || !clave) { amsg('<span class="err">Escribe tu correo y tu contraseña.</span>'); return; }
    amsg("Entrando…");
    try {
      const uid = await FPSesion.entrar(correo, clave); $("psClave").value = "";
      const prop = localStorage.getItem(PROP);
      if (prop && prop !== uid) {
        await FPSesion.salir();
        amsg('<span class="err">Este teléfono tiene los datos de otra persona.</span> Para usarlo con otro usuario, esa persona debe respaldar lo capturado y luego borrar los datos del teléfono (Diagnóstico).');
        return;
      }
      localStorage.setItem(PROP, uid); estadoAcceso(); refrescar();
    } catch (e) { amsg('<span class="err">No se pudo entrar: ' + esc(e.message || e) + "</span>"); }
  }
  async function salir() {
    await FPSesion.salir(); limpiarLocal(); predios = []; predio = ""; lugar = "";
    $("ceInicio").innerHTML = $("ceBuscar").innerHTML = $("ceFicha").innerHTML = ""; $("ceEstado").textContent = "Saliste. Se borraron de este teléfono las consultas guardadas de la ficha; lo capturado sigue aquí.";
    estadoAcceso();
  }
  async function olvidarTelefono() { await FPSesion.salir(); limpiarLocal(); localStorage.removeItem(PROP); estadoAcceso(); }
  if ($("psEntrar")) $("psEntrar").onclick = entrar;
  if ($("psSalir")) $("psSalir").onclick = salir;
  // una sesión abierta antes en este navegador (p. ej. en la app piloto) define a la dueña; si no calza, se cierra
  (function dueño() { const uid = FPSesion.usuario(), prop = localStorage.getItem(PROP); if (uid && !prop) localStorage.setItem(PROP, uid); else if (uid && prop && uid !== prop) { FPSesion.salir(); limpiarLocal(); } })();
  document.addEventListener("fp:sel", (e) => { const antes = predio + "|" + lugar; seguir(e.detail || {}); if (predio + "|" + lugar !== antes) { estadoAn = { clase: "" }; if (predios.length) mostrar(pestana); } });

  /* ---- arranque ---- */
  async function refrescar() {
    if (!recuperando) claveTemporal().catch(() => {});
    try { await cargarPredios(); } catch (e) { $("ceEstado").innerHTML = `<span class="err">${esc(e.message || e)}</span>`; return; }
    if (!predios.length) $("ceEstado").textContent = "Tu usuario no tiene predios con acceso en el núcleo.";
    mostrar(pestana);
  }
  $("ceTabs").onclick = (e) => { const b = e.target.closest("[data-t]"); if (b) mostrar(b.dataset.t); };

  $("bqIr").onclick = buscar; $("bqTexto").onkeydown = (e) => { if (e.key === "Enter") buscar(); };
  $("ceRefrescar").onclick = refrescar;
  window.__central = { VERSION, antecedentes, vinculables, refrescar, rpc, contexto, PANELES, abrirPanel, predio: () => predioAct(), guardarHoja, textoHoja: (sel) => textoHoja(ultimoInicio, sel), salir, olvidarTelefono, limpiarLocal };
  estadoAcceso();
  if (!recuperando) setTimeout(refrescar, 600); // al volver del enlace del correo no se tapa el aviso
})();
