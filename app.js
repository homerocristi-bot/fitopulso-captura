/* FitoPulso Captura · PFM-1 tramo 3 · datos sintéticos
   Principio: el original (audio, fotos, nota escrita) se guarda una vez y no se modifica.
   Todo lo demás (transcripciones, lecturas, revisiones) son capas nuevas que lo referencian por su huella SHA-256. */
"use strict";
(() => {
const VERSION = "2026.12.03-1";
const PREDIOS = [
  { id: "p-tilos", nombre: "Agrícola Los Tilos (sintético)", sectores: [
    { id: "s1", n: "Sector 1", d: "Invernadero · tomate larga vida · 0,5 ha" },
    { id: "s2", n: "Sector 2", d: "Invernadero · tomate cherry · 0,4 ha" },
    { id: "s3", n: "Sector 3", d: "Invernadero · tomate injertado · 0,6 ha" },
    { id: "s4", n: "Sector 4", d: "Aire libre · tomate industrial · 2,0 ha" }] },
  { id: "p-sanramon", nombre: "Parcela San Ramón (sintético)", sectores: [
    { id: "s1", n: "Sector 1", d: "Aire libre · tomate de consumo fresco · 1,5 ha" },
    { id: "s2", n: "Sector 2", d: "Invernadero · tomate larga vida · 0,3 ha" }] }];
/* Labores de tomate reconocidas en el dictado. La lectura propone; el asesor confirma. */
const LABORES = [
  ["desbrote", /desbrot|\b(elimin|sac|quit|retir|cort|limpi)\w*\s+(\w+\s+){0,2}(brotes|chupones|hijuelos|axilares)/i],
  ["deshoje", /deshoj|\b(elimin|sac|quit|retir|cort|baj)\w*\s+(\w+\s+){0,2}hojas/i],
  ["bajada y tutorado de plantas", /tutor|enrollar|enrolla|\bbaj\w*\s+(las\s+)?plantas|descolg/i],
  ["despunte", /despunt|\bcap(ar|en|aron)\b/i],
  ["raleo de racimos o frutos", /ralea|raleo/i],
  ["riego", /\breg(ar|aron|ó)\b|riego|goteo|gotero/i],
  ["aplicación fitosanitaria o nutricional", /\baplic\w+|fumig|pulveriz/i],
  ["monitoreo", /monitore|trampa|revisar|muestre/i]];
const BROTES = /\b(brotes|chupones|hijuelos|axilares)\b/i;
const CATS = ["observación", "medición", "hipótesis", "problema sanitario", "trabajo indicado", "ejecución declarada", "recomendación"];

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmtB = (n) => n < 1024 ? n + " B" : n < 1048576 ? (n / 1024).toFixed(1) + " KB" : (n / 1048576).toFixed(2) + " MB";
const uid = () => crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const sha = async (blob) => hex(await crypto.subtle.digest("SHA-256", blob instanceof Blob ? await blob.arrayBuffer() : blob));
const shaTxt = (t) => sha(new TextEncoder().encode(t));
const fecha = (ts) => new Date(ts).toLocaleString("es-CL", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
const mmss = (s) => Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
const EXT = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic", "audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "m4a", "audio/x-m4a": "m4a", "audio/mpeg": "mp3", "audio/wav": "wav", "audio/amr": "amr", "audio/3gpp": "3gp", "video/mp4": "mp4", "video/webm": "webm" };
const ext = (type, name) => EXT[(type || "").split(";")[0]] || ((name || "").match(/\.([a-z0-9]{2,5})$/i)?.[1]?.toLowerCase()) || "bin";

const state = { predio: PREDIOS[0].id, sector: "s1", pend: [], transc: [], rec: null, cam: null };
try { const s = JSON.parse(localStorage.getItem("fp-sel") || "{}"); if (s.predio) state.predio = s.predio; if (s.sector) state.sector = s.sector; } catch (e) {}

/* ================= IndexedDB ================= */
let idb;
function openDB() {
  return new Promise((res, rej) => {
    let r; try { r = indexedDB.open("fitopulso-captura", 1); } catch (e) { return rej(e); }
    r.onupgradeneeded = () => {
      const d = r.result;
      d.createObjectStore("registros", { keyPath: "id" });
      d.createObjectStore("originales", { keyPath: "sha256" }); // direccionado por contenido
      d.createObjectStore("ajustes", { keyPath: "k" });
    };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); r.onblocked = () => rej(new Error("base bloqueada por otra pestaña"));
  });
}
function tx(stores, mode, fn) {
  return new Promise((res, rej) => {
    const t = idb.transaction(stores, mode); let out;
    Promise.resolve(fn(t)).then((v) => (out = v), (e) => { try { t.abort(); } catch (_) {} rej(e); });
    t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error || new Error("transacción abortada"));
  });
}
const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const allRegs = () => tx(["registros"], "readonly", (t) => req(t.objectStore("registros").getAll()));
const getReg = (id) => tx(["registros"], "readonly", (t) => req(t.objectStore("registros").get(id)));
const getOrig = (h) => tx(["originales"], "readonly", (t) => req(t.objectStore("originales").get(h)));
const putReg = (r) => tx(["registros"], "readwrite", (t) => { t.objectStore("registros").put(r); });
const getAj = async (k, def) => { const v = await tx(["ajustes"], "readonly", (t) => req(t.objectStore("ajustes").get(k))); return v ? v.v : def; };
const setAj = (k, v) => tx(["ajustes"], "readwrite", (t) => { t.objectStore("ajustes").put({ k, v }); });

/* Añade una capa (transcripción, lectura, revisión) sin tocar el original; sube rev para que la sincronización la detecte. */
async function agregarCapa(id, campo, capa) {
  const r = await getReg(id); r[campo] = r[campo] || []; r[campo].push(capa); r.rev = (r.rev || 1) + 1; r.modificado = new Date().toISOString(); await putReg(r); return r;
}

/* ================= conexión ================= */
/* navigator.onLine dice «true» con wifi sin internet; por eso se confirma con una consulta real al alojamiento. */
let enLinea = navigator.onLine;
async function probarRed() {
  if (!navigator.onLine) return false;
  try { const c = new AbortController(); const t = setTimeout(() => c.abort(), 5000); const r = await fetch("salud.txt?t=" + Date.now(), { cache: "no-store", signal: c.signal }); clearTimeout(t); return r.ok; } catch (e) { return false; }
}
async function net() {
  const antes = enLinea; enLinea = await probarRed();
  $("net").textContent = enLinea ? "Con conexión" : "Sin conexión"; $("net").className = "pill " + (enLinea ? "on" : "off");
  if (enLinea && !antes) autoSync();
  return enLinea;
}
addEventListener("online", net); addEventListener("offline", net);
document.addEventListener("visibilitychange", () => { if (!document.hidden) net(); });
setInterval(() => { if (!document.hidden) net(); }, 30000);

/* ================= predio / sector ================= */
function drawSel() {
  $("predio").innerHTML = PREDIOS.map((p) => `<option value="${p.id}"${p.id === state.predio ? " selected" : ""}>${esc(p.nombre)}</option>`).join("");
  const p = PREDIOS.find((p) => p.id === state.predio) || PREDIOS[0];
  if (!p.sectores.some((s) => s.id === state.sector)) state.sector = p.sectores[0].id;
  $("sectores").innerHTML = p.sectores.map((s) => `<button class="chip" data-s="${s.id}" aria-pressed="${s.id === state.sector}">${esc(s.n)}<small>${esc(s.d)}</small></button>`).join("");
  try { localStorage.setItem("fp-sel", JSON.stringify({ predio: state.predio, sector: state.sector })); } catch (e) {}
}
$("predio").onchange = (e) => { state.predio = e.target.value; drawSel(); };
$("sectores").onclick = (e) => { const b = e.target.closest("[data-s]"); if (b) { state.sector = b.dataset.s; drawSel(); } };

/* ================= adjuntos en curso ================= */
function addFile(f, kind, extra) { if (!f || !f.size) return; state.pend.push({ file: f, kind, url: URL.createObjectURL(f), ...(extra || {}) }); drawPend(); }
function drawPend() {
  const a = state.pend.map((a, i) => a.kind === "foto"
    ? `<figure><img src="${a.url}" alt="Foto ${i + 1}"><figcaption>${fmtB(a.file.size)} · <a href="#" data-q="${i}">quitar</a></figcaption></figure>`
    : `<figure class="aud"><audio controls src="${a.url}"></audio><figcaption>Audio ${a.duracion_s ? mmss(a.duracion_s) + " · " : ""}${fmtB(a.file.size)}${a.silencio ? ' · <b style="color:var(--bad)">parece silencio</b>' : ""} · <a href="#" data-q="${i}">quitar</a></figcaption></figure>`).join("");
  const t = state.transc.map((t) => `<div class="capa"><span class="note">Texto en vivo (lectura automática, no es el original):</span><br>${esc(t.texto)}</div>`).join("");
  $("adjuntos").innerHTML = a + t;
}
$("adjuntos").onclick = (e) => {
  const q = e.target.closest("[data-q]"); if (!q) return; e.preventDefault();
  const a = state.pend.splice(+q.dataset.q, 1)[0]; URL.revokeObjectURL(a.url);
  if (a.kind === "audio") state.transc = state.transc.filter((t) => t.ref !== a); drawPend();
};
for (const [id, k] of [["fAudio", "audio"], ["fAudio2", "audio"], ["fFoto", "foto"], ["fFoto2", "foto"]])
  $(id).onchange = async (e) => { for (const f of [...e.target.files]) addFile(f, k, k === "audio" ? await analizarAudio(f) : null); e.target.value = ""; };
function limpiar() { state.pend.forEach((a) => URL.revokeObjectURL(a.url)); state.pend = []; state.transc = []; $("texto").value = ""; drawPend(); }
$("limpiar").onclick = () => { limpiar(); $("msg").textContent = ""; };

/* ================= dictado: grabación directa + texto en vivo opcional ================= */
function mimeAudio() {
  for (const m of ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4", "audio/webm"])
    if (window.MediaRecorder && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) return m;
  return "";
}
async function analizarAudio(blob) {
  // Duración y nivel máximo; sirve para avisar si el micrófono grabó silencio.
  try {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return {};
    const ac = new AC(); const buf = await ac.decodeAudioData(await blob.arrayBuffer()); ac.close();
    let pico = 0; const d = buf.getChannelData(0); for (let i = 0; i < d.length; i += 4) { const v = Math.abs(d[i]); if (v > pico) pico = v; }
    return { duracion_s: Math.round(buf.duration * 10) / 10, pico: Math.round(pico * 1000) / 1000, silencio: pico < 0.01 };
  } catch (e) { return {}; }
}
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

async function iniciarDictado() {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) { $("msg").innerHTML = '<span class="err">Este navegador no permite grabar dentro de la página. Usa «Más formas de agregar → Grabadora del sistema».</span>'; return; }
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
  catch (e) { $("msg").innerHTML = `<span class="err">No se pudo usar el micrófono (${esc(e.name || e.message)}). Revisa el permiso del micrófono para esta app.</span>`; return; }
  const mime = mimeAudio(); const rec = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 64000 } : undefined);
  const r = { stream, rec, chunks: [], t0: Date.now(), finales: [], parcial: "", srErr: null, sr: null, activo: true };
  rec.ondataavailable = (e) => { if (e.data && e.data.size) r.chunks.push(e.data); };
  rec.start(1000);
  // medidor de nivel: si se mueve, el micrófono está entregando sonido a la grabación
  try {
    const AC = window.AudioContext || window.webkitAudioContext; r.ac = new AC(); const an = r.ac.createAnalyser(); an.fftSize = 512;
    r.ac.createMediaStreamSource(stream).connect(an); const d = new Uint8Array(an.fftSize);
    const loop = () => { if (!r.activo) return; an.getByteTimeDomainData(d); let m = 0; for (const v of d) m = Math.max(m, Math.abs(v - 128)); $("nivel").style.width = Math.min(100, m / 128 * 220) + "%"; $("recT").textContent = mmss((Date.now() - r.t0) / 1000); requestAnimationFrame(loop); };
    loop();
  } catch (e) {}
  if ($("optVivo").checked && SR) {
    const start = () => {
      try {
        const s = new SR(); s.lang = "es-CL"; s.continuous = true; s.interimResults = true; r.sr = s;
        s.onresult = (ev) => { let p = ""; for (let i = ev.resultIndex; i < ev.results.length; i++) { const x = ev.results[i]; if (x.isFinal) r.finales.push(x[0].transcript.trim()); else p += x[0].transcript; } r.parcial = p; pintarVivo(r); };
        s.onerror = (ev) => { r.srErr = ev.error; pintarVivo(r); };
        s.onend = () => { if (r.activo && !["not-allowed", "service-not-allowed", "audio-capture", "language-not-supported"].includes(r.srErr)) setTimeout(start, 250); };
        s.start();
      } catch (e) { r.srErr = e.message; }
    };
    start();
  } else if ($("optVivo").checked) r.srErr = "no disponible en este navegador";
  state.rec = r;
  $("dictar").textContent = "■ Detener y guardar audio"; $("dictar").setAttribute("aria-pressed", "true");
  $("grabando").hidden = false; $("recInfo").textContent = (mime || "formato del navegador").split(";")[0]; pintarVivo(r);
}
function pintarVivo(r) {
  const err = r.srErr ? `<span class="note">Texto en vivo no disponible (${esc(r.srErr)}). El audio se graba igual.</span>` : "";
  $("vivo").innerHTML = esc(r.finales.join(" ")) + (r.parcial ? ` <span class="int">${esc(r.parcial)}</span>` : "") + (err ? "<br>" + err : "");
}
async function detenerDictado() {
  const r = state.rec; if (!r) return; r.activo = false; state.rec = null;
  try { r.sr && r.sr.stop(); } catch (e) {}
  await new Promise((res) => { r.rec.onstop = res; try { r.rec.requestData(); } catch (e) {} r.rec.stop(); });
  r.stream.getTracks().forEach((t) => t.stop()); try { r.ac && r.ac.close(); } catch (e) {}
  $("grabando").hidden = true; $("dictar").textContent = "🎙 Dictar"; $("dictar").setAttribute("aria-pressed", "false");
  const type = (r.rec.mimeType || r.chunks[0]?.type || "audio/webm");
  const blob = new File([new Blob(r.chunks, { type })], "dictado-" + new Date().toISOString().replace(/[:.]/g, "-") + "." + ext(type), { type });
  if (!blob.size) { $("msg").innerHTML = '<span class="err">La grabación quedó vacía. Prueba «Grabadora del sistema».</span>'; return; }
  const info = await analizarAudio(blob); info.duracion_s = info.duracion_s || Math.round((Date.now() - r.t0) / 100) / 10;
  addFile(blob, "audio", { ...info, grabado_en_app: true });
  const texto = r.finales.join(" ").trim();
  if (texto) { state.transc.push({ texto, motor: "reconocimiento de voz del teléfono (es-CL, en vivo)", ref: state.pend[state.pend.length - 1] }); drawPend(); }
  $("msg").innerHTML = info.silencio ? '<span class="err">El audio parece silencio. Revisa que otra app no esté usando el micrófono.</span>' : `<span class="ok">Audio de ${mmss(info.duracion_s)} listo para guardar.</span>${texto ? "" : r.srErr ? "" : " Sin texto en vivo."}`;
}
$("dictar").onclick = () => state.rec ? detenerDictado() : iniciarDictado();

/* ================= cámara dentro de la app (respaldo si la cámara del sistema falla) ================= */
$("camApp").onclick = async () => {
  $("camMsg").textContent = "";
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 4032 }, height: { ideal: 3024 } }, audio: false });
    state.cam = s; $("camVideo").srcObject = s; $("dlgCam").showModal();
  } catch (e) { $("msg").innerHTML = `<span class="err">No se pudo abrir la cámara (${esc(e.name || e.message)}).</span>`; }
};
const cerrarCam = () => { state.cam?.getTracks().forEach((t) => t.stop()); state.cam = null; $("dlgCam").close(); };
$("camCerrar").onclick = cerrarCam;
$("camTomar").onclick = async () => {
  const track = state.cam?.getVideoTracks()[0]; if (!track) return; let blob = null;
  try { if (window.ImageCapture) blob = await new ImageCapture(track).takePhoto(); } catch (e) {}
  if (!blob) { const v = $("camVideo"), c = document.createElement("canvas"); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext("2d").drawImage(v, 0, 0); blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.92)); }
  addFile(new File([blob], "foto-" + Date.now() + ".jpg", { type: blob.type || "image/jpeg" }), "foto");
  $("camMsg").textContent = "Foto agregada (" + fmtB(blob.size) + "). Puedes tomar otra o cerrar.";
};

/* ================= GPS (opcional, no bloquea) ================= */
function gps() {
  if (!$("optGps").checked || !navigator.geolocation) return Promise.resolve(null);
  return new Promise((res) => {
    const t = setTimeout(() => res(null), 4000);
    navigator.geolocation.getCurrentPosition((p) => { clearTimeout(t); res({ lat: +p.coords.latitude.toFixed(6), lon: +p.coords.longitude.toFixed(6), precision_m: Math.round(p.coords.accuracy), ts: new Date(p.timestamp).toISOString() }); },
      () => { clearTimeout(t); res(null); }, { enableHighAccuracy: true, timeout: 3800, maximumAge: 60000 });
  });
}

/* ================= guardar: original inmutable + huella + relectura ================= */
let dispositivo = null;
$("guardar").onclick = async () => {
  if (state.rec) await detenerDictado();
  const texto = $("texto").value;
  if (!texto.trim() && !state.pend.length) { $("msg").textContent = "Dicta, toma una foto o escribe algo antes de guardar."; return; }
  $("guardar").disabled = true; $("msg").textContent = "Guardando…";
  try {
    const p = PREDIOS.find((p) => p.id === state.predio), s = p.sectores.find((s) => s.id === state.sector);
    const archivos = [], blobs = [];
    for (const a of state.pend) {
      const f = a.file, h = await sha(f);
      archivos.push({ sha256: h, tipo: a.kind, mime: f.type || "", nombre: f.name || "", bytes: f.size, ...(a.duracion_s ? { duracion_s: a.duracion_s } : {}), ...(a.grabado_en_app ? { grabado_en_app: true } : {}) });
      blobs.push({ sha256: h, blob: new Blob([f], { type: f.type || "" }), bytes: f.size, mime: f.type || "", creado: new Date().toISOString() });
    }
    const ahora = new Date().toISOString(), id = uid();
    const reg = {
      esquema: "fitopulso-captura/registro-v1", id, rev: 1, creado: ahora, modificado: ahora, dispositivo,
      predio: { id: p.id, nombre: p.nombre }, sector: { id: s.id, n: s.n, d: s.d }, ubicacion: await gps(),
      original: { texto, sha256_texto: await shaTxt(texto), archivos },
      transcripciones: [], lecturas: [], revisiones: [], sync: {}
    };
    for (const t of state.transc) {
      const i = state.pend.indexOf(t.ref);
      reg.transcripciones.push({ texto: t.texto, sha256: await shaTxt(t.texto), motor: t.motor, audio_sha256: i >= 0 ? archivos[i].sha256 : null, creado: ahora });
    }
    await tx(["registros", "originales"], "readwrite", (t) => {
      const os = t.objectStore("originales"); for (const b of blobs) os.put(b);
      t.objectStore("registros").put(reg);
    });
    // relectura: se comprueba lo que quedó escrito, no lo que se intentó escribir
    let ok = 0; for (const a of archivos) { const b = await getOrig(a.sha256); if (b && b.blob.size === a.bytes && await sha(b.blob) === a.sha256) ok++; }
    if (ok !== archivos.length) throw new Error("la relectura no coincide (" + ok + "/" + archivos.length + ")");
    // borrador inmediato y sin conexión (lectura por reglas)
    await generarLectura(id);
    limpiar();
    $("msg").innerHTML = `<span class="ok">Guardado y verificado en el teléfono</span> · ${archivos.length} archivo(s)${reg.ubicacion ? " · con GPS" : ""}. Borrador listo en «Registros».`;
    render();
  } catch (e) { $("msg").innerHTML = `<span class="err">No se pudo guardar: ${esc(e.message || e)}. Lo capturado sigue en pantalla.</span>`; }
  finally { $("guardar").disabled = false; }
};

/* ================= borrador por reglas (sin conexión) ================= */
function baseTexto(r) {
  const partes = [];
  if (r.original.texto.trim()) partes.push(r.original.texto.trim());
  const ult = r.transcripciones.length ? r.transcripciones[r.transcripciones.length - 1] : null;
  if (ult) partes.push(ult.texto.trim());
  return partes.join(". ");
}
function reglas(r) {
  const t = baseTexto(r);
  const frases = t.split(/[.;\n]+|,\s*(?=(?:y|pero|no|hay|se|calibre|recomiendo)\s)/i).map((s) => s.trim()).filter(Boolean);
  const K = [["recomendación", /recomiend|sugiero|convendr[íi]a/i], ["ejecución declarada", /(se |ya |ayer )?(aplic[óo]|aplicaron|regaron|desbrotaron|deshojaron|se hizo|hicieron|pasaron)\b/i], ["trabajo indicado", /hay que|tienen que|falta|aplicar|regar|desbrotar|deshojar|eliminar|sacar|bajar|revisar|monitorear|programar|mejorar/i], ["medición", /\d+[,.]?\d*\s*(mm|mil[íi]metros|cm|ds\/m|ms|°|grados|brix|%|kg|litros|l\/ha|ppm)|\bbrix\b|calibre|\bce\b|\bph\b|conductividad/i], ["hipótesis", /puede ser|podr[íi]a ser|parece|posible|quiz[áa]s|sospecho/i], ["problema sanitario", /polilla|tuta|mosquita blanca|mosca blanca|trips|pulg[óo]n|ara[ñn]it|o[íi]dio|botrytis|tiz[óo]n|cancro|peca bacteriana|virus|pudrici[óo]n apical|nematodo|fusarium|alternaria|minador|plaga|hongo|daño/i]];
  const num = { uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6 }; const m = t.match(/sector\s+(\d+|uno|dos|tres|cuatro|cinco|seis)/i);
  const sm = m ? "Sector " + (num[m[1].toLowerCase()] || m[1]) : null;
  return {
    sector_mencionado: sm, resumen: "Lectura automática por reglas (tomate), hecha en el teléfono sin conexión. Revisa cada ítem.",
    items: frases.map((f) => {
      const c = (K.find(([, re]) => re.test(f)) || ["observación"])[0]; const dudas = [];
      if (/\bno\b|\bsin\b/i.test(f)) dudas.push("contiene negación: confirmar sentido");
      let labor = (LABORES.find(([, re]) => re.test(f)) || [null])[0];
      // En tomate «brotes» casi siempre es desbrote (eliminarlos). Si el verbo no lo dice, se propone y se marca la duda.
      if (BROTES.test(f) && labor !== "desbrote") {
        const verbo = (f.match(/([a-záéíóúñ]+)\s+(?:(?:los|las|el|la|unos|unas|esos|estos|todos|todas)\s+)*(?:brotes|chupones|hijuelos|axilares)/i) || [])[1];
        labor = "desbrote";
        dudas.push(`no queda claro qué hacer con los brotes${verbo ? " («" + verbo + "»)" : ""}; en tomate la labor habitual es desbrote (eliminar brotes). Confirmar`);
      }
      return { categoria: labor && c === "observación" ? "trabajo indicado" : c, texto: f, frase_origen: f, labor, duda: dudas.length > 0, motivo_duda: dudas.join("; ") || null };
    })
  };
}
function validar(r, lec) {
  const t = baseTexto(r);
  lec.items = (lec.items || []).map((it) => {
    const x = { categoria: CATS.includes(it.categoria) ? it.categoria : "observación", texto: String(it.texto || ""), frase_origen: String(it.frase_origen || ""), labor: it.labor || null, duda: !!it.duda, motivo_duda: it.motivo_duda || null };
    if (!CATS.includes(it.categoria)) { x.duda = true; x.motivo_duda = (x.motivo_duda ? x.motivo_duda + "; " : "") + "categoría no reconocida: " + it.categoria; }
    if (!x.frase_origen || !t.includes(x.frase_origen)) { x.duda = true; x.motivo_duda = (x.motivo_duda ? x.motivo_duda + "; " : "") + "la frase de origen no aparece en el dictado"; }
    return x;
  });
  lec.sector_distinto = !!(lec.sector_mencionado && lec.sector_mencionado.toLowerCase().replace(/\s+/g, " ") !== r.sector.n.toLowerCase());
  return lec;
}
async function generarLectura(id) {
  const r = await getReg(id);
  if (!baseTexto(r).trim()) return r; // solo audio sin texto: no se inventa borrador
  const lec = { ...validar(r, reglas(r)), motor: "reglas-v1 (en el teléfono)", base: { sha256_texto: r.original.sha256_texto, transcripcion: r.transcripciones.length ? r.transcripciones[r.transcripciones.length - 1].sha256 : null }, creado: new Date().toISOString() };
  return agregarCapa(id, "lecturas", lec);
}

/* ================= lista ================= */
function estado(r) {
  if (r.revisiones.length) return ["Revisado por el asesor", "st2"];
  if (r.lecturas.length) return ["Borrador para revisar", "st1"];
  if (!baseTexto(r).trim()) return ["Falta transcribir el audio", "st0"];
  return ["Guardado", "st0"];
}
const respaldado = (r) => (r.sync?.paquete?.rev || 0) >= r.rev || (r.sync?.servidor?.rev || 0) >= r.rev;
async function render() {
  let regs = []; try { regs = await allRegs(); } catch (e) { return; }
  regs.sort((a, b) => b.creado.localeCompare(a.creado));
  const sinResp = regs.filter((r) => !respaldado(r)).length;
  $("resumen").textContent = regs.length ? `${regs.length} registro(s) en este teléfono.` : "Aún no hay registros en este teléfono.";
  $("respEstado").innerHTML = !regs.length ? "Nada que respaldar todavía." : sinResp ? `<b style="color:var(--soil)">${sinResp} registro(s) solo existen en este teléfono.</b> Crea un paquete o sincroniza cuando tengas señal.` : '<span class="ok">Todos los registros tienen respaldo fuera del teléfono.</span>';
  $("respaldarBar").textContent = sinResp ? `Respaldar ${sinResp} pendiente(s)` : "Respaldar";
  $("lista").innerHTML = regs.map((r) => {
    const [t, c] = estado(r); const a = r.original.archivos; const nA = a.filter((x) => x.tipo === "audio").length, nF = a.length - nA;
    const txt = baseTexto(r) || "(solo audio, sin texto)";
    return `<article class="rec"><h3><span>${esc(r.predio.nombre.replace(" (sintético)", ""))} · ${esc(r.sector.n)}</span><span class="st ${c}">${t}</span></h3>
      <div class="note">${fecha(r.creado)} · ${nA} audio · ${nF} foto(s)${r.ubicacion ? " · GPS" : ""} · ${respaldado(r) ? "respaldado" : "<b>sin respaldo</b>"}</div>
      <div class="q">${esc(txt.slice(0, 140))}${txt.length > 140 ? "…" : ""}</div>
      <div class="row"><button class="b" data-open="${r.id}">${r.lecturas.length ? "Revisar borrador" : "Ver original"}</button></div></article>`;
  }).join("");
  storageInfo();
}
$("lista").onclick = (e) => { const b = e.target.closest("[data-open]"); if (b) openReg(b.dataset.open); };

async function storageInfo() {
  try {
    const est = await navigator.storage.estimate(); const per = navigator.storage.persisted ? await navigator.storage.persisted() : false;
    $("almac").textContent = `Usado ${fmtB(est.usage || 0)} de ${fmtB(est.quota || 0)}. Almacenamiento persistente: ${per ? "sí (el sistema no lo borrará por falta de espacio)" : "no concedido todavía (instala la app para obtenerlo)"}.`;
  } catch (e) { $("almac").textContent = "El navegador no informa el espacio disponible."; }
}

async function verificarLocal() {
  const regs = await allRegs(); let n = 0, ok = 0; const bad = [];
  for (const r of regs) {
    if (await shaTxt(r.original.texto) !== r.original.sha256_texto) bad.push("texto " + r.id.slice(0, 6));
    for (const a of r.original.archivos) { n++; const b = await getOrig(a.sha256); if (b && b.blob.size === a.bytes && await sha(b.blob) === a.sha256) ok++; else bad.push(a.tipo + " " + a.sha256.slice(0, 8)); }
  }
  return { n, ok, textos: regs.length, bad };
}
$("verificar").onclick = async () => {
  const v = await verificarLocal();
  $("verRes").textContent = v.bad.length ? "Diferencias: " + v.bad.join(", ") : `✓ ${v.ok}/${v.n} archivos y ${v.textos}/${v.textos} textos coinciden con su huella SHA-256.`;
};

/* ================= ficha: original arriba, capas debajo ================= */
async function openReg(id) {
  const r = await getReg(id); if (!r) return;
  const urls = []; let att = "";
  for (const a of r.original.archivos) {
    const b = await getOrig(a.sha256); if (!b) { att += `<div class="err">Falta el archivo ${a.sha256.slice(0, 10)}…</div>`; continue; }
    const u = URL.createObjectURL(b.blob); urls.push(u);
    att += a.tipo === "foto" ? `<figure><img src="${u}" alt="Foto original"><figcaption class="mono">${a.sha256.slice(0, 10)}… ${fmtB(a.bytes)}</figcaption></figure>`
      : `<figure class="aud"><audio controls src="${u}"></audio><figcaption class="mono">audio ${a.duracion_s ? mmss(a.duracion_s) + " · " : ""}${a.sha256.slice(0, 10)}… ${fmtB(a.bytes)}</figcaption></figure>`;
  }
  const lec = r.lecturas.length ? r.lecturas[r.lecturas.length - 1] : null;
  const cur = r.revisiones.length ? r.revisiones[r.revisiones.length - 1] : lec;
  const items = cur ? cur.items : []; const sectores = PREDIOS.find((p) => p.id === r.predio.id).sectores;
  const tieneAudio = r.original.archivos.some((a) => a.tipo === "audio");
  $("dlgIn").innerHTML = `<div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><h2>${esc(r.sector.n)} · ${esc(r.predio.nombre)}</h2><button class="b" id="cerrar">Cerrar</button></div>
    <div class="note">${fecha(r.creado)} · ${estado(r)[0]}${r.ubicacion ? ` · GPS ${r.ubicacion.lat}, ${r.ubicacion.lon} (±${r.ubicacion.precision_m} m)` : ""}</div>
    <h3 style="margin:0">Original (no se modifica)</h3>
    ${r.original.texto.trim() ? `<div class="orig">${esc(r.original.texto)}</div>` : ""}
    <div class="att">${att}</div>
    <div class="mono">huella nota ${r.original.sha256_texto.slice(0, 16)}… · ${r.original.archivos.length} archivo(s)</div>
    ${r.transcripciones.map((t, i) => `<div class="note">Transcripción ${i + 1} · ${esc(t.motor)}</div><div class="capa">${esc(t.texto)}</div>`).join("")}
    ${tieneAudio ? `<details class="more"${baseTexto(r).trim() ? "" : " open"}><summary>${r.transcripciones.length ? "Corregir transcripción del audio" : "Transcribir el audio"}</summary><textarea id="transc">${esc(r.transcripciones.length ? r.transcripciones[r.transcripciones.length - 1].texto : "")}</textarea><button class="b" id="gTransc">Guardar transcripción como capa nueva</button></details>` : ""}
    ${lec ? `<h3 style="margin:0">Borrador (${r.revisiones.length ? "revisión " + r.revisiones.length + " del asesor" : "lectura " + esc(lec.motor)})</h3>
    ${lec.sector_distinto ? `<div class="warn">El dictado menciona ${esc(lec.sector_mencionado)}, pero se guardó en ${esc(r.sector.n)}. Confirma el sector.</div>` : ""}
    <label for="secConf">Sector confirmado</label><select id="secConf">${sectores.map((s) => `<option ${s.n === (cur.sector_confirmado || r.sector.n) ? "selected" : ""}>${esc(s.n)}</option>`).join("")}</select>
    <p class="note">${esc(lec.resumen || "")}</p>
    <div id="items" style="display:flex;flex-direction:column;gap:8px">${items.map((it, i) => itemHTML(it, i)).join("")}</div>
    <div class="row"><button class="b" id="addIt">Agregar ítem</button><button class="b p" id="gRev">Guardar revisión</button></div>` : `<p class="note">Sin texto todavía: escucha el audio y escribe la transcripción para generar el borrador.</p>`}
    <div id="dmsg" class="note" role="status"></div>`;
  const dlg = $("dlg"); dlg.showModal();
  const close = () => { dlg.close(); urls.forEach(URL.revokeObjectURL); };
  $("cerrar").onclick = close;
  if ($("gTransc")) $("gTransc").onclick = async () => {
    const t = $("transc").value.trim(); if (!t) return;
    const audio = r.original.archivos.find((a) => a.tipo === "audio");
    await agregarCapa(r.id, "transcripciones", { texto: t, sha256: await shaTxt(t), motor: "transcripción manual del asesor", audio_sha256: audio?.sha256 || null, creado: new Date().toISOString() });
    await generarLectura(r.id); close(); render(); openReg(r.id);
  };
  if ($("addIt")) $("addIt").onclick = () => { const d = document.createElement("div"); d.innerHTML = itemHTML({ categoria: "observación", texto: "", frase_origen: "", duda: false }, $("items").children.length); $("items").appendChild(d.firstElementChild); };
  if ($("gRev")) $("gRev").onclick = async () => {
    const its = [...$("items").querySelectorAll(".item")].filter((el) => !el.querySelector("[data-f=borrar]").checked)
      .map((el) => ({ categoria: el.querySelector("[data-f=categoria]").value, texto: el.querySelector("[data-f=texto]").value, labor: el.querySelector("[data-f=labor]").value || null, frase_origen: el.dataset.frase || "" }));
    const nr = await agregarCapa(r.id, "revisiones", { creado: new Date().toISOString(), sector_confirmado: $("secConf").value, items: its, autor: "asesor (este teléfono)" });
    $("dmsg").innerHTML = `<span class="ok">Revisión ${nr.revisiones.length} guardada. El original y la lectura automática se conservan.</span>`; render();
  };
}
function itemHTML(it, i) {
  return `<div class="item${it.duda ? " duda" : ""}" data-frase="${esc(it.frase_origen)}">
    ${it.duda ? `<div class="warn">Duda: ${esc(it.motivo_duda || "revisar")}</div>` : ""}
    <select data-f="categoria" aria-label="Categoría ${i + 1}">${CATS.map((c) => `<option ${c === it.categoria ? "selected" : ""}>${c}</option>`).join("")}</select>
    <input type="text" data-f="texto" aria-label="Texto ${i + 1}" value="${esc(it.texto)}">
    <select data-f="labor" aria-label="Labor ${i + 1}"><option value="">(sin labor)</option>${LABORES.map(([l]) => `<option ${l === it.labor ? "selected" : ""}>${l}</option>`).join("")}</select>
    ${it.frase_origen ? `<div class="q">«${esc(it.frase_origen)}»</div>` : ""}
    <label class="chk"><input type="checkbox" data-f="borrar"> quitar este ítem</label></div>`;
}

/* ================= paquete de respaldo (.zip) ================= */
async function crearPaquete() {
  const regs = await allRegs(); if (!regs.length) throw new Error("no hay registros");
  const enc = new TextEncoder(), files = [], vistos = new Set();
  for (const r of regs) {
    files.push({ name: `registros/${r.id}.json`, data: enc.encode(JSON.stringify(r, null, 1)) });
    for (const a of r.original.archivos) {
      if (vistos.has(a.sha256)) continue; vistos.add(a.sha256);
      const b = await getOrig(a.sha256); if (!b) throw new Error("falta el original " + a.sha256.slice(0, 10));
      const data = new Uint8Array(await b.blob.arrayBuffer());
      if (await sha(data) !== a.sha256) throw new Error("el original " + a.sha256.slice(0, 10) + " no coincide con su huella; no se exporta");
      files.push({ name: `originales/${a.sha256}.${ext(a.mime, a.nombre)}`, data });
    }
  }
  const manifiesto = { formato: "fitopulso-paquete-v1", app: "FitoPulso Captura " + VERSION, creado: new Date().toISOString(), dispositivo, registros: regs.map((r) => ({ id: r.id, rev: r.rev })), originales: [...vistos], datos: "sintéticos (demostración PFM-1)" };
  files.unshift({ name: "manifiesto.json", data: enc.encode(JSON.stringify(manifiesto, null, 1)) });
  let sums = ""; for (const f of files) sums += (await sha(f.data)) + "  " + f.name + "\n";
  files.push({ name: "SHA256SUMS", data: enc.encode(sums) });
  files.push({ name: "LEEME.txt", data: enc.encode("Paquete de respaldo de FitoPulso Captura (datos sintéticos).\nVerificar en Linux/Mac: sha256sum -c SHA256SUMS\nVerificar en Windows (PowerShell): Get-FileHash -Algorithm SHA256 <archivo>\nCada original se llama como su huella SHA-256.\nPara recuperar: abrir la app → Respaldo y recuperación → Recuperar desde paquete.\n") });
  const zip = FPZip.crearZip(files);
  const nombre = `fitopulso-respaldo-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "")}.zip`;
  return { zip, nombre, regs, nOrig: vistos.size };
}
async function exportar() {
  $("respMsg").textContent = "Creando paquete…";
  try {
    const { zip, nombre, regs, nOrig } = await crearPaquete();
    // verificación del propio paquete antes de entregarlo
    const v = await revisarPaquete(zip); if (v.errores.length) throw new Error("el paquete no pasó su propia verificación: " + v.errores[0]);
    const zipSha = await sha(zip); const file = new File([zip], nombre, { type: "application/zip" });
    let via = "descarga";
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: nombre, text: "Respaldo FitoPulso Captura (datos sintéticos)" }); via = "compartir"; }
      catch (e) { if (e.name === "AbortError") { $("respMsg").textContent = "Compartir cancelado; no se marcó como respaldado."; return; } via = "descarga"; }
    }
    if (via === "descarga") { const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = nombre; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000); }
    const ts = new Date().toISOString();
    for (const r of regs) { const x = await getReg(r.id); x.sync = x.sync || {}; x.sync.paquete = { rev: x.rev, ts, archivo: nombre, sha256_zip: zipSha }; await putReg(x); }
    $("respMsg").innerHTML = `<span class="ok">Paquete ${esc(nombre)} creado y verificado</span> · ${regs.length} registro(s), ${nOrig} original(es), ${fmtB(zip.size)} · huella ${zipSha.slice(0, 12)}…. ${via === "compartir" ? "Elige dónde guardarlo." : "Quedó en Descargas."}`;
    render();
  } catch (e) { $("respMsg").innerHTML = `<span class="err">No se pudo crear el paquete: ${esc(e.message || e)}</span>`; }
}
$("exportar").onclick = exportar;
$("respaldarBar").onclick = async () => { const url = await getAj("servidor", ""); if (url && await net()) { $("srvMsg").textContent = ""; await sincronizar(url); } else await exportar(); };

async function revisarPaquete(blob) {
  const files = await FPZip.leerZip(blob); const map = new Map(files.map((f) => [f.name, f.data])); const errores = [];
  const dec = new TextDecoder();
  if (!map.has("manifiesto.json")) throw new Error("no es un paquete de FitoPulso (falta manifiesto.json)");
  const man = JSON.parse(dec.decode(map.get("manifiesto.json")));
  if (man.formato !== "fitopulso-paquete-v1") throw new Error("formato de paquete desconocido: " + man.formato);
  if (map.has("SHA256SUMS")) for (const line of dec.decode(map.get("SHA256SUMS")).split("\n")) { const m = line.match(/^([0-9a-f]{64})  (.+)$/); if (!m) continue; const d = map.get(m[2]); if (!d) errores.push("falta " + m[2]); else if (await sha(d) !== m[1]) errores.push("huella distinta en " + m[2]); }
  const originales = new Map();
  for (const [name, data] of map) { const m = name.match(/^originales\/([0-9a-f]{64})\./); if (!m) continue; if (await sha(data) !== m[1]) errores.push("el original " + m[1].slice(0, 10) + " no coincide con su nombre"); else originales.set(m[1], data); }
  const registros = [];
  for (const [name, data] of map) if (name.startsWith("registros/")) registros.push(JSON.parse(dec.decode(data)));
  for (const r of registros) {
    if (await shaTxt(r.original.texto) !== r.original.sha256_texto) errores.push("nota alterada en " + r.id.slice(0, 8));
    for (const a of r.original.archivos) if (!originales.has(a.sha256)) errores.push("falta original de " + r.id.slice(0, 8));
  }
  return { man, registros, originales, errores };
}
/* Une las capas de dos copias del mismo registro (nada se pierde: transcripciones, lecturas y revisiones se suman). */
function fusionar(ex, r) {
  const clave = (c) => (c.creado || "") + "|" + (c.sha256 || c.motor || c.autor || "");
  let cambio = false; const m = JSON.parse(JSON.stringify(ex));
  for (const campo of ["transcripciones", "lecturas", "revisiones"]) {
    const ya = new Set((m[campo] || []).map(clave));
    for (const c of r[campo] || []) if (!ya.has(clave(c))) { (m[campo] = m[campo] || []).push(c); cambio = true; }
    m[campo].sort((a, b) => (a.creado || "").localeCompare(b.creado || ""));
  }
  if (!cambio) return null;
  m.rev = Math.max(ex.rev || 1, r.rev || 1) + 1; m.modificado = new Date().toISOString(); m.sync = { ...(ex.sync || {}), ...(r.sync || {}) }; return m;
}
/* Si hay una transcripción más nueva que la última lectura, se prepara un borrador nuevo. */
async function lecturasPendientes() {
  let n = 0;
  for (const r of await allRegs()) {
    const t = r.transcripciones[r.transcripciones.length - 1], l = r.lecturas[r.lecturas.length - 1];
    if (t && (!l || l.base?.transcripcion !== t.sha256)) { await generarLectura(r.id); n++; }
  }
  return n;
}
$("fImport").onchange = async (e) => {
  const f = e.target.files[0]; e.target.value = ""; if (!f) return;
  $("respMsg").textContent = "Revisando paquete…";
  try {
    const { man, registros, originales, errores } = await revisarPaquete(f);
    if (errores.length) { $("respMsg").innerHTML = `<span class="err">Paquete rechazado: ${esc(errores.slice(0, 3).join("; "))}. No se importó nada.</span>`; return; }
    let nuevos = 0, act = 0, igual = 0;
    const ahora = new Date().toISOString(), zsha = await sha(f);
    await tx(["registros", "originales"], "readwrite", async (t) => {
      const rs = t.objectStore("registros"), os = t.objectStore("originales");
      for (const [h, data] of originales) { const ex = await req(os.get(h)); if (!ex) os.put({ sha256: h, blob: new Blob([data]), bytes: data.length, mime: "", creado: ahora, origen: "paquete" }); }
      for (const r of registros) {
        const ex = await req(rs.get(r.id)); r.sync = { ...(r.sync || {}), paquete: { rev: r.rev, ts: ahora, archivo: f.name, sha256_zip: zsha } };
        if (!ex) { rs.put(r); nuevos++; continue; }
        if (JSON.stringify(ex.original) !== JSON.stringify(r.original)) throw new Error("el registro " + r.id.slice(0, 8) + " tiene un original distinto al de este teléfono; no se mezcla");
        const m = fusionar(ex, r); if (m) { rs.put(m); act++; } else igual++;
      }
    });
    // los tipos MIME se restauran desde los registros
    for (const r of registros) for (const a of r.original.archivos) { const b = await getOrig(a.sha256); if (b && !b.mime && a.mime) { b.blob = new Blob([b.blob], { type: a.mime }); b.mime = a.mime; await tx(["originales"], "readwrite", (t) => { t.objectStore("originales").put(b); }); } }
    const nl = await lecturasPendientes();
    const v = await verificarLocal();
    $("respMsg").innerHTML = (nl ? `<span class="ok">${nl} borrador(es) nuevo(s) desde transcripciones importadas.</span> ` : "") + `<span class="ok">Recuperación verificada</span> · paquete del ${esc(fecha(man.creado))}: ${nuevos} nuevo(s), ${act} actualizado(s), ${igual} ya estaban · ${originales.size} original(es) con huella correcta. Verificación local: ${v.ok}/${v.n} archivos.`;
    render();
  } catch (err) { $("respMsg").innerHTML = `<span class="err">No se pudo recuperar: ${esc(err.message || err)}</span>`; }
};

/* ================= servidor de sincronización (opcional) ================= */
let sincronizando = false;
async function sincronizar(url) {
  if (sincronizando) return; sincronizando = true; const out = (h) => ($("srvMsg").innerHTML = h);
  try {
    out("Sincronizando…"); const s = FPSync.ServidorHttp(url); await s.salud();
    const regs = (await allRegs()).filter((r) => (r.sync?.servidor?.rev || 0) < r.rev); let n = 0, subidos = 0;
    for (const r of regs) {
      for (const a of r.original.archivos) {
        if (await s.tieneOriginal(a.sha256)) continue;
        const b = await getOrig(a.sha256); const resp = await s.subirOriginal(a.sha256, b.blob);
        if (resp.sha256 !== a.sha256) throw new Error("el servidor calculó otra huella para " + a.sha256.slice(0, 10)); subidos++;
      }
      const copia = JSON.parse(JSON.stringify(r)); delete copia.sync; await s.guardarRegistro(copia);
      const x = await getReg(r.id); x.sync = x.sync || {}; x.sync.servidor = { rev: r.rev, ts: new Date().toISOString(), url }; await putReg(x); n++;
      out(`Sincronizando… ${n}/${regs.length}`);
    }
    out(`<span class="ok">Sincronizado</span> · ${n} registro(s), ${subidos} original(es) subido(s) y verificados por el servidor.`);
  } catch (e) { out(`<span class="err">No se pudo sincronizar: ${esc(e.message || e)}. Se reintentará al volver la señal.</span>`); }
  finally { sincronizando = false; render(); }
}
async function bajarDeServidor(url) {
  const s = FPSync.ServidorHttp(url); const regs = await s.listarRegistros(); let n = 0, o = 0;
  for (const r of regs) {
    for (const a of r.original.archivos) { if (await getOrig(a.sha256)) continue; const b = await s.bajarOriginal(a.sha256); if (await sha(b) !== a.sha256) throw new Error("huella distinta al bajar " + a.sha256.slice(0, 10)); await tx(["originales"], "readwrite", (t) => { t.objectStore("originales").put({ sha256: a.sha256, blob: new Blob([b], { type: a.mime }), bytes: b.size, mime: a.mime, creado: new Date().toISOString(), origen: "servidor" }); }); o++; }
    const ex = await getReg(r.id); if (!ex || (ex.rev || 1) < r.rev) { r.sync = { servidor: { rev: r.rev, ts: new Date().toISOString(), url } }; await putReg(r); n++; }
  }
  return { n, o, total: regs.length };
}
async function autoSync() { if (!idb) return; const url = await getAj("servidor", ""); if (url && enLinea) sincronizar(url); }
$("srvGuardar").onclick = async () => { const u = $("srvUrl").value.trim(); await setAj("servidor", u); $("srvMsg").textContent = u ? "Dirección guardada." : "Servidor desactivado."; if (u) sincronizar(u); };
$("srvSync").onclick = async () => { const u = await getAj("servidor", ""); if (!u) { $("srvMsg").textContent = "Primero guarda una dirección."; return; } sincronizar(u); };
$("srvBajar").onclick = async () => { const u = await getAj("servidor", ""); if (!u) { $("srvMsg").textContent = "Primero guarda una dirección."; return; } try { const x = await bajarDeServidor(u); $("srvMsg").innerHTML = `<span class="ok">Recuperado del servidor</span> · ${x.n} registro(s) nuevos o actualizados de ${x.total}, ${x.o} original(es) verificados.`; render(); } catch (e) { $("srvMsg").innerHTML = `<span class="err">${esc(e.message || e)}</span>`; } };

/* ================= diagnóstico del teléfono ================= */
$("autoprueba").onclick = async () => {
  const out = []; const log = (ok, t) => { out.push((ok === null ? "· " : ok ? "✓ " : "✗ ") + t); $("verRes").textContent = out.join("\n"); };
  $("verRes").textContent = "Ejecutando…";
  log(null, "Versión " + VERSION + " · " + navigator.userAgent.replace(/\s*\(KHTML.*?\)/, ""));
  log(matchMedia("(display-mode: standalone)").matches || matchMedia("(display-mode: fullscreen)").matches, "Abierta como app instalada (pantalla propia)");
  const ctl = !!navigator.serviceWorker?.controller; log(ctl, "Funciona sin conexión (service worker activo)");
  try { const keys = await caches.keys(); const c = await caches.open(keys.find((k) => k.startsWith("fitopulso-captura")) || "x"); const n = (await c.keys()).length; log(n >= 8, `Archivos de la app guardados para uso sin señal: ${n}`); } catch (e) { log(false, "Caché: " + e.message); }
  try { const p = await navigator.storage.persist(); log(p, "Almacenamiento persistente concedido"); } catch (e) { log(false, "Almacenamiento persistente: " + e.message); }
  try {
    const data = new Uint8Array(200000); for (let i = 0; i < data.length; i += 65536) crypto.getRandomValues(data.subarray(i, i + 65536)); const h = await sha(data);
    await tx(["originales"], "readwrite", (t) => { t.objectStore("originales").put({ sha256: "autoprueba-" + h, blob: new Blob([data]), bytes: data.length }); });
    const b = await getOrig("autoprueba-" + h); const ok = b && await sha(b.blob) === h;
    await tx(["originales"], "readwrite", (t) => { t.objectStore("originales").delete("autoprueba-" + h); });
    log(ok, "Guardar y releer 200 KB con huella idéntica");
  } catch (e) { log(false, "Base local: " + e.message); }
  log(null, "Formato de grabación: " + (mimeAudio() || "ninguno compatible"));
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: true }); const mime = mimeAudio();
    const rec = new MediaRecorder(s, mime ? { mimeType: mime } : undefined); const ch = []; rec.ondataavailable = (e) => e.data.size && ch.push(e.data);
    rec.start(); await new Promise((r) => setTimeout(r, 2000)); await new Promise((r) => { rec.onstop = r; rec.stop(); }); s.getTracks().forEach((t) => t.stop());
    const blob = new Blob(ch, { type: rec.mimeType }); const info = await analizarAudio(blob);
    log(blob.size > 0 && !!info.duracion_s, `Micrófono: grabó ${fmtB(blob.size)}, ${info.duracion_s ?? "?"} s, nivel máximo ${info.pico ?? "?"}${info.silencio ? " (silencio: ¿micrófono ocupado?)" : ""}`);
  } catch (e) { log(false, "Micrófono: " + (e.name || "") + " " + e.message); }
  log(!!SR, "Reconocimiento de voz del navegador " + (SR ? "disponible (requiere probar dictando)" : "no disponible: el texto en vivo no funcionará, el audio sí"));
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } } }); const tr = s.getVideoTracks()[0]; const st = tr.getSettings();
    let foto = ""; try { if (window.ImageCapture) { const b = await new ImageCapture(tr).takePhoto(); foto = `, foto ${fmtB(b.size)}`; } } catch (e) { foto = ", takePhoto no disponible (se usa captura de video)"; }
    s.getTracks().forEach((t) => t.stop()); log(true, `Cámara: ${st.width}×${st.height}${foto}`);
  } catch (e) { log(false, "Cámara: " + (e.name || "") + " " + e.message); }
  log(!!(navigator.canShare && navigator.canShare({ files: [new File(["x"], "x.zip", { type: "application/zip" })] })), "Compartir el paquete de respaldo a otras apps");
  const v = await verificarLocal(); log(!v.bad.length, `Huellas locales: ${v.ok}/${v.n} archivos, ${v.textos} textos`);
  await storageInfo(); log(null, $("almac").textContent);
};
$("copiarDiag").onclick = async () => { try { await navigator.clipboard.writeText($("verRes").textContent); $("copiarDiag").textContent = "Copiado"; } catch (e) { $("copiarDiag").textContent = "No se pudo copiar"; } };
$("borrarTodo").onclick = () => {
  $("dlgIn").innerHTML = `<h2>Borrar datos de este teléfono</h2><p>Se borran todos los registros y originales guardados aquí. Úsalo para probar la recuperación desde un paquete. Escribe <b>BORRAR</b> para confirmar.</p><input type="text" id="confBorrar" autocomplete="off"><div class="row"><button class="b danger" id="okBorrar">Borrar</button><button class="b" id="noBorrar">Cancelar</button></div>`;
  $("dlg").showModal(); $("noBorrar").onclick = () => $("dlg").close();
  $("okBorrar").onclick = async () => { if ($("confBorrar").value.trim() !== "BORRAR") return; await tx(["registros", "originales"], "readwrite", (t) => { t.objectStore("registros").clear(); t.objectStore("originales").clear(); }); $("dlg").close(); render(); $("verRes").textContent = "Datos del teléfono borrados."; };
};

/* ================= instalación y actualizaciones ================= */
let instalarEv = null;
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); instalarEv = e; $("instalar").hidden = false; });
$("instalar").onclick = async () => { if (!instalarEv) return; instalarEv.prompt(); await instalarEv.userChoice; instalarEv = null; $("instalar").hidden = true; };
addEventListener("appinstalled", () => { $("instalar").hidden = true; try { navigator.storage.persist(); } catch (e) {} });
function aviso(html) { $("banner").innerHTML = html; $("banner").hidden = false; }
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").then((reg) => {
    const ofrecer = (w) => { aviso(`Hay una versión nueva de la app. <button class="b" id="actualizar">Actualizar</button>`); $("actualizar").onclick = () => w.postMessage("activar"); };
    if (reg.waiting && navigator.serviceWorker.controller) ofrecer(reg.waiting);
    reg.addEventListener("updatefound", () => { const w = reg.installing; w.addEventListener("statechange", () => { if (w.state === "installed" && navigator.serviceWorker.controller) ofrecer(w); }); });
  }).catch((e) => console.warn("service worker", e));
  let recargado = false; const habiaControl = !!navigator.serviceWorker.controller; // primera instalación: no recargar
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (recargado || state.rec || !habiaControl) return; recargado = true; location.reload(); });
}

/* ================= inicio ================= */
$("ver").textContent = VERSION;
drawSel(); net();
openDB().then(async (d) => {
  idb = d;
  dispositivo = await getAj("dispositivo", null); if (!dispositivo) { dispositivo = "tel-" + uid().slice(0, 8); await setAj("dispositivo", dispositivo); }
  $("srvUrl").value = await getAj("servidor", "");
  render(); net().then(autoSync);
  try { navigator.storage?.persist?.(); } catch (e) {}
}).catch((e) => { $("fatal").hidden = false; $("fatal").textContent = "Este navegador no permite guardar datos aquí (" + (e?.message || e) + "). No uses esta vista para capturar."; $("guardar").disabled = true; });
window.__fp = { allRegs, getOrig, sha, crearPaquete, verificarLocal, VERSION };
})();
