/* NG-INT-4 · Respuestas del encargado por WhatsApp → paquete para la puerta única del núcleo (ng.incorporar_paquete v2).
   El encargado no cambia nada: responde en el mismo chat («2 hecho», foto, audio, «3 no, faltó gente»).
   El asesor exporta ese chat desde WhatsApp (con archivos) y lo abre aquí. La app:
     1. busca en el chat la hoja enviada desde este teléfono y sabe qué decisión es cada número;
     2. reconoce las respuestas posteriores del encargado y une fotos y audios a la tarea más cercana en el tiempo;
     3. muestra la lista armada para revisar con un toque;
     4. arma el paquete (hechos «ejecución declarada por el encargado» + vínculo «ejecuta» + originales con SHA-256).
   No escribe en la base: el paquete se guarda en el teléfono / OneDrive y entra al núcleo solo por la puerta única.
   No guarda nombres, teléfonos ni mensajes ajenos a la hoja; el chat exportado completo no sale del teléfono. */
(function () {
  const VERSION = "respuestas 2026.12.13-3";
  const $ = (id) => document.getElementById(id);
  const esc = (x) => String(x ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const enc = new TextEncoder();
  const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
  const sha256 = async (u8) => hex(await crypto.subtle.digest("SHA-256", u8));
  const sinTildes = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const norm = (s) => String(s || "").replace(/[‎‏‪-‮]/g, "").replace(/\s+/g, " ").trim();
  const horaCL = (iso) => new Date(iso).toLocaleString("es-CL", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "America/Santiago" });

  /* ---------- ZIP de WhatsApp (puede venir comprimido: deflate) ---------- */
  async function inflar(u8) {
    const ds = new DecompressionStream("deflate-raw");
    const out = await new Response(new Blob([u8]).stream().pipeThrough(ds)).arrayBuffer();
    return new Uint8Array(out);
  }
  async function leerZip(blob) {
    const u8 = new Uint8Array(await blob.arrayBuffer()), v = new DataView(u8.buffer); let eo = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { eo = i; break; }
    if (eo < 0) throw new Error("el archivo no es un ZIP válido");
    const n = v.getUint16(eo + 10, true); let p = v.getUint32(eo + 16, true); const out = []; const dec = new TextDecoder();
    for (let k = 0; k < n; k++) {
      if (v.getUint32(p, true) !== 0x02014b50) throw new Error("ZIP dañado");
      const method = v.getUint16(p + 10, true), csize = v.getUint32(p + 20, true);
      const nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), lo = v.getUint32(p + 42, true);
      const name = dec.decode(u8.subarray(p + 46, p + 46 + nl));
      const ini = lo + 30 + v.getUint16(lo + 26, true) + v.getUint16(lo + 28, true);
      const raw = u8.slice(ini, ini + csize);
      if (!name.endsWith("/")) out.push({ name: name.split("/").pop(), data: method === 0 ? raw : method === 8 ? await inflar(raw) : null });
      p += 46 + nl + xl + cl;
    }
    return out.filter((f) => f.data);
  }

  /* ---------- lectura del chat exportado (Android e iPhone, formato chileno día/mes) ---------- */
  function offsetEn(ms) { // desfase (min) de America/Santiago en ese instante, con horario de verano
    const f = new Intl.DateTimeFormat("en-US", { timeZone: "America/Santiago", timeZoneName: "longOffset" }).formatToParts(new Date(ms));
    const z = (f.find((x) => x.type === "timeZoneName") || {}).value || "GMT-03:00"; const m = z.match(/GMT([+-])(\d{2}):?(\d{2})?/);
    return m ? (m[1] === "-" ? -1 : 1) * (+m[2] * 60 + +(m[3] || 0)) : 0;
  }
  function isoChile(y, mo, d, h, mi, s) { // hora del teléfono (Chile) → instante UTC
    if (y < 100) y += 2000; const base = Date.UTC(y, mo - 1, d, h, mi, s || 0);
    let t = base - offsetEn(base) * 60000; t = base - offsetEn(t) * 60000;
    return new Date(t).toISOString();
  }
  const RE_AND = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap])?\.?\s*(?:m\.?)?\s*[-–]\s+([^:]+?):\s([\s\S]*)$/i;
  const RE_IOS = /^\[(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap])?\.?\s*(?:m\.?)?\]\s+([^:]+?):\s([\s\S]*)$/i;
  const RE_ADJ = [/^(.+?\.\w{2,5})\s*\((?:archivo adjunto|file attached)\)\s*([\s\S]*)$/i, /^<(?:adjunto|attached):\s*(.+?\.\w{2,5})>\s*([\s\S]*)$/i];
  const RE_OMITIDO = /<(?:multimedia omitido|media omitted|archivo omitido)>|(?:imagen|audio|video|sticker) omitid[oa]/i;
  function leerChat(texto) {
    const msgs = [];
    for (const linea0 of texto.replace(/\r/g, "").split("\n")) {
      const linea = linea0.replace(/[‎‏‪-‮]/g, "");
      const m = linea.match(RE_IOS) || linea.match(RE_AND);
      if (m) {
        let h = +m[4]; const ap = (m[7] || "").toLowerCase(); if (ap === "p" && h < 12) h += 12; if (ap === "a" && h === 12) h = 0;
        const msg = { en: isoChile(+m[3], +m[2], +m[1], h, +m[5], +(m[6] || 0)), autor: m[8].trim(), texto: m[9] };
        for (const r of RE_ADJ) { const a = msg.texto.match(r); if (a) { msg.adjunto = a[1].trim(); msg.texto = a[2].trim(); break; } }
        if (RE_OMITIDO.test(msg.texto)) { msg.omitido = true; msg.texto = ""; }
        msgs.push(msg);
      } else if (msgs.length && linea.trim()) msgs[msgs.length - 1].texto += "\n" + linea; // mensaje de varias líneas
    }
    return msgs;
  }

  /* ---------- «2 hecho», «1 y 3 listos», «hecho el 4», «todo listo», «3 no, faltó gente» ---------- */
  const SI = "hech[oa]s?|list[oa]s?|ok|okey|terminad[oa]s?|realizad[oa]s?|aplicad[oa]s?|lista|hice|hicimos|ya esta|ya quedo|quedo|✅|👍|✔️?";
  const NO = "no|pendientes?|falt[oóa]\\w*|no se pudo|no alcanz\\w*|mañana|manana";
  const NUMS = "(\\d{1,2}(?:\\s*(?:,|y|e|-|\\s)\\s*\\d{1,2})*)";
  const nums = (s, max) => [...new Set((s.match(/\d{1,2}/g) || []).map(Number).filter((x) => x >= 1 && x <= max))];
  function interpretar(texto, max) {
    const t = sinTildes(norm(texto)).replace(/\b(?:la|el|las|los|tarea|tareas|punto|n[°º]|nro\.?|numero)\s+(?=\d)/g, "");
    const res = [];
    const add = (ns, estado) => { for (const n of ns) if (!res.some((r) => r.n === n)) res.push({ n, estado }); };
    if (!/\d/.test(t) && (new RegExp(`\\b(?:todo|todas?|todos)\\s+(?:${SI})`).test(t) || new RegExp(`(?:${SI})\\s+(?:todo|todas?|todos)\\b`).test(t))) add([...Array(max)].map((_, i) => i + 1), "hecho");
    let m; const reNoA = new RegExp(`(?:^|[^\\d])${NUMS}\\s*[-:.)]?\\s*(?:${NO})\\b`, "g");
    while ((m = reNoA.exec(t))) add(nums(m[1], max), "no_hecho");
    const reSiA = new RegExp(`(?:^|[^\\d])${NUMS}\\s*[-:.)]?\\s*(?:${SI})`, "g");
    while ((m = reSiA.exec(t))) add(nums(m[1], max), "hecho");
    const reSiB = new RegExp(`(?:${SI})\\s*[-:.]?\\s*${NUMS}(?![\\d:])`, "g");
    while ((m = reSiB.exec(t))) add(nums(m[1], max), "hecho");
    if (!res.length && max === 1 && new RegExp(`(?:^|\\s)(?:${SI})(?:\\s|$|[.!,])`).test(t + " ")) add([1], "hecho");
    return res;
  }

  /* ---------- emparejar: hoja enviada → respuestas del encargado → tareas ---------- */
  function hojasGuardadas(predio) { return JSON.parse(localStorage.getItem("fp-central-hojas:" + predio) || "[]"); }
  function buscarHoja(msgs, hojas) {
    // la hoja es un mensaje que empieza con «FitoPulso · … · tareas»; se empareja por su texto (o por la hora, si se corrigió al enviar)
    const cand = msgs.map((m, i) => ({ m, i })).filter(({ m }) => /FitoPulso\s*·.*·\s*tareas/i.test(m.texto));
    for (let k = cand.length - 1; k >= 0; k--) {
      const { m, i } = cand[k];
      const h = hojas.find((h) => norm(h.texto) === norm(m.texto)) ||
        hojas.filter((h) => Math.abs(new Date(h.en) - new Date(m.en)) < 2 * 3600e3).sort((a, b) => Math.abs(new Date(a.en) - new Date(m.en)) - Math.abs(new Date(b.en) - new Date(m.en)))[0];
      if (h) return { hoja: h, i, asesor: m.autor };
    }
    return null;
  }
  function emparejar(msgs, hoja, desde, asesor) {
    const max = hoja.tareas.length, filas = hoja.tareas.map((t) => ({ ...t, estado: "sin_respuesta", mensajes: [], adjuntos: [] }));
    const sueltos = []; let ultimo = null; // última tarea mencionada por el encargado (para unir fotos y audios)
    for (const m of msgs.slice(desde + 1)) {
      if (m.autor === asesor) continue; // solo lo que responde el encargado
      if (m.adjunto || m.omitido) {
        const item = { en: m.en, nombre: m.adjunto || null, omitido: !!m.omitido, texto: m.texto };
        const r = m.texto ? interpretar(m.texto, max) : [];
        if (r.length) { for (const x of r) aplicar(filas[x.n - 1], x.estado, m); filas[r[0].n - 1].adjuntos.push(item); ultimo = { n: r[0].n, en: m.en }; }
        else if (ultimo && Math.abs(new Date(m.en) - new Date(ultimo.en)) <= 15 * 60e3) filas[ultimo.n - 1].adjuntos.push(item);
        else sueltos.push({ ...item, tipo: "adjunto" });
        continue;
      }
      const r = interpretar(m.texto, max);
      if (!r.length) { if (norm(m.texto)) sueltos.push({ en: m.en, texto: m.texto, tipo: "mensaje" }); continue; }
      for (const x of r) aplicar(filas[x.n - 1], x.estado, m);
      ultimo = { n: r[r.length - 1].n, en: m.en };
      // fotos o audios enviados justo ANTES del número (≤15 min) también son de esa tarea
      for (let j = sueltos.length - 1; j >= 0; j--) { const s = sueltos[j]; if (s.tipo === "adjunto" && new Date(m.en) - new Date(s.en) <= 15 * 60e3) { filas[r[0].n - 1].adjuntos.unshift(s); sueltos.splice(j, 1); } }
    }
    return { filas, sueltos };
  }
  function aplicar(f, estado, m) { if (!f.mensajes.some((x) => x.en === m.en && x.texto === m.texto)) f.mensajes.push({ en: m.en, texto: norm(m.texto) }); f.estado = estado; } // el último mensaje del encargado sobre esa tarea manda

  /* ---------- paquete para la puerta única (formato fitopulso_ng_paquete_v1, lo acepta ng.incorporar_paquete v2) ---------- */
  const TIPO_ARCH = (n) => /\.(jpe?g|png|webp|heic)$/i.test(n) ? ["foto", "image/jpeg"] : /\.(opus|ogg|m4a|mp3|aac|amr|wav)$/i.test(n) ? ["audio", "audio/ogg"] : /\.(mp4|3gp|mov)$/i.test(n) ? ["video", "video/mp4"] : ["documento", "application/octet-stream"];
  async function armarPaquete(hoja, filas, archivos, nombreZip) {
    const carpeta = "FitoPulso_respaldos_datos/whatsapp_encargado/" + nombreZip;
    const autor = "encargado:" + hoja.predio, fuentes = [], fmeta = {}, hechos = [], vinculos = [], originales = [];
    const hojaU8 = enc.encode(hoja.texto), hojaSha = await sha256(hojaU8);
    fuentes.push({ sha256: hojaSha, nombre: "hoja_" + hoja.id.split(":").pop() + ".txt", tipo: "documento", bytes: hojaU8.length, copia: carpeta + "/originales/" + hojaSha + ".txt", descripcion: "Hoja de tareas enviada al encargado por WhatsApp (texto exacto)" });
    fmeta[hojaSha] = { via: "whatsapp", clase: "hoja_encargado", hoja: hoja.id, enviada_en: hoja.en };
    originales.push({ name: "originales/" + hojaSha + ".txt", data: hojaU8 });
    const faltan = [];
    for (const f of filas) {
      if (f.estado !== "hecho" && f.estado !== "no_hecho") continue;
      const shas = [];
      for (const a of f.adjuntos) {
        if (a.omitido || !a.nombre) { faltan.push(f.n); continue; }
        const u8 = archivos.get(a.nombre); if (!u8) { faltan.push(f.n); continue; }
        const s = await sha256(u8), [tipo] = TIPO_ARCH(a.nombre), ext = (a.nombre.match(/\.(\w+)$/) || [, "bin"])[1].toLowerCase();
        if (!fuentes.some((x) => x.sha256 === s)) {
          fuentes.push({ sha256: s, nombre: a.nombre, tipo, bytes: u8.length, copia: carpeta + "/originales/" + s + "." + ext, descripcion: "Adjunto de la respuesta del encargado por WhatsApp" });
          fmeta[s] = { via: "whatsapp", clase: "respuesta_encargado", recibido_en: a.en, hoja: hoja.id, tarea: f.n };
          originales.push({ name: "originales/" + s + "." + ext, data: u8 });
        }
        shas.push(s);
      }
      const primero = f.mensajes[0] || f.adjuntos[0];
      const huella = (await sha256(enc.encode(JSON.stringify([hoja.id, f.n, f.estado, f.mensajes, shas])))).slice(0, 16);
      const id = "wa:" + hoja.id.slice(5) + ":t" + f.n + ":" + huella;
      const literal = f.mensajes.map((m) => m.texto).filter(Boolean).join(" / ") || (shas.length ? "(foto o audio sin texto)" : "");
      const datos = { declarado_por: "encargado", via: "whatsapp", afirmacion: "declarada", estado: f.estado === "hecho" ? "hecha" : "no_realizada",
        hoja: hoja.id, tarea: f.n, decision: f.hecho, mensajes: f.mensajes, adjuntos: shas, tiempo: { capturado_en: primero.en, certeza: "dicho" } };
      hechos.push({ id, org_id: hoja.org_id, lugar_id: f.lugar_id, tipo: f.estado === "hecho" ? "ejecucion" : "nota", etapa: f.estado === "hecho" ? "ejecutado" : null,
        naturaleza: "original", hecho_en: primero.en, autor, origen: "persona", datos,
        texto: (f.estado === "hecho" ? "Encargado declara hecha la tarea " : "Encargado declara NO realizada la tarea ") + f.n + " (" + f.lugar + ": " + f.texto.slice(0, 120) + "). Mensaje: " + literal });
      vinculos.push({ de: id, relacion: f.estado === "hecho" ? "ejecuta" : "se_basa_en", a_hecho: f.hecho, autor });
      vinculos.push({ de: id, relacion: "informado_por", a_fuente: hojaSha, autor });
      for (const s of shas) vinculos.push({ de: id, relacion: "evidencia", a_fuente: s, autor });
    }
    const paquete = { formato: "fitopulso_ng_paquete_v1", creado_en: new Date().toISOString(),
      origen: { app: "FitoPulso piloto · respuestas del encargado por WhatsApp (" + VERSION + ")", responsable: "asesor" },
      lugares: [], recursos: [], fuentes, fuentes_metadatos: fmeta, hechos, ubicaciones: [], vinculos };
    return { paquete, originales, faltan: [...new Set(faltan)] };
  }
  async function zipPaquete(paquete, originales) {
    const pj = enc.encode(JSON.stringify(paquete, null, 1)); const files = [{ name: "paquete_ng.json", data: pj }, ...originales];
    const sums = (await Promise.all(files.map(async (f) => (await sha256(f.data)) + "  " + f.name))).join("\n") + "\n";
    files.push({ name: "SHA256SUMS", data: enc.encode(sums) });
    files.push({ name: "LEEME.txt", data: enc.encode("Respuestas del encargado (WhatsApp) para el núcleo FitoPulso NG.\nEntra al núcleo SOLO por la puerta única: ng.incorporar_paquete(paquete_ng.json, sha256 de paquete_ng.json, nombre, copia, 'paquete').\nNo contiene nombres ni teléfonos; el chat exportado no se incluye.\n") });
    return { zip: FPZip.crearZip(files), shaPaquete: await sha256(pj) };
  }

  /* ---------- pantalla ---------- */
  let estado = null; // { hoja, filas, sueltos, archivos, predio }
  async function abrir(files) {
    const msg = $("waMsg"), p = window.__central && __central.predio();
    if (!p) { msg.innerHTML = '<span class="err">Entra con tu usuario y elige el predio primero.</span>'; return; }
    msg.textContent = "Leyendo…"; const archivos = new Map(); let chat = null;
    try {
      for (const f of files) {
        if (/\.zip$/i.test(f.name)) { for (const x of await leerZip(f)) { if (/\.txt$/i.test(x.name) && !chat) chat = new TextDecoder().decode(x.data); else archivos.set(x.name, x.data); } }
        else if (/\.txt$/i.test(f.name) && !chat) chat = await f.text();
        else archivos.set(f.name, new Uint8Array(await f.arrayBuffer()));
      }
    } catch (e) { msg.innerHTML = '<span class="err">No se pudo leer: ' + esc(e.message || e) + "</span>"; return; }
    if (!chat) { msg.innerHTML = '<span class="err">No encontré el chat (.txt). En WhatsApp: chat del encargado → ⋮ → Más → Exportar chat → Incluir archivos.</span>'; return; }
    const msgs = leerChat(chat); const h = buscarHoja(msgs, hojasGuardadas(p.id));
    if (!h) { msg.innerHTML = '<span class="err">En este chat no está la hoja de tareas enviada desde este teléfono para ' + esc(p.nombre || p.codigo) + ". Revisa que sea el chat del encargado y el predio elegido arriba.</span>"; return; }
    const { filas, sueltos } = emparejar(msgs, h.hoja, h.i, h.asesor);
    estado = { hoja: h.hoja, filas, sueltos, archivos, predio: p };
    msg.textContent = ""; pintar();
  }
  const ETQ = { hecho: "hecha", no_hecho: "no se hizo", sin_respuesta: "sin respuesta" };
  function pintar() {
    const { hoja, filas, sueltos } = estado;
    $("waLista").innerHTML = `<p class="note">Hoja enviada el ${esc(horaCL(hoja.en))} · ${filas.length} tarea(s). Revisa y corrige si hace falta.</p>` +
      filas.map((f, i) => `<div class="item"><span><b>${f.n}. ${esc(f.lugar)}</b>: ${esc(f.texto.slice(0, 140))}</span>
        <select data-f="${i}" aria-label="Estado de la tarea ${f.n}">${Object.entries(ETQ).map(([k, v]) => `<option value="${k}"${f.estado === k ? " selected" : ""}>${v}</option>`).join("")}</select>
        <span class="note">${f.mensajes.map((m) => esc(horaCL(m.en)) + " «" + esc(m.texto.slice(0, 160)) + "»").join("<br>") || "—"}${f.adjuntos.length ? "<br>" + f.adjuntos.map((a) => a.omitido ? "⚠ archivo no incluido en la exportación" : "📎 " + esc(a.nombre)).join(" · ") : ""}</span></div>`).join("") +
      (sueltos.length ? `<h3>Sin número (elige a qué tarea van o déjalos fuera)</h3>` + sueltos.map((s, j) => `<div class="item"><span class="note">${esc(horaCL(s.en))} ${s.tipo === "adjunto" ? (s.omitido ? "⚠ archivo no incluido" : "📎 " + esc(s.nombre)) : "«" + esc(s.texto.slice(0, 160)) + "»"}</span>
        <select data-s="${j}" aria-label="Tarea del mensaje sin número"><option value="">dejar fuera</option>${filas.map((f) => `<option value="${f.n}">tarea ${f.n} (hecha)</option>`).join("")}</select></div>`).join("") : "") +
      `<div class="row"><button class="b p" id="waPreparar">Preparar registro</button></div>`;
    $("waLista").onchange = (e) => {
      const a = e.target.dataset.f, b = e.target.dataset.s;
      if (a !== undefined) filas[+a].estado = e.target.value;
      if (b !== undefined && e.target.value) { const s = sueltos[+b], f = filas[+e.target.value - 1]; if (s.tipo === "adjunto") f.adjuntos.push(s); else aplicar(f, "hecho", s); f.estado = f.estado === "sin_respuesta" ? "hecho" : f.estado; sueltos.splice(+b, 1); pintar(); }
    };
    $("waPreparar").onclick = preparar;
  }
  async function preparar() {
    const { hoja, filas, archivos, predio } = estado, msg = $("waMsg");
    const n = filas.filter((f) => f.estado === "hecho" || f.estado === "no_hecho").length;
    if (!n) { msg.innerHTML = '<span class="err">No hay tareas marcadas como hechas o no hechas.</span>'; return; }
    const nombre = "respuestas_" + String(predio.codigo || predio.nombre || "predio").replace(/\W+/g, "-") + "_" + new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "") + ".zip";
    const { paquete, originales, faltan } = await armarPaquete(hoja, filas, archivos, nombre);
    const { zip, shaPaquete } = await zipPaquete(paquete, originales);
    window.__resp.ultimo = { paquete, shaPaquete, nombre };
    const file = new File([zip], nombre, { type: "application/zip" }); let via = "descarga";
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: nombre }); via = "compartir"; } catch (e) { if (e.name === "AbortError") { msg.textContent = "Cancelado: no se guardó."; return; } }
    }
    if (via === "descarga") { const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = nombre; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000); }
    msg.innerHTML = `<span class="ok">Listo: ${paquete.hechos.length} respuesta(s) y ${paquete.fuentes.length - 1} archivo(s) en ${esc(nombre)}.</span> ` +
      (via === "compartir" ? "Guárdalo en OneDrive › FitoPulso_respaldos_datos › whatsapp_encargado." : "Quedó en Descargas; súbelo a OneDrive › FitoPulso_respaldos_datos › whatsapp_encargado.") +
      (faltan.length ? ` <span class="err">Faltan archivos de la tarea ${faltan.join(", ")}: exporta el chat «Incluyendo archivos».</span>` : "") +
      " Entra al núcleo por la puerta única.";
  }

  function montar() {
    if (!$("waArchivo")) return;
    $("waArchivo").onchange = (e) => { if (e.target.files.length) abrir([...e.target.files]); e.target.value = ""; };
  }
  window.__resp = { VERSION, leerChat, interpretar, buscarHoja, emparejar, armarPaquete, zipPaquete, leerZip, abrir, ultimo: null };
  montar();
})();
