/* NG-INT-3 + NG-ENT-1 + NG-UNI · Ficha del predio sobre el núcleo ng: Inicio del día, Buscar y Ficha, y «Enviar por WhatsApp».
   Solo LEE el núcleo con las funciones public.app_* (RLS de ng con los permisos de quien entra). No escribe en la base.
   Sin señal muestra la última consulta guardada en este teléfono, con su hora. Las consultas guardadas son de UNA persona:
   llevan su usuario en la clave, se borran al salir, y en este teléfono no puede entrar otra persona sin borrar sus datos.
   El predio y el sector son los mismos elegidos arriba para la captura (una sola elección). */
(function () {
  const VERSION = "central 2026.12.23-u9";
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
  let panel = localStorage.getItem("fp-central-panel") || "resumen";
  const contexto = () => { const p = predioAct(); return p ? { predio: p.id, org: p.org_id, lugar: lugar || p.id, sector: lugar && lugar !== p.id ? (p.sectores || []).find((s) => s.id === lugar) || null : null } : null; };
  const PANELES = [
    { id: "resumen", nombre: "Resumen" },
    { id: "analisis", nombre: "Análisis" },
    { id: "linea", nombre: "Línea de tiempo" },
    { id: "documentos", nombre: "Documentos" },
    { id: "informes", nombre: "Informes", previsto: true },
    { id: "chat", nombre: "Chat FitoPulso", previsto: true },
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
    if (!PANELES.some((x) => x.id === panel)) panel = "resumen";
    el.innerHTML = '<p class="note">Consultando…</p>';
    try {
      const [{ datos: f, en }, { datos: linea }] = await Promise.all([rpc("app_ficha", { p_lugar: lugar }), rpc("app_linea", { p_lugar: lugar, p_limite: 150 })]);
      consultasAct = await leerConsultas(p.id, lugar);
      try { aplicadoAct = (await rpc("app_aplicaciones", { p_lugar: lugar })).datos || []; } catch (e) { aplicadoAct = []; }
      fichaAct = f; lineaAct = linea || []; enAct = en;
      const L = f.lugar || {};
      const chips = `<div class="chips" id="ceLugares"><button class="chip" data-l="${esc(p.id)}" aria-pressed="${lugar === p.id}">Todo el predio</button>${(p.sectores || []).map((s) => `<button class="chip" data-l="${esc(s.id)}" aria-pressed="${lugar === s.id}">${esc(s.codigo)}</button>`).join("")}</div>`;
      const datosFijos = [L.superficie_ha ? `superficie ${L.superficie_ha} ha` : "", L.poste ? `poste ${L.poste}` : ""].filter(Boolean).join(" · ");
      el.innerHTML = chips + aviso(en) +
        `<h3>${esc(L.nivel === "predio" ? L.nombre || L.codigo : (L.codigo || "") + (f.padre ? " · " + (f.padre.nombre || f.padre.codigo) : ""))}</h3>` +
        `<p class="note">${f.registros} registro(s) en el núcleo${datosFijos ? " · " + esc(datosFijos) : ""}.</p>` +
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
    ({ resumen: panelResumen, analisis: panelAnalisis, linea: panelLinea, documentos: panelDocumentos, informes: panelInformes, chat: panelChat }[id] || panelResumen)(el);
  }
  /* Lo aplicado va aparte de lo recomendado y con su etiqueta: una declaración del encargado no es una aplicación comprobada. */
  const cuanto = (a) => esc(a.estado) + (a.cantidad ? `: ${esc(a.cantidad)}` : "");
  const aplicadoHtml = (a) => `<div class="item"><span><b>${cuanto(a)}</b> ${st(a.clase)}</span><span>${esc((a.texto || "").slice(0, 260))}</span>` +
    `<span class="note">${/^declarado/.test(a.clase) ? "declarado" : "registrado"} el ${esc(fecha(a.en))}${a.fecha_desconocida ? " · fecha de aplicación: sin dato" + (a.periodo ? " (" + esc(a.periodo) + ")" : "") : ""}</span>` +
    (a.de.length ? `<details class="more"><summary>Lo recomendado (${a.de.length})</summary>${a.de.map((r) => `<div class="hx"><span class="note">${esc(fecha(r.en))}</span> ${esc(r.texto)}${r.vigente ? "" : ' <span class="st stE">reemplazada</span>'}</div>`).join("")}</details>` : '<span class="note">Sin recomendación vinculada.</span>') + "</div>";
  const estadoDe = (x) => { const a = aplicadoAct.find((y) => y.de.some((r) => r.id === x.hecho)); return a && a.estado !== "aplicado" ? cuanto(a) + (/^declarado/.test(a.clase) ? " (declarado)" : "") : esc(x.estado) + (/^(sin programar|programada)$/.test(x.estado) ? " · sin registro de aplicación" : ""); };
  function panelResumen(el) {
    const fv = (fichaAct && fichaAct.ficha) || {};
    const ua = Object.entries(fv.ultimo_analisis || {});
    el.innerHTML = FPConsultas.html(consultasAct, { st }) + (fv.ultimo_informe && fv.ultimo_informe.hecho ? `<p class="note">Último informe: ${esc(fecha(fv.ultimo_informe.fecha))}.</p>` : '<p class="note">Sin informe registrado.</p>') +
      ((fv.decisiones_vigentes || []).length ? `<h3>Decisiones vigentes</h3>` + fv.decisiones_vigentes.map((x) => `<div class="item">${esc(x.opcion || x.producto || x.hecho)}<span class="note">aprobada el ${esc(fecha(x.fecha))} · ${estadoDe(x)}</span></div>`).join("") : "") +
      (aplicadoAct.length ? `<section id="ceAplicado"><h3>Lo aplicado</h3>${aplicadoAct.slice(0, 5).map(aplicadoHtml).join("")}${aplicadoAct.length > 5 ? `<details class="more"><summary>Ver ${aplicadoAct.length - 5} más</summary>${aplicadoAct.slice(5).map(aplicadoHtml).join("")}</details>` : ""}</section>` : "") +
      (ua.length ? `<h3>Últimos análisis</h3>` + ua.map(([k, a]) => `<div class="item"><b>${esc(k)}</b><span class="note">${esc(fecha(a.fecha))}</span></div>`).join("") + '<p class="note">El detalle y la evolución están en «Análisis».</p>' : "") +
      `<h3>Lo más reciente</h3>` + (lineaAct.length ? lineaAct.slice(0, 5).map(fila).join("") + (lineaAct.length > 5 ? '<p class="note">Todo el historial está en «Línea de tiempo».</p>' : "") : '<p class="note">Sin registros.</p>');
    for (const b of el.querySelectorAll("[data-consulta-reg]")) b.onclick = () => window.__fp.abrir(b.dataset.consultaReg);
  }
  document.addEventListener("fp:consulta", async () => { const p = predioAct(); if (!p || pestana !== "ficha" || !fichaAct) return; consultasAct = await leerConsultas(p.id, lugar || p.id); if (panel === "resumen" && $("cePanel")) panelResumen($("cePanel")); });
  function panelLinea(el) { el.innerHTML = `<h3>Línea de tiempo</h3>` + (lineaAct.length ? lineaAct.map(fila).join("") : '<p class="note">Sin registros.</p>'); }
  /* Análisis: una consulta por predio (app_analisis, ~0,3 s en el predio más grande); el sector se filtra aquí sin volver a consultar. */
  const analisisCache = {}; let estadoAn = { clase: "", param: "" };
  async function panelAnalisis(el) {
    const c = contexto(); if (!c) return;
    el.innerHTML = '<p class="note">Consultando análisis…</p>';
    try {
      let P = analisisCache[c.predio];
      if (!P) { const { datos, en } = await rpc("app_analisis", { p_predio: c.predio }); P = analisisCache[c.predio] = FPAnalisis.preparar(datos); if (P) P.en = en; }
      if (panel !== "analisis" || !$("cePanel")) return;
      const pintar = () => { el.innerHTML = aviso(P && P.en) + FPAnalisis.html(P, Object.assign({ lugar: c.lugar }, estadoAn)); FPAnalisis.conectar(el, estadoAn, (n) => { estadoAn = { clase: n.clase, param: n.param }; pintar(); }); };
      pintar();
    } catch (e) { falla(el, e); }
  }
  /* Documentos (NG-FUE-1): los originales vinculados a los datos de este predio o sector (app_fuentes, solo lectura, RLS).
     El original oficial queda en OneDrive (ruta + huella). Si existe copia de consulta privada (PDF aprobados, fotos reducidas),
     se abre con un enlace firmado que dura 5 minutos; la copia tiene su propia huella y apunta al original. */
  const GRUPOS = [["informe", "Informes aprobados"], ["analisis", "Análisis de laboratorio"], ["planilla", "Planillas"], ["foto", "Fotos"], ["audio", "Audios"], ["documento", "Otros documentos"], ["datos", "Datos y respaldos"]];
  const kb = (b) => (!b ? "" : b >= 1048576 ? (b / 1048576).toFixed(1).replace(".", ",") + " MB" : Math.max(1, Math.round(b / 1024)) + " KB");
  let docsAct = [];
  async function panelDocumentos(el) {
    const c = contexto(); if (!c) return;
    el.innerHTML = '<p class="note">Consultando documentos…</p>';
    try {
      const { datos, en } = await rpc("app_fuentes", { p_lugar: c.lugar });
      // copias de consulta registradas (E2): si la consulta falla o aún no existe en la base, los documentos se muestran igual
      const copias = await rpc("app_copias_consulta", { p_lugar: c.lugar }).then((r) => r.datos || []).catch(() => []);
      if (panel !== "documentos" || !$("cePanel")) return;
      const porSha = Object.fromEntries(copias.map((x) => [x.sha_original, x.consulta]));
      docsAct = (datos || []).map((d) => (porSha[d.sha256] ? Object.assign({}, d, { consulta: porSha[d.sha256] }) : d));
      if (!docsAct.length) { el.innerHTML = aviso(en) + '<p class="note">Todavía no hay documentos vinculados a este lugar en el núcleo.</p>'; return; }
      // A la vista: informes aprobados, análisis y todo lo que tenga copia para abrir. Lo demás (fotos, audios, planillas, respaldos)
      // queda plegado en «Otros originales»: no se borra nada y cada uno sigue con su ruta en OneDrive y su huella (pedido del director 23-12).
      const item = ([d, i]) => `<div class="item doc" data-doc="${i}"><b>${esc(d.nombre)}</b>` +
        `<span class="note">${esc(fecha(d.fecha))}${(d.lugares || []).length ? " · " + esc(d.lugares.join(", ")) : ""} · ${d.datos} dato(s) vinculado(s)${d.bytes ? " · " + kb(d.bytes) : ""}</span>` +
        (d.consulta && d.consulta.ruta ? `<button type="button" data-abrir="${i}">Abrir${d.consulta.reducida ? " (copia reducida)" : ""}</button>` : d.uri ? `<a href="${esc(d.uri)}" target="_blank" rel="noopener">Abrir</a>` : "") +
        `<span class="note ruta">Original: ${esc(d.ruta)} · huella ${esc(String(d.sha256).slice(0, 12))}…</span></div>`;
      const aLaVista = (d) => d.grupo === "informe" || d.grupo === "analisis" || !!(d.consulta && d.consulta.ruta) || !!d.uri;
      const grupos = (vista) => GRUPOS.map(([g, t]) => { const xs = docsAct.map((d, i) => [d, i]).filter(([d]) => d.grupo === g && aLaVista(d) === vista); if (!xs.length) return "";
        return `<h3>${esc(t)} <small class="note">(${xs.length})</small></h3>` + xs.map(item).join(""); }).join("");
      const nOtros = docsAct.filter((d) => !aLaVista(d)).length;
      el.innerHTML = aviso(en) + `<p class="note">${docsAct.length} documento(s). El original oficial está en OneDrive; aquí se ve dónde y con qué huella.</p>` +
        (grupos(true) || '<p class="note">No hay informes ni análisis vinculados a este lugar.</p>') +
        (nOtros ? `<details class="otros-docs"><summary>Otros originales (${nOtros}): fotos, audios, planillas y respaldos</summary><p class="note">Se guardan como respaldo en OneDrive; se muestran solo para ubicarlos.</p>${grupos(false)}</details>` : "");
      el.onclick = (e) => { const b = e.target.closest("[data-abrir]"); if (b) abrirCopia(docsAct[+b.dataset.abrir], b); };
    } catch (e) { falla(el, e); }
  }
  async function abrirCopia(d, btn) {
    const w = window.open("", "_blank"); // se abre ya (en el toque) para que el teléfono no lo bloquee; la dirección llega después
    const m = btn.parentElement.querySelector(".msg") || btn.insertAdjacentElement("afterend", Object.assign(document.createElement("span"), { className: "note msg" }));
    try {
      const token = await FPSesion.token(); if (!token) throw new Error("sin señal o sesión vencida: el documento no se puede abrir ahora");
      const ruta = String(d.consulta.ruta).split("/").map(encodeURIComponent).join("/");
      const r = await fetch(API + "/storage/v1/object/sign/" + encodeURIComponent(d.consulta.bucket || "consulta") + "/" + ruta, { method: "POST", headers: { apikey: CLAVE, authorization: "Bearer " + token, "content-type": "application/json" }, body: JSON.stringify({ expiresIn: 300 }) });
      const b = await r.json().catch(() => null);
      if (!r.ok || !b || !(b.signedURL || b.signedUrl)) throw new Error((b && (b.message || b.error)) || "no se pudo abrir (" + r.status + ")");
      const url = API + "/storage/v1" + (b.signedURL || b.signedUrl);
      if (w) w.location.href = url; else location.href = url; m.textContent = "";
    } catch (e) { if (w) w.close(); m.textContent = e.message || String(e); }
  }
  function panelInformes(el) {
    const fv = (fichaAct && fichaAct.ficha) || {};
    el.innerHTML = `<div class="item previsto"><b>Informes · previsto (etapa 3)</b><span>Aquí se armará el informe del predio a partir de esta misma ficha: análisis, línea de tiempo, decisiones vigentes y carencias. Primero la revisión con la ficha viva, después su aprobación y un único PDF de máximo 2 hojas.</span><span class="note">Todavía no está activo. No usa inteligencia artificial ni genera gastos.</span></div>` +
      (fv.ultimo_informe && fv.ultimo_informe.hecho ? `<p class="note">Último informe registrado: ${esc(fecha(fv.ultimo_informe.fecha))}.</p>` : "");
  }
  function panelChat(el) {
    el.innerHTML = `<div class="item previsto"><b>Chat FitoPulso · previsto (etapa 5)</b><span>Preguntas sobre este predio o sector («¿cómo ha cambiado el nitrato en S3?») respondidas solo con sus registros y con la cita de cada dato.</span><span class="note">No está activo: necesita autorizar un modelo de inteligencia artificial, que tiene costo. Mientras tanto, use «Buscar» y «Análisis».</span></div>`;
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
  document.addEventListener("fp:sel", (e) => { const antes = predio + "|" + lugar; seguir(e.detail || {}); if (predio + "|" + lugar !== antes) { estadoAn = { clase: "", param: "" }; if (predios.length) mostrar(pestana); } });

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
