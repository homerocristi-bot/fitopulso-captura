/* FitoPulso Captura · PFM-1 tramo 3 · datos sintéticos
   Principio: el original (audio, fotos, nota escrita) se guarda una vez y no se modifica.
   Todo lo demás (transcripciones, lecturas, revisiones) son capas nuevas que lo referencian por su huella SHA-256. */
"use strict";
(() => {
const VERSION = "2026.12.30-u23";
/* Predios de demostración: se usan solo mientras el teléfono no tenga una ficha cargada.
   Los predios reales NO van en este código (repositorio público): llegan en un archivo de ficha (fitopulso-ficha-v1)
   generado desde las identidades canónicas del núcleo (ng.lugares) y se guardan solo en el teléfono. */
const PREDIOS_DEMO = [
  { id: "p-tilos", nombre: "Agrícola Los Tilos (sintético)", sectores: [
    { id: "s1", n: "Sector 1", d: "Invernadero · tomate larga vida · 0,5 ha" },
    { id: "s2", n: "Sector 2", d: "Invernadero · tomate cherry · 0,4 ha" },
    { id: "s3", n: "Sector 3", d: "Invernadero · tomate injertado · 0,6 ha" },
    { id: "s4", n: "Sector 4", d: "Aire libre · tomate industrial · 2,0 ha" }] },
  { id: "p-sanramon", nombre: "Parcela San Ramón (sintético)", sectores: [
    { id: "s1", n: "Sector 1", d: "Aire libre · tomate de consumo fresco · 1,5 ha" },
    { id: "s2", n: "Sector 2", d: "Invernadero · tomate larga vida · 0,3 ha" }] }];
const OTRO = { id: "otro", nombre: "Otro predio (lo digo al dictar)", sectores: [] };
/* «Varios, general o sin asignar»: el registro sigue siendo uno solo; a qué corresponde va en su capa «alcances» (ver más abajo). */
const VARIOS = { id: "varios", nombre: "Varios predios, general o sin asignar", sectores: [] };
const TODO = { id: "predio", n: "Todo el predio", d: "o lo digo al dictar" };
let PREDIOS = [...PREDIOS_DEMO, VARIOS, OTRO], FICHA = null;
/* Un sector o predio que ya no está en la base queda «retirado»: no se elige para registros nuevos, pero no se borra
   (los registros antiguos guardan su propia copia del predio y sector). */
const vigentes = (f) => f.predios.filter((p) => !p.retirado).map((p) => ({ ...p, sectores: p.sectores.filter((s) => !s.retirado) }));
function usarFicha(f) { FICHA = f; PREDIOS = [...(f ? vigentes(f) : PREDIOS_DEMO), VARIOS, OTRO]; }
const sectoresDe = (p) => [TODO, ...((p && p.sectores) || [])];
/* Uno o varios sectores del mismo predio para un dictado u observación (state.sectores, dos o más). Tocar marca, tocar de nuevo
   desmarca. Lo marcado queda «usado» al capturar: el siguiente toque empieza de nuevo, y el sector anterior no se arrastra. */
const listaTxt = (ss) => ss.map((s) => s.n).join(", ").replace(/, ([^,]*)$/, " y $1");
const sectoresElegidos = (p) => { const v = ((p && p.sectores) || []).filter((s) => state.sectores.includes(s.id)); return v.length > 1 ? v.map((s) => ({ id: s.id, n: s.n })) : []; };
function ponerSector(id) { state.sector = id || TODO.id; state.sectores = []; state.usada = true; }
function tocarSector(id) {
  const antes = state.usada || id === TODO.id ? [] : state.sectores.length ? state.sectores : state.sector === TODO.id ? [] : [state.sector];
  const v = id === TODO.id ? [] : antes.includes(id) ? antes.filter((x) => x !== id) : [...antes, id];
  state.sectores = v.length > 1 ? v : []; state.sector = v.length === 1 ? v[0] : TODO.id; state.usada = false;
}
function marcarUsada() { if (!state.usada) { state.usada = true; guardarSel(); } }
/* Predio y sector elegidos en pantalla en este momento (el dictado puede cambiarlos después, al leerlo). */
function selActual() {
  const p = PREDIOS.find((x) => x.id === state.predio);
  if (!p) return { predio: { id: "", nombre: "(predio sin elegir)" }, sector: { id: TODO.id, n: TODO.n, d: "" } };
  // para quien lea el registro sin conocer los alcances (versiones anteriores, adaptador del PC) es «otro»: nunca cae en un predio por arrastre
  if (p === VARIOS) return { predio: { id: OTRO.id, nombre: alcanceTxt(state.alcance) }, sector: { id: TODO.id, n: "sin sector único", d: "" }, alcance: alcanceListo(state.alcance) };
  const varios = sectoresElegidos(p); // varios sectores: para quien no los conozca (versión anterior) es el predio, con los sectores en el nombre
  if (varios.length) return { predio: { id: p.id, nombre: p.nombre, ...(FICHA && p.id !== "otro" ? { canonico: true } : {}) }, sector: { id: TODO.id, n: listaTxt(varios), d: "" }, sectores: varios };
  const s = sectoresDe(p).find((x) => x.id === state.sector) || TODO;
  return { predio: { id: p.id, nombre: p.nombre, ...(FICHA && p.id !== "otro" ? { canonico: true } : {}) }, sector: { id: s.id, n: s.n, d: s.d || "" } };
}
const { CATS, LABORES } = FPReglas; // reglas de tomate en reglas.js (comparten pruebas con Node)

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

/* Jornada = día local del teléfono. El predio elegido vale solo para la jornada en curso: no hay predio por defecto,
   y al empezar un día nuevo hay que elegirlo otra vez (evita guardar en el predio de ayer sin darse cuenta). */
const diaLocal = (d) => { const x = d ? new Date(d) : new Date(); return x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0"); };
const state = { predio: "", sector: "predio", sectores: [], usada: true, pend: [], transc: [], rec: null, cam: null, lugarOk: null, alcance: { tipo: "sin_asignar" }, recibido: null, nota: null };
try { const s = JSON.parse(localStorage.getItem("fp-sel") || "{}"); if (s.dia === diaLocal() && s.predio) { state.predio = s.predio; if (s.sector) state.sector = s.sector; if (Array.isArray(s.sectores)) state.sectores = s.sectores; if (s.usada === false) state.usada = false; if (s.alcance) state.alcance = s.alcance; } } catch (e) {}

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
  if (enLinea && !antes) { autoSync(); programarAutoRespaldo(3000); }
  return enLinea;
}
addEventListener("online", net); addEventListener("offline", net);
document.addEventListener("visibilitychange", () => { if (!document.hidden) net(); });
setInterval(() => { if (!document.hidden) net(); }, 30000);

/* ================= predio / sector ================= */
function drawSel() {
  // si el predio guardado no está en la lista (p. ej. la ficha aún no se lee al abrir), se muestra «Elige» sin borrar la elección
  const p = PREDIOS.find((p) => p.id === state.predio) || null;
  $("predio").innerHTML = (p ? "" : '<option value="" selected>— Elige el predio —</option>') + PREDIOS.map((x) => `<option value="${x.id}"${p && x.id === p.id ? " selected" : ""}>${esc(x.nombre)}</option>`).join("");
  $("predio").classList.toggle("falta", !p);
  if (p && !sectoresDe(p).some((s) => s.id === state.sector)) ponerSector();
  if (p) { const v = state.sectores.filter((id) => (p.sectores || []).some((s) => s.id === id)); if (v.length < 2) { if (v.length) state.sector = v[0]; state.sectores = []; } else state.sectores = v; } // un sector que salió de la ficha no queda elegido
  $("fichaEstado").innerHTML = FICHA ? `Ficha ${FICHA.origen === "base" ? "tomada de la base FitoPulso" : "cargada desde archivo"}: ${vigentes(FICHA).length} predio(s), ${vigentes(FICHA).reduce((n, x) => n + x.sectores.length, 0)} sectores · ${esc(fecha(FICHA.cargada))} · huella ${FICHA.sha256.slice(0, 8)}` : "<b>Modo prueba:</b> se muestran predios de demostración. Entra con tu usuario (sección 4) para traer tus predios desde la base, o carga la ficha (archivo .json de OneDrive).";
  if (p === VARIOS) editorAlcance($("sectores"), state.alcance, (a) => { state.alcance = a; dibujarFranja(p); guardarSel(); if (capturaPendiente()) persistirCaptura(); });
  else $("sectores").innerHTML = !p ? '<p class="note" id="sinPredio"><b>Elige el predio donde estás.</b> No hay predio por defecto: sin elegirlo no se guarda nada.</p>' : sectoresDe(p).map((s) => `<button class="chip" data-s="${s.id}" aria-pressed="${state.sectores.length ? state.sectores.includes(s.id) : s.id === state.sector}">${esc(s.n)}<small>${esc(s.d)}</small></button>`).join("");
  dibujarFranja(p);
  guardarSel();
  // una sola elección de predio y sector gobierna la captura y la ficha del predio
  try { document.dispatchEvent(new CustomEvent("fp:sel", { detail: { predio: p ? p.id : "", sector: state.sector } })); } catch (e) {}
}
function guardarSel() { try { localStorage.setItem("fp-sel", JSON.stringify({ predio: state.predio, sector: state.sector, dia: diaLocal(), usada: state.usada, ...(state.sectores.length ? { sectores: state.sectores } : {}), ...(state.predio === VARIOS.id ? { alcance: state.alcance } : {}) })); } catch (e) {} }
/* La ficha del predio también puede cambiar el sector (o el predio) elegido: es la misma elección. */
function elegir(predio, sector) {
  if (!PREDIOS.some((x) => x.id === predio)) return false;
  if (state.predio !== predio) state.lugarOk = null;
  state.predio = predio; ponerSector(sector); drawSel(); if (capturaPendiente()) persistirCaptura(); return true;
}
/* Franja fija arriba: siempre a la vista el predio y sector en que se está trabajando; al tocarla se vuelve a «1. Predio y sector». */
function dibujarFranja(p) {
  const s = p ? sectoresDe(p).find((x) => x.id === state.sector) || TODO : null, v = sectoresElegidos(p);
  $("queda").innerHTML = !p ? "" : `Queda en: <b>${esc(p === VARIOS ? alcanceTxt(state.alcance) : v.length ? listaTxt(v) : s.id === TODO.id ? "todo el predio" : s.n)}</b>${v.length ? " · si vas a contar o medir, deja uno solo" : ""}`;
  // el predio se corta con «…» si no cabe; el sector siempre se ve entero
  $("franja").classList.toggle("falta", !p);
  if (p === VARIOS) { $("franjaTxt").innerHTML = `<span class="fp">${esc(alcanceTxt(state.alcance))}</span>`; return; }
  $("franjaTxt").innerHTML = !p ? "— sin predio elegido —" : `<span class="fp">${esc(p.nombre)}</span><span class="fs"> · ${esc(v.length > 4 ? v.length + " sectores" : v.length ? listaTxt(v) : s.id === TODO.id ? "todo el predio" : s.n)}</span>`;
}
$("franja").onclick = () => { $("h-predio").scrollIntoView({ behavior: "smooth", block: "start" }); setTimeout(() => $("predio").focus({ preventScroll: true }), 400); };
$("predio").onchange = (e) => { if (e.target.value === VARIOS.id && state.predio !== VARIOS.id) state.alcance = { tipo: "sin_asignar" }; state.predio = e.target.value; ponerSector(); state.lugarOk = null; drawSel(); if (capturaPendiente()) persistirCaptura(); };
$("sectores").addEventListener("click", (e) => { const b = e.target.closest("[data-s]"); if (b) { tocarSector(b.dataset.s); drawSel(); if (capturaPendiente()) persistirCaptura(); } });

/* ================= alcance de un registro: uno, varios, general o sin asignar =================
   Un registro es siempre uno solo. A qué predios y sectores corresponde se anota en r.alcances: capas que se suman (manda la
   última) y nunca tocan el original ni lo copian. Se puede elegir al capturar o clasificar después, desde el registro.
   Cada capa: { creado, tipo: "lugares" | "general" | "sin_asignar", lugares: [{id, nombre, org_id, sectores: [{id, n}]}],
   por_confirmar: [nombres dichos que no están en la ficha; no se les inventa identidad], autor, al_capturar? }.
   Solo «a un predio» se comporta como un registro normal: los demás no generan borrador de labores. */
const alcanceDe = (r) => (r.alcances && r.alcances.length ? r.alcances[r.alcances.length - 1] : null);
const conPredioUnico = (r) => { const a = alcanceDe(r); return !a || (a.tipo === "lugares" && (a.lugares || []).length === 1 && !(a.por_confirmar || []).length); };
const generaBorrador = (r) => !r.original.recibido && conPredioUnico(r); // lo que escribió otra persona tampoco se lee como labor
function alcanceListo(a) { // sin nada elegido no se bloquea ni se adivina: queda «sin asignar»
  const lugares = (a && a.tipo === "lugares" && a.lugares) || [], por = (a && a.tipo === "lugares" && a.por_confirmar) || [];
  const tipo = !a || (a.tipo === "lugares" && !lugares.length && !por.length) ? "sin_asignar" : a.tipo;
  return { tipo, lugares, por_confirmar: por };
}
function alcanceTxt(a0) {
  const a = alcanceListo(a0);
  if (a.tipo !== "lugares") return a.tipo === "general" ? "General (sin predio)" : "Sin asignar";
  return [...a.lugares.map((l) => l.nombre.replace(" (sintético)", "") + ((l.sectores || []).length ? ` (${l.sectores.map((s) => s.n).join(", ")})` : "")), ...a.por_confirmar.map((n) => n + " (por confirmar)")].join(" + ");
}
/* Dónde se capturó cada audio, foto o nota de un registro. Al recorrer varios predios se puede guardar una sola vez al final: cada
   uno conserva su lugar, y r.predio es solo lo que estaba elegido en pantalla al guardar (así está en los registros ya guardados). */
const esVarios = (c) => { const x = c && c.contexto; return !!(x && (x.alcance || (x.predio && x.predio.id === OTRO.id && x.predio.nombre !== OTRO.nombre))); }; // lo segundo: 2026.12.23-u5
const capturasDe = (r) => [...r.original.archivos.map((a) => a.captura), r.original.texto_captura, r.original.evento].filter(Boolean);
function lugaresDe(r) {
  const m = new Map();
  for (const c of capturasDe(r)) {
    const x = c.contexto; if (!x || !x.predio || !x.predio.id || esVarios(c)) continue;
    const g = m.get(x.predio.id) || m.set(x.predio.id, { id: x.predio.id, nombre: x.predio.nombre.replace(" (sintético)", ""), sectores: new Map(), todo: null }).get(x.predio.id);
    if (x.sectores) for (const s of x.sectores) g.sectores.set(s.id, s.n);
    else if (!x.sector || x.sector.id === TODO.id) g.todo = (x.sector && x.sector.n) || TODO.n; else g.sectores.set(x.sector.id, x.sector.n);
  }
  return [...m.values()];
}
const variosLugares = (r) => { const g = lugaresDe(r); return g.length > 1 || (g.length === 1 && g[0].sectores.size + (g[0].todo ? 1 : 0) > 1); };
function lugarTxt(r) {
  const a = alcanceDe(r), g = a && !a.al_capturar ? [] : lugaresDe(r); // lo que el asesor clasificó después manda en el nombre
  if (!g.length) return a ? alcanceTxt(a) : `${r.predio.nombre.replace(" (sintético)", "")} · ${r.sector.n}`;
  if (g.length === 1 && !a && !variosLugares(r)) return `${g[0].nombre} · ${[...g[0].sectores.values()][0] || g[0].todo}`;
  const cs = capturasDe(r), sinP = cs.some((c) => c.contexto && c.contexto.predio && !c.contexto.predio.id);
  return [...g.map((x) => { const s = [...x.sectores.values()]; return x.nombre + (!s.length ? "" : s.length > 5 ? ` (${s.length} sectores)` : ` (${s.join(", ")})`); }), ...(a && cs.some(esVarios) ? [alcanceTxt(a)] : []), ...(sinP ? ["algo sin predio elegido"] : [])].join(" + ");
}
/* Editor común (captura y clasificación posterior). Llama a `cambio` con el alcance completo cada vez que se toca algo. */
function editorAlcance(el, inicial, cambio) {
  let a = JSON.parse(JSON.stringify({ lugares: [], por_confirmar: [], ...(inicial || { tipo: "sin_asignar" }) }));
  const dibujar = () => {
    const tipos = [["sin_asignar", "Sin asignar", "lo clasifico después"], ["general", "General", "no es de un predio"], ["lugares", "Elegir predios", "uno, varios o todos"]];
    const reales = PREDIOS.filter((p) => p !== VARIOS && p !== OTRO);
    // un predio ya asociado que salió de la ficha se sigue mostrando: clasificar de nuevo no lo borra en silencio
    const filas = [...reales, ...a.lugares.filter((l) => !reales.some((p) => p.id === l.id)).map((l) => ({ ...l, sectores: l.sectores || [] }))];
    el.innerHTML = `<div class="alc"><div class="chips">${tipos.map(([t, n, d]) => `<button type="button" class="chip" data-at="${t}" aria-pressed="${a.tipo === t}">${n}<small>${d}</small></button>`).join("")}</div>
      ${a.tipo !== "lugares" ? "" : filas.map((p) => { const l = a.lugares.find((x) => x.id === p.id);
        return `<div class="alp"><label class="chk"><input type="checkbox" data-ap="${esc(p.id)}"${l ? " checked" : ""}> ${esc(p.nombre)}</label>${l && p.sectores.length ? `<div class="als" role="group" aria-label="Sectores de ${esc(p.nombre)}"><span class="note">${(l.sectores || []).length ? "Solo:" : "Todo el predio, o solo:"}</span>${p.sectores.map((s) => `<button type="button" class="alb" data-as="${esc(s.id)}" data-de="${esc(p.id)}" aria-pressed="${(l.sectores || []).some((x) => x.id === s.id)}">${esc(s.n)}</button>`).join("")}</div>` : ""}</div>`; }).join("")
        + `<label class="note">Otro lugar que no está en la lista (queda por confirmar)<input type="text" data-ao placeholder="Ej.: campo nuevo; separa varios con coma" value="${esc(a.por_confirmar.join(", "))}"></label>`}</div>`;
  };
  const avisar = () => cambio(alcanceListo(a));
  el.onclick = (e) => {
    const t = e.target.closest("[data-at]"), s = e.target.closest("[data-as]");
    if (t) a.tipo = t.dataset.at;
    else if (s) {
      const p = PREDIOS.find((x) => x.id === s.dataset.de), l = a.lugares.find((x) => x.id === s.dataset.de); if (!l) return;
      const ya = (l.sectores || []).some((x) => x.id === s.dataset.as), orden = ((p || l).sectores || []);
      const ids = new Set((l.sectores || []).map((x) => x.id)); if (ya) ids.delete(s.dataset.as); else ids.add(s.dataset.as);
      l.sectores = orden.filter((x) => ids.has(x.id)).map((x) => ({ id: x.id, n: x.n }));
    } else return;
    dibujar(); avisar();
  };
  el.onchange = (e) => {
    const c = e.target.closest("[data-ap]"); if (!c) return;
    const p = PREDIOS.find((x) => x.id === c.dataset.ap);
    if (!c.checked) a.lugares = a.lugares.filter((x) => x.id !== c.dataset.ap);
    else if (p) a.lugares.push({ id: p.id, nombre: p.nombre, org_id: p.org_id || null, sectores: [] });
    dibujar(); avisar();
  };
  el.oninput = (e) => { if (!e.target.closest("[data-ao]")) return; a.por_confirmar = [...new Set(e.target.value.split(",").map((x) => x.trim()).filter(Boolean))]; avisar(); };
  dibujar();
}

/* ================= consulta recibida (WhatsApp, teléfono, correo…) =================
   No es otro módulo: es un registro de la misma bitácora cuyo texto escribió o dijo otra persona. Se marca el canal y quién
   consulta en original.recibido, sin GPS (no es de una visita). La respuesta, la recomendación y el seguimiento se anotan
   después en r.seguimientos (capas que se suman). Una recomendación anotada aquí NO queda aprobada: eso sigue en el circuito de siempre. */
const CANALES = [["whatsapp", "WhatsApp"], ["telefono", "Teléfono"], ["correo", "Correo"], ["persona", "En persona"], ["otro", "Otro medio"]];
const SEGUIM = [["respuesta", "Respuesta dada"], ["recomendacion", "Recomendación (sin aprobar)"], ["seguimiento", "Seguimiento"]];
const nombreDe = (lista, id) => (lista.find((x) => x[0] === id) || [id, id])[1];
const recibidoTxt = (r) => { const c = r.original.recibido, q = c && FPFlujo.contactoDe(r); return c ? `📩 Consulta por ${nombreDe(CANALES, c.canal)}${q ? " · " + q.nombre : ""}` : ""; };
const esContinuacion = (r) => !!(r.original.recibido && FPFlujo.continuaDe(r));
const respondida = (r) => !FPConsultas.deRegistro(r).falta.includes("responder"); // un mensaje nuevo posterior vuelve a pedir respuesta
$("recCanal").innerHTML = CANALES.map(([v, n]) => `<option value="${v}">${n}</option>`).join("");
function drawRecibido() {
  const c = state.recibido; $("recibidoBox").hidden = !c; $("consulta").hidden = !!c;
  if (c) { $("recCanal").value = c.canal; if ($("recDe").value !== c.de) $("recDe").value = c.de; }
  $("textoLbl").textContent = c ? "Mensaje original, o lo que te dijeron" : "Nota escrita (opcional)";
}
$("consulta").onclick = async () => {
  state.recibido = { canal: "whatsapp", de: "" }; drawRecibido();
  // un toque: si hay un mensaje copiado y la nota está vacía, se pega tal cual; si el navegador no deja leerlo, se pega a mano
  // lo que ya se pegó y se descartó o guardó NO se vuelve a pegar solo (director 23-12); a mano sí se puede
  let yaUsado = false;
  if (!$("texto").value) { let t = ""; try { t = await navigator.clipboard.readText(); } catch (e) {}
    if (t && !$("texto").value) { const h = await huellaTexto(t); if (usados().includes(h)) yaUsado = true; else { $("texto").value = t; state.autoPegado = h; } } }
  $("msg").textContent = $("texto").value ? "Revisa el predio de arriba y guarda." : yaUsado ? "No pegué lo copiado: es el mismo mensaje que ya usó o descartó. Si lo necesita, péguelo a mano." : "Pega o escribe el mensaje en el cuadro.";
  $("texto").focus({ preventScroll: true }); persistirCaptura();
};
$("recCanal").onchange = () => { state.recibido.canal = $("recCanal").value; persistirCaptura(); };
$("recDe").oninput = () => { state.recibido.de = $("recDe").value.trim(); persistirCaptura(); };
$("recQuitar").onclick = () => { state.recibido = null; drawRecibido(); persistirCaptura(); };

/* ================= flujo simplificado de consultas (NG-CON-2) =================
   Lo compartido (o pegado) se guarda de inmediato, completo e intacto. Después se reconoce contacto, predio y sectores con lo ya
   confirmado, y se une a su consulta si es la continuación. Lo que no se sabe queda «sin asignar» y se pregunta UNA vez. */
const realesDe = () => PREDIOS.filter((p) => p !== VARIOS && p !== OTRO);
const alcanceDePredio = (p, sectores) => ({ tipo: "lugares", lugares: [{ id: p.id, nombre: p.nombre, org_id: p.org_id || null, sectores: sectores || [] }], por_confirmar: [] });
let recibiendo = Promise.resolve();
function recibir(x) { const p = recibiendo.then(() => recibirUno(x)); recibiendo = p.catch(() => {}); return p; }
async function recibirUno({ texto = "", archivos = [], canal = "whatsapp", via = "compartido", de = "" }) {
  const regs = await allRegs(), shas = []; for (const f of archivos) shas.push(await sha(f));
  const huella = await shaTxt(texto), ya = FPFlujo.repetida(huella, texto, shas, regs); if (ya) return { reg: ya, repetida: true };
  if (!texto.trim() && !archivos.length) return null;
  const x = FPFlujo.reconocer(texto, regs, realesDe(), window.__resp && window.__resp.leerChat), ahora = new Date().toISOString(), id = uid();
  const alc = x.predio ? alcanceDePredio(x.predio, x.sectores) : { tipo: "sin_asignar", lugares: [], por_confirmar: [] };
  const contexto = { predio: { id: OTRO.id, nombre: alcanceTxt(alc) }, sector: { id: TODO.id, n: "sin sector único", d: "" }, alcance: alc }, lista = [], blobs = [];
  for (const [i, f] of archivos.entries()) {
    const tipo = /^audio|^video/.test(f.type) || /\.(opus|ogg|m4a|mp3|amr)$/i.test(f.name || "") ? "audio" : "foto", c = await contextoCaptura("recibido", f);
    if (lista.some((a) => a.sha256 === shas[i])) continue;
    lista.push({ sha256: shas[i], tipo, mime: f.type || "", nombre: f.name || "", bytes: f.size, captura: { ...c, canal, contexto } }); blobs.push({ sha256: shas[i], blob: new Blob([f], { type: f.type || "" }), bytes: f.size, mime: f.type || "", creado: ahora });
  }
  const reg = { esquema: "fitopulso-captura/registro-v1", extension: "contexto-por-archivo-v2", id, rev: 1, creado: ahora, modificado: ahora, dispositivo, predio: contexto.predio, sector: contexto.sector, ubicacion: null,
    ...(FICHA ? { ficha: { sha256: FICHA.sha256, generada: FICHA.generada || null } } : {}), captura: { gps: "por archivo", texto_en_vivo: [], app: VERSION, via },
    original: { texto, sha256_texto: huella, archivos: lista, recibido: { canal, de: de || x.nombre, incorporado_en: ahora, ...(x.mensajes.length ? { mensajes: x.mensajes } : {}) },
      ...(texto.trim() ? { texto_captura: { origen: "consulta_recibida", canal, importado: true, incorporado_en: ahora, contexto, gps: null, gps_estado: "consulta recibida: no se le asigna el GPS de este momento" } } : {}) },
    alcances: [{ creado: ahora, ...alc, autor: x.predio ? "FitoPulso (reconocido)" : "sin asignar", ...(x.predio ? { automatico: true, por: x.por } : {}), al_capturar: true }],
    ...(x.nombre ? { contactos: [{ creado: ahora, nombre: x.nombre, rol: x.rol, automatico: true }] } : {}), transcripciones: [], lecturas: [], revisiones: [], sync: {} };
  const m = FPFlujo.madre(reg, regs, (FPConsultas.indexar(regs), FPConsultas.deRegistro), ahora); if (m) reg.continuidad = [{ creado: ahora, de: m.id, autor: "FitoPulso (mismo contacto, predio y tema)", automatico: true }];
  await tx(["registros", "originales"], "readwrite", (t) => { const os = t.objectStore("originales"); for (const b of blobs) os.put(b); t.objectStore("registros").put(reg); });
  for (const a of lista) { const b = await getOrig(a.sha256); if (!b || await sha(b.blob) !== a.sha256) throw new Error("la relectura no coincide"); } // se comprueba lo que quedó escrito
  render(); document.dispatchEvent(new CustomEvent("fp:consulta"));
  return { reg, unida: m ? m.id : null };
}
async function mostrarRecibida(rs) {
  const x = rs.filter(Boolean).pop(); if (!x) return;
  const dice = x.repetida ? "Este mensaje ya estaba guardado: no se duplicó." : x.unida ? "Guardado y unido a su consulta." : "Consulta guardada.";
  $("recibidaMsg").hidden = false; $("recibidaMsg").innerHTML = `<span>📩 ${dice}</span><button class="b" type="button">Abrir</button>`; $("recibidaMsg").querySelector("button").onclick = () => openReg(x.reg.id);
  if (!$("dlg").open && !state.rec) await openReg(x.reg.id); // mientras se graba un dictado no se tapa la pantalla
}
let recogiendo = false;
async function recogerCompartido() {
  if (!idb || recogiendo || !window.caches) return; recogiendo = true; const hechas = [];
  try {
    if (/[?&]compartido=/.test(location.search)) { if (/compartido=error/.test(location.search)) { $("recibidaMsg").hidden = false; $("recibidaMsg").textContent = "No se pudo recibir lo compartido. Vuelve a compartirlo, o copia el mensaje y toca «Consulta recibida»."; } history.replaceState(null, "", location.pathname + location.hash); }
    if (!(await caches.has("fp-compartido"))) return; const c = await caches.open("fp-compartido");
    for (const k of (await c.keys()).filter((q) => q.url.endsWith("/sobre"))) {
      const s = await (await c.match(k)).json(), fs = [];
      for (const a of s.archivos) { const r = await c.match(a.k); if (!r) throw new Error("falta un archivo de lo compartido"); fs.push(new File([await r.blob()], a.nombre || "recibido", { type: a.mime, ...(a.modificado ? { lastModified: a.modificado } : {}) })); }
      hechas.push(await recibir({ texto: s.texto, archivos: fs }));
      for (const a of s.archivos) await c.delete(a.k); await c.delete(k); // recién ahora: ya está guardado y verificado
    }
    await mostrarRecibida(hechas);
  } catch (e) { $("recibidaMsg").hidden = false; $("recibidaMsg").innerHTML = `<span class="err">Lo compartido sigue a salvo, pero no se pudo guardar todavía: ${esc(e.message || e)}. Se reintenta al volver a abrir.</span>`; }
  finally { recogiendo = false; }
}
$("recAuto").onclick = async () => {
  const texto = $("texto").value, fotos = state.pend.filter((a) => a.captura && a.captura.importado); if (!texto.trim() && !fotos.length) { $("msg").textContent = "Pega el mensaje primero."; return; }
  if (state.pend.length !== fotos.length) { $("msg").textContent = "Hay un dictado o una foto tuya en esta captura: guárdala aparte antes de recibir la consulta."; return; } // lo propio nunca queda como declarado por otra persona
  try { const r = await recibir({ texto, archivos: fotos.map((a) => a.file), canal: state.recibido.canal, de: state.recibido.de, via: "pegado" }); await limpiar(); await mostrarRecibida([r]); }
  catch (e) { $("msg").innerHTML = `<span class="err">No se pudo guardar: ${esc(e.message || e)}. Sigue en pantalla.</span>`; }
};
/* La consulta abierta: quién y dónde, datos para mirar, antecedentes y la respuesta. Lo demás es opcional. */
const borradorResp = new Map(); // lo escrito y no enviado no se pierde al confirmar un sector o cerrar
async function dibujarFlujo(r, c, todos, recargar) {
  const el = $("flujo"), quien = FPFlujo.contactoDe(r), a = alcanceDe(r), ps = realesDe(), hay = c.predios.length && !["varios", "otro"].includes(c.predios[0]), agenda = [...FPFlujo.contactos(todos).values()];
  const hijos = todos.filter((x) => FPFlujo.continuaDe(x) === r.id), nota = async (campo, capa) => { await agregarCapa(r.id, campo, { creado: new Date().toISOString(), ...capa }); };
  const auto = a && a.automatico, p1 = hay ? ps.find((p) => p.id === c.predios[0]) : null;
  const previas = quien && hay && !hijos.length && !(r.seguimientos || []).length ? FPFlujo.candidatas(r, todos, FPConsultas.deRegistro) : [];
  const pregunta = !quien || !hay ? `<div class="warnbox" id="flPregunta"><b>${!quien && !hay ? "¿Quién escribe y de qué predio?" : !quien ? "¿Quién escribe?" : `¿De qué predio es ${esc(quien.nombre)}?`}</b><span class="note">Se pregunta una sola vez: después lo reconoce solo.</span>
      ${!quien ? `<div class="chips">${agenda.map((x, i) => `<button type="button" class="chip" data-agenda="${i}">${esc(x.nombre)}<small>${esc(x.predios.map((i) => (ps.find((p) => p.id === i) || {}).nombre || "").filter(Boolean).join(" · "))}</small></button>`).join("")}</div><input type="text" id="flNombre" placeholder="${agenda.length ? "Otra persona" : "Nombre"}" autocomplete="off">` : ""}
      ${!hay ? `<select id="flPredio" aria-label="Predio"><option value="">— Predio —</option>${ps.map((p) => `<option value="${esc(p.id)}">${esc(p.nombre)}</option>`).join("")}</select>` : ""}
      <button type="button" class="b p" id="flOk">Confirmar</button></div>` : "";
  el.innerHTML = `<div id="flQuien"><b>${quien ? esc(quien.nombre) : "Sin identificar quién escribe"}</b>${quien && quien.rol ? " · " + esc(quien.rol) : ""} · ${esc(lugarTxt(r))}${auto ? ' <span class="st st2">reconocido</span>' : ""}</div>${pregunta}
    ${p1 && p1.sectores.length && !c.sector_ids.length ? `<div id="flSectores"><span class="note">Sector sin precisar. Si vas a recomendar, márcalo:</span><div class="als">${p1.sectores.map((s) => `<button type="button" class="alb" data-fs="${esc(s.id)}" aria-pressed="false">${esc(s.n)}</button>`).join("")}</div><button type="button" class="b" id="flSecOk" hidden>Confirmar sectores</button></div>` : ""}
    ${previas.length ? `<details class="more" id="flUnir"><summary>¿Sigue a una consulta anterior de ${esc(quien.nombre)}?</summary>${previas.map(({ x, d }) => `<button type="button" class="chip" data-unir="${esc(x.id)}">${esc(FPConsultas.textoDe(x).slice(0, 70))}<small>${esc(fecha(d.en))}</small></button>`).join("")}</details>` : ""}
    ${hijos.map((x) => `<div class="capa"><span class="note">Contestó · ${fecha(x.creado)} · declarado, sin comprobar</span><br>${esc(FPConsultas.textoDe(x))}${x.original.archivos.length ? ` <span class="note">(${x.original.archivos.length} archivo(s))</span>` : ""}<br><button type="button" class="b" data-ver="${esc(x.id)}">Ver original</button> <button type="button" class="b" data-separar="${esc(x.id)}">No es de esta consulta</button></div>`).join("")}
    <div id="flAnte"><p class="note">${hay ? "Reuniendo antecedentes…" : "Los antecedentes aparecen al saber el predio."}</p></div>
    <label for="flTxt">Tu respuesta</label><textarea id="flTxt" placeholder="Escribe tu respuesta"></textarea><button type="button" class="b p" id="flEnviar">Enviar por WhatsApp</button><p class="note" id="flMsg" role="status">Al enviarla queda anotada sola. FitoPulso no envía nada por su cuenta.</p>`;
  const confirmar = async (nombre, rol, predio) => {
    if (nombre && !quien) await nota("contactos", { nombre, rol: rol || "" });
    if (predio) await nota("alcances", { ...alcanceDePredio(predio, FPFlujo.sectoresNombrados(FPFlujo.leer(r.original.texto).limpio, predio)), autor: "asesor (este teléfono)" });
    const regs = await allRegs(); FPConsultas.indexar(regs); const yo = regs.find((x) => x.id === r.id), m = FPFlujo.continuaDe(yo) || hijos.length ? null : FPFlujo.madre(yo, regs, FPConsultas.deRegistro);
    if (m) await nota("continuidad", { de: m.id, autor: "FitoPulso (mismo contacto, predio y tema)", automatico: true });
    document.dispatchEvent(new CustomEvent("fp:consulta")); await recargar();
  };
  for (const b of el.querySelectorAll("[data-agenda]")) b.onclick = async () => { const x = agenda[+b.dataset.agenda], suyo = x.predios.length === 1 ? ps.find((p) => p.id === x.predios[0]) : null; if (hay || suyo) await confirmar(x.nombre, x.rol, hay ? null : suyo); else { $("flNombre").value = x.nombre; $("flPredio").focus(); } };
  if ($("flOk")) $("flOk").onclick = async () => { const n = quien ? "" : $("flNombre").value.trim(), p = hay ? null : ps.find((x) => x.id === $("flPredio").value); if ((!quien && !n) || (!hay && !p)) { $("flMsg").textContent = "Falta " + (!quien && !n ? "el nombre" : "el predio") + "."; return; } await confirmar(n, "", p); };
  const marcados = new Set(); for (const b of el.querySelectorAll("[data-fs]")) b.onclick = () => { marcados.has(b.dataset.fs) ? marcados.delete(b.dataset.fs) : marcados.add(b.dataset.fs); b.setAttribute("aria-pressed", marcados.has(b.dataset.fs)); $("flSecOk").hidden = !marcados.size; };
  if ($("flSecOk")) $("flSecOk").onclick = async () => { await nota("alcances", { ...alcanceDePredio(p1, p1.sectores.filter((s) => marcados.has(s.id)).map((s) => ({ id: s.id, n: s.n }))), autor: "asesor (este teléfono)" }); document.dispatchEvent(new CustomEvent("fp:consulta")); await recargar(); };
  for (const b of el.querySelectorAll("[data-separar]")) b.onclick = async () => { await agregarCapa(b.dataset.separar, "continuidad", { creado: new Date().toISOString(), de: null, autor: "asesor (este teléfono)" }); document.dispatchEvent(new CustomEvent("fp:consulta")); await recargar(); };
  for (const b of el.querySelectorAll("[data-unir]")) b.onclick = async () => { await nota("continuidad", { de: b.dataset.unir, autor: "asesor (este teléfono)" }); document.dispatchEvent(new CustomEvent("fp:consulta")); await recargar(); };
  for (const b of el.querySelectorAll("[data-ver]")) b.onclick = async () => { $("cerrar").click(); await openReg(b.dataset.ver, true); };
  $("flTxt").value = borradorResp.get(r.id) || ""; $("flTxt").oninput = () => borradorResp.set(r.id, $("flTxt").value);
  let x = { antecedentes: [], mirar: [], pregunta: "" }, aviso = "";
  if (hay) { try { x = FPFlujo.reunir(await window.__central.antecedentes(c.predios[0]), c); } catch (e) { aviso = e.message || String(e); } }
  if (!el.isConnected || $("flujo") !== el) return;
  const filaA = (h) => `<div class="hx"><span class="note">${esc(String(h.en).slice(0, 10))} · ${esc(h.lugar)}</span> <b>${esc(FPConsultas.GRUPOS[h.grupo] || h.grupo)}</b> <span class="note">(${esc(h.clase)})</span><br>${esc(h.texto)}</div>`;
  $("flAnte").innerHTML = (aviso ? `<p class="note">No pude leer la ficha (${esc(aviso)}). El mensaje está guardado igual.</p>` : "") + (x.mirar.length ? `<div id="flMirar"><b>Datos para mirar</b> <span class="note">No son diagnóstico ni tareas.</span><ul>${x.mirar.map((m) => `<li data-tipo="${m.tipo}">${esc(m.texto)} <span class="note">(${esc(m.clase)})</span></li>`).join("")}</ul></div>` : "")
    + (x.antecedentes.length ? `<details class="more" id="flAntes"><summary>Antecedentes reunidos (${x.antecedentes.length})</summary>${x.antecedentes.map(filaA).join("")}</details>` : hay && !aviso ? '<p class="note">No hay antecedentes registrados de este lugar.</p>' : "");
  if (x.pregunta && c.falta.includes("responder") && !$("flTxt").value && !c.historia.some((h) => h.grupo === "respuesta")) $("flTxt").value = x.pregunta + "\n"; // punto de partida editable: el asesor decide si la deja
  $("flEnviar").onclick = async () => {
    const texto = $("flTxt").value.trim(); if (!texto) { $("flMsg").textContent = "Escribe la respuesta primero."; return; }
    $("flEnviar").disabled = true;
    try {
      if (navigator.share) await navigator.share({ text: texto }); else window.open("https://wa.me/?text=" + encodeURIComponent(texto), "_blank", "noopener");
    } catch (e) { $("flEnviar").disabled = false; $("flMsg").textContent = e.name === "AbortError" ? "No se envió, así que no se anotó nada." : "No se pudo abrir WhatsApp: " + (e.message || e); return; }
    const ya = new Set((r.seguimientos || []).flatMap((s) => (s.vinculos || []).map((v) => v.id))), v = x.antecedentes.filter((h) => !ya.has(h.id)), en = new Date().toISOString();
    // lo que se tuvo a la vista al responder queda ligado a la consulta, sin copiarlo ni pedirlo
    if (v.length) { const t = "Antecedentes reunidos al responder: " + v.length; await agregarCapa(r.id, "seguimientos", { creado: en, tipo: "vinculo", texto: t, vinculos: v, automatico: true, sha256: await shaTxt(t), autor: "FitoPulso" }); }
    await agregarCapa(r.id, "seguimientos", { creado: new Date(Math.max(Date.now(), +new Date(en) + 1)).toISOString(), tipo: "respuesta", texto, via: "compartida desde la app; entrega no comprobada", sha256: await shaTxt(texto), autor: "asesor (este teléfono)" });
    borradorResp.delete(r.id); document.dispatchEvent(new CustomEvent("fp:consulta")); await recargar(); $("dmsg").innerHTML = '<span class="ok">Respuesta anotada.</span>';
  };
}

/* ================= captura en curso: se guarda sola en el teléfono =================
   Cada audio, foto y la nota quedan en IndexedDB apenas se capturan (antes de tocar «Guardar en el teléfono»),
   para que cambiar de app, recargar, cerrar o quedarse sin batería no los pierda. Al reabrir se recupera. */
const CAPTURA = "captura-en-curso", GRAB = "grabacion-en-curso";
let guardandoCaptura = Promise.resolve();
function persistirCaptura() {
  guardandoCaptura = guardandoCaptura.then(async () => {
    if (!idb) return;
    const items = state.pend.filter((a) => a.sha256).map((a) => ({ sha256: a.sha256, kind: a.kind, nombre: a.file.name || "", mime: a.file.type || "", bytes: a.file.size,
      duracion_s: a.duracion_s, pico: a.pico, silencio: a.silencio, grabado_en_app: a.grabado_en_app, texto_en_vivo: a.texto_en_vivo, captura: a.captura,
      vivo: (state.transc.find((t) => t.ref === a) || {}).texto || null }));
    const texto = $("texto").value;
    if (!items.length && !texto.trim()) await tx(["ajustes"], "readwrite", (t) => { t.objectStore("ajustes").delete(CAPTURA); });
    else await setAj(CAPTURA, { predio: state.predio, sector: state.sector, ...(state.sectores.length ? { sectores: state.sectores } : {}), ...(state.predio === VARIOS.id || state.pend.some((a) => esVarios(a.captura)) ? { alcance: state.alcance } : {}), ...(state.recibido ? { recibido: state.recibido } : {}), ...(state.nota && texto.trim() ? { nota: state.nota } : {}), texto, items, actualizado: new Date().toISOString() });
    actualizarAvisoCaptura();
  }).catch((e) => { $("msg").innerHTML = `<span class="err">No se pudo dejar la captura a salvo en el teléfono: ${esc(e.message || e)}</span>`; });
  return guardandoCaptura;
}
const capturaPendiente = () => state.pend.length > 0 || $("texto").value.trim() !== "" || !!state.rec;
function actualizarAvisoCaptura() {
  const n = state.pend.length; const t = $("texto").value.trim();
  $("enCurso").hidden = !capturaPendiente();
  $("guardarBar").textContent = n ? `Guardar en el teléfono (${n})` : "Guardar en el teléfono";
  $("enCurso").textContent = state.rec ? "Grabando… lo grabado se va guardando en el teléfono." : `Captura en curso guardada en el teléfono (${n} archivo(s)${t ? " y nota" : ""}). Toca «Guardar en el teléfono» para convertirla en registro.`;
}
/* Contexto de cada archivo en el momento en que entra a la app.
   Captura directa (dictado, cámara): hora, GPS y precisión de ESE momento, si hay; la falta de GPS nunca impide guardar.
   Importado (galería, WhatsApp, correo, archivo): NO se le pone el GPS de este momento; se conserva lo que el archivo trae (EXIF). */
async function contextoCaptura(origen, f) {
  const ahora = new Date().toISOString();
  const fresco = f.lastModified && Math.abs(Date.now() - f.lastModified) < 3 * 60000;
  const directo = origen === "dictado_app" || origen === "camara_app" || ((origen === "camara" || origen === "grabadora") && fresco);
  const c = { origen, incorporado_en: ahora, contexto: selActual() };
  if (directo) { const g = gpsAhora(); Object.assign(c, { capturado_en: ahora, gps: g.pos, gps_estado: g.estado, canal: origen.startsWith("camara") ? "camara" : "microfono" }); }
  else {
    Object.assign(c, { importado: true, gps: null, gps_estado: "importado: no se le asigna el GPS del momento de incorporarlo" });
    if (f.lastModified) c.fecha_archivo = new Date(f.lastModified).toISOString();
    c.canal = /(^|[-_])WA\d{3,}/i.test(f.name || "") ? "whatsapp" : origen === "camara" ? "camara (archivo no recién tomado)" : origen;
  }
  c.original_de_camara = directo && c.canal === "camara" && origen === "camara";
  if (/jpe?g/i.test(f.type || "") || /\.jpe?g$/i.test(f.name || "")) { try { const x = FPExif.leerExif(await f.slice(0, 262144).arrayBuffer()); if (x) c.exif = x; } catch (e) {} }
  return c;
}
async function addFile(f, kind, extra, origen) {
  if (!f || !f.size) return;
  const a = { file: f, kind, url: URL.createObjectURL(f), ...(extra || {}) };
  if (!a.captura) a.captura = await contextoCaptura(origen || "archivo", f);
  state.pend.push(a); drawPend(); marcarUsada();
  // el original queda en la base apenas se captura, direccionado por su huella
  a.sha256 = await sha(f);
  await tx(["originales"], "readwrite", (t) => { t.objectStore("originales").put({ sha256: a.sha256, blob: new Blob([f], { type: f.type || "" }), bytes: f.size, mime: f.type || "", creado: new Date().toISOString(), origen: "captura en curso" }); });
  await persistirCaptura();
}
async function recuperarCaptura() {
  const c = await getAj(CAPTURA, null); const g = await getAj(GRAB, null);
  if (!c && !g) return;
  let n = 0, falt = 0;
  if (c) {
    if (c.predio && diaLocal(c.actualizado) === diaLocal()) { state.predio = c.predio; ponerSector(c.sector); state.sectores = c.sectores || []; state.usada = true; if (c.alcance) state.alcance = c.alcance; drawSel(); } // de otro día: el predio se vuelve a elegir
    if (c.recibido) { state.recibido = c.recibido; drawRecibido(); }
    if (c.texto && !$("texto").value) { $("texto").value = c.texto; state.nota = c.nota || null; }
    for (const it of c.items || []) {
      const b = await getOrig(it.sha256); if (!b) { falt++; continue; }
      const f = new File([b.blob], it.nombre || "archivo", { type: it.mime || b.mime || "" });
      const a = { file: f, kind: it.kind, url: URL.createObjectURL(f), sha256: it.sha256, duracion_s: it.duracion_s, pico: it.pico, silencio: it.silencio, grabado_en_app: it.grabado_en_app, texto_en_vivo: it.texto_en_vivo, captura: it.captura };
      state.pend.push(a); if (it.vivo) state.transc.push({ texto: it.vivo, motor: "reconocimiento de voz del teléfono (es-CL, en vivo)", ref: a }); n++;
    }
  }
  if (g && g.blob && g.blob.size) {
    // grabación cortada (la app se cerró mientras grababa): se rescata lo grabado hasta el último guardado parcial
    const type = g.mime || g.blob.type || "audio/webm";
    const f = new File([g.blob], "dictado-interrumpido-" + (g.inicio || "").replace(/[:.]/g, "-") + "." + ext(type), { type });
    await tx(["ajustes"], "readwrite", (t) => { t.objectStore("ajustes").delete(GRAB); });
    await addFile(f, "audio", { ...(await analizarAudio(f)), grabado_en_app: true, interrumpido: true, ...(g.captura ? { captura: g.captura } : {}) }, "dictado_app"); n++;
  }
  drawPend(); await persistirCaptura();
  if (n || c?.texto) $("msg").innerHTML = `<span class="ok">Se recuperó una captura sin guardar</span> (${n} archivo(s)${c?.texto ? " y la nota" : ""}${g ? ", incluida una grabación interrumpida" : ""}). Revísala y toca «Guardar en el teléfono».${falt ? ` <span class="err">${falt} archivo(s) no se encontraron.</span>` : ""}`;
}
function ctxTxt(c) {
  if (!c) return "";
  const x = c.contexto, lug = x ? esc(x.predio.nombre.replace(" (sintético)", "") + (x.sector.id === TODO.id && !x.sectores ? "" : " · " + x.sector.n)) : "";
  const g = c.importado ? (c.exif?.gps ? "importada · GPS del archivo" : "importada · sin GPS") : c.gps ? `📍 ±${c.gps.precision_m} m` : "sin GPS";
  return `${lug} · ${g}`;
}
/* Una foto es de un lugar preciso: si se tomó con varios sectores elegidos, antes de guardar se deja en uno con un toque. */
function precisar(a, i) {
  const c = a.captura || {}, x = (c.precisado && c.precisado.de) || c.contexto; if (!x || !x.sectores) return "";
  const b = (id, n, on) => `<button type="button" class="alb" data-fs="${esc(id)}" data-fi="${i}" aria-pressed="${on}">${esc(n)}</button>`;
  return `<div class="als" role="group" aria-label="Sector de la foto ${i + 1}">${x.sectores.map((s) => b(s.id, s.n, !c.contexto.sectores && c.contexto.sector.id === s.id)).join("")}${b("", x.sector.n, !!c.contexto.sectores)}</div>`;
}
function drawPend() {
  const a = state.pend.map((a, i) => a.kind === "foto"
    ? `<figure><img src="${a.url}" alt="Foto ${i + 1}"><figcaption>${fmtB(a.file.size)} · ${ctxTxt(a.captura)} · <a href="#" data-q="${i}">quitar</a></figcaption>${precisar(a, i)}</figure>`
    : `<figure class="aud"><audio controls src="${a.url}"></audio><figcaption>Audio ${a.duracion_s ? mmss(a.duracion_s) + " · " : ""}${fmtB(a.file.size)} · ${ctxTxt(a.captura)}${a.silencio ? ' · <b style="color:var(--bad)">parece silencio</b>' : ""}${a.interrumpido ? " · <b>recuperado de una grabación interrumpida</b>" : ""} · <a href="#" data-q="${i}">quitar</a></figcaption></figure>`).join("");
  const t = state.transc.map((t) => `<div class="capa"><span class="note">Texto en vivo (lectura automática, no es el original):</span><br>${esc(t.texto)}</div>`).join("");
  $("adjuntos").innerHTML = a + t;
}
$("adjuntos").onclick = (e) => {
  const f = e.target.closest("[data-fs]");
  if (f) {
    const c = state.pend[+f.dataset.fi].captura, de = (c.precisado && c.precisado.de) || c.contexto, s = de.sectores.find((x) => x.id === f.dataset.fs);
    if (s) { c.contexto = { predio: de.predio, sector: { id: s.id, n: s.n, d: "" } }; c.precisado = { de, en: new Date().toISOString() }; } else { c.contexto = de; delete c.precisado; }
    drawPend(); persistirCaptura(); return;
  }
  const q = e.target.closest("[data-q]"); if (!q) return; e.preventDefault();
  const a = state.pend.splice(+q.dataset.q, 1)[0]; URL.revokeObjectURL(a.url);
  if (a.kind === "audio") state.transc = state.transc.filter((t) => t.ref !== a); drawPend(); persistirCaptura();
};
for (const [id, k, origen] of [["fAudio", "audio", "grabadora"], ["fAudio2", "audio", "archivo"], ["fFoto", "foto", "camara"], ["fFoto2", "foto", "galeria"], ["fRecibido", "foto", "recibido"]])
  $(id).onchange = async (e) => { const fs = [...e.target.files]; e.target.value = ""; for (const f of fs) await addFile(f, k, k === "audio" ? await analizarAudio(f) : null, origen); };
const USADOS = "fp-pegado-usado";
const usados = () => { try { return JSON.parse(localStorage.getItem(USADOS) || "[]"); } catch (e) { return []; } };
const huellaTexto = async (t) => { try { return [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t.trim())))].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32); } catch (e) { return t.trim().slice(0, 200); } };
// al cerrar una captura (guardada o descartada) se recuerda el mensaje pegado solo, para no volver a ofrecerlo
function recordarPegado() { const h = state.autoPegado; state.autoPegado = null; if (!h) return;
  try { localStorage.setItem(USADOS, JSON.stringify([h, ...usados().filter((x) => x !== h)].slice(0, 30))); } catch (e) {} }
function limpiar() { recordarPegado(); state.pend.forEach((a) => URL.revokeObjectURL(a.url)); state.pend = []; state.transc = []; state.recibido = null; state.nota = null; $("recDe").value = ""; drawRecibido(); $("texto").value = ""; drawPend(); return persistirCaptura(); }
$("limpiar").onclick = () => {
  if (!capturaPendiente()) return;
  $("dlgIn").innerHTML = `<h2>¿Descartar la captura en curso?</h2><p>Se quitan de la pantalla ${state.pend.length} archivo(s)${$("texto").value.trim() ? " y la nota" : ""}. No se crea ningún registro.</p><div class="row"><button class="b danger" id="okDesc">Descartar</button><button class="b" id="noDesc">Seguir capturando</button></div>`;
  $("dlg").showModal(); $("noDesc").onclick = () => $("dlg").close();
  $("okDesc").onclick = async () => { $("dlg").close(); await limpiar(); $("msg").textContent = "Captura descartada."; };
};
let tTexto = null; $("texto").addEventListener("input", () => {
  if (!$("texto").value.trim()) { state.nota = null; recordarPegado(); } // la nota recuerda dónde se empezó a escribir; borrar lo pegado = descartarlo
  else if (!state.nota) { const g = gpsAhora(); state.nota = { capturado_en: new Date().toISOString(), contexto: selActual(), gps: g.pos, gps_estado: g.estado }; marcarUsada(); }
  clearTimeout(tTexto); tTexto = setTimeout(persistirCaptura, 400); actualizarAvisoCaptura(); });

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
  iniciarGps();
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) { $("msg").innerHTML = '<span class="err">Este navegador no permite grabar dentro de la página. Usa «Más formas de agregar → Grabadora del sistema».</span>'; return; }
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
  catch (e) { $("msg").innerHTML = `<span class="err">No se pudo usar el micrófono (${esc(e.name || e.message)}). Revisa el permiso del micrófono para esta app.</span>`; return; }
  const mime = mimeAudio(); const rec = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 64000 } : undefined);
  const r = { stream, rec, chunks: [], t0: Date.now(), finales: [], parcial: "", srErr: null, sr: null, activo: true };
  r.captura = { origen: "dictado_app", canal: "microfono", capturado_en: new Date().toISOString(), contexto: selActual(), ...(() => { const g = gpsAhora(); return { gps: g.pos, gps_estado: g.estado }; })() }; marcarUsada();
  rec.ondataavailable = (e) => { if (e.data && e.data.size) r.chunks.push(e.data); };
  rec.start(1000);
  // guardado parcial de la grabación cada 3 s y al salir de la app: si se corta, se rescata al reabrir
  const inicio = new Date().toISOString();
  r.flush = () => r.chunks.length && idb ? setAj(GRAB, { blob: new Blob(r.chunks, { type: rec.mimeType || "audio/webm" }), mime: rec.mimeType, inicio, captura: r.captura, guardado: new Date().toISOString() }).catch(() => {}) : Promise.resolve();
  r.tFlush = setInterval(r.flush, 3000);
  // medidor de nivel: si se mueve, el micrófono está entregando sonido a la grabación
  try {
    const AC = window.AudioContext || window.webkitAudioContext; r.ac = new AC(); const an = r.ac.createAnalyser(); an.fftSize = 512;
    r.ac.createMediaStreamSource(stream).connect(an); const d = new Uint8Array(an.fftSize);
    const loop = () => { if (!r.activo) return; an.getByteTimeDomainData(d); let m = 0; for (const v of d) m = Math.max(m, Math.abs(v - 128)); $("nivel").style.width = Math.min(100, m / 128 * 220) + "%"; $("recT").textContent = mmss((Date.now() - r.t0) / 1000); requestAnimationFrame(loop); };
    loop();
  } catch (e) {}
  if ($("optVivo").checked && SR && !enLinea) r.srErr = "sin conexión";
  else if ($("optVivo").checked && SR) {
    const start = () => {
      try {
        const s = new SR(); s.lang = "es-CL"; s.continuous = true; s.interimResults = true; r.sr = s;
        s.onresult = (ev) => { let p = ""; for (let i = ev.resultIndex; i < ev.results.length; i++) { const x = ev.results[i]; if (x.isFinal) r.finales.push(x[0].transcript.trim()); else p += x[0].transcript; } r.parcial = p; pintarVivo(r); };
        s.onstart = () => { r.srInicio = true; };
        s.onerror = (ev) => { if (ev.error !== "no-speech" || !r.srErr) r.srErr = ev.error; pintarVivo(r); };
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
const SR_ERR = {
  "network": "necesita internet (el reconocimiento de voz de Chrome funciona en servidores de Google)",
  "not-allowed": "el permiso de micrófono para el reconocimiento de voz está bloqueado",
  "service-not-allowed": "el teléfono no permite el reconocimiento de voz en esta app (revisa que la app de Google esté instalada y actualizada)",
  "audio-capture": "el micrófono está ocupado por la grabación; este teléfono no permite grabar y reconocer a la vez",
  "language-not-supported": "el español de Chile no está disponible en el reconocimiento de voz del teléfono",
  "no-speech": "no detectó voz", "aborted": "se interrumpió",
  "no disponible en este navegador": "este navegador no tiene reconocimiento de voz",
  "sin conexión": "necesita internet y ahora no hay señal" };
const srTexto = (e) => SR_ERR[e] || e;
function pintarVivo(r) {
  const err = r.srErr && r.srErr !== "no-speech" ? `<span class="warn">Texto en vivo no disponible: ${esc(srTexto(r.srErr))}. El audio se graba igual y se puede transcribir después.</span>` : "";
  $("vivo").innerHTML = esc(r.finales.join(" ")) + (r.parcial ? ` <span class="int">${esc(r.parcial)}</span>` : "") + (err ? "<br>" + err : "");
}
async function detenerDictado() {
  const r = state.rec; if (!r) return; r.activo = false; state.rec = null; clearInterval(r.tFlush);
  try { r.sr && r.sr.stop(); } catch (e) {}
  await new Promise((res) => { r.rec.onstop = res; try { r.rec.requestData(); } catch (e) {} r.rec.stop(); });
  r.stream.getTracks().forEach((t) => t.stop()); try { r.ac && r.ac.close(); } catch (e) {}
  $("grabando").hidden = true; $("dictar").textContent = "🎙 Dictar"; $("dictar").setAttribute("aria-pressed", "false");
  const type = (r.rec.mimeType || r.chunks[0]?.type || "audio/webm");
  const blob = new File([new Blob(r.chunks, { type })], "dictado-" + new Date().toISOString().replace(/[:.]/g, "-") + "." + ext(type), { type });
  if (!blob.size) { $("msg").innerHTML = '<span class="err">La grabación quedó vacía. Prueba «Grabadora del sistema».</span>'; return; }
  const info = await analizarAudio(blob); info.duracion_s = info.duracion_s || Math.round((Date.now() - r.t0) / 100) / 10;
  const cap = { ...r.captura, incorporado_en: new Date().toISOString(), termino_en: new Date().toISOString() };
  if (!cap.gps) { const g = gpsAhora(); if (g.pos) Object.assign(cap, { gps: g.pos, gps_estado: "ok (al terminar el dictado)" }); }
  await addFile(blob, "audio", { ...info, grabado_en_app: true, captura: cap }, "dictado_app");
  await tx(["ajustes"], "readwrite", (t) => { t.objectStore("ajustes").delete(GRAB); }); // ya quedó como audio completo
  const texto = r.finales.join(" ").trim();
  const vivo = !$("optVivo").checked ? { estado: "apagado" } : texto ? { estado: "ok" } : { estado: "sin texto", error: r.srErr || (r.srInicio ? "no-speech" : "no inició") };
  state.pend[state.pend.length - 1].texto_en_vivo = vivo;
  if (texto) { state.transc.push({ texto, motor: "reconocimiento de voz del teléfono (es-CL, en vivo)", ref: state.pend[state.pend.length - 1] }); drawPend(); }
  await persistirCaptura();
  $("msg").innerHTML = info.silencio ? '<span class="err">El audio parece silencio. Revisa que otra app no esté usando el micrófono.</span>'
    : `<span class="ok">Audio de ${mmss(info.duracion_s)} listo para guardar.</span>` + (vivo.estado === "sin texto" ? ` <span class="warn">Sin texto en vivo: ${esc(srTexto(vivo.error))}.</span>` : "");
}
$("dictar").onclick = () => state.rec ? detenerDictado() : iniciarDictado();
// al salir de la app (cambiar de app, bloquear la pantalla) se fuerza el guardado parcial
document.addEventListener("visibilitychange", () => { if (document.hidden) { state.rec?.flush(); persistirCaptura(); } });
addEventListener("pagehide", () => { state.rec?.flush(); });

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
  await addFile(new File([blob], "foto-" + Date.now() + ".jpg", { type: blob.type || "image/jpeg" }), "foto", null, "camara_app");
  $("camMsg").textContent = "Foto agregada (" + fmtB(blob.size) + "). Puedes tomar otra o cerrar.";
};

/* ================= GPS (opcional, no bloquea) =================
   Se empieza a buscar la ubicación apenas se abre la app o se empieza a capturar, para que al guardar ya haya una posición
   (sin datos móviles el GPS puede tardar más de un minuto en la primera posición). */
const geo = { pos: null, error: null, watch: null };
function iniciarGps() {
  if (!$("optGps").checked || !navigator.geolocation || geo.watch !== null) return;
  geo.watch = navigator.geolocation.watchPosition(
    (p) => { geo.pos = { lat: +p.coords.latitude.toFixed(6), lon: +p.coords.longitude.toFixed(6), precision_m: Math.round(p.coords.accuracy), ts: new Date(p.timestamp).toISOString() }; geo.error = null; },
    (e) => { geo.error = e.code === 1 ? "permiso de ubicación denegado" : e.code === 2 ? "GPS sin posición (¿ubicación del teléfono apagada?)" : "GPS sin posición todavía"; if (e.code === 1) { navigator.geolocation.clearWatch(geo.watch); geo.watch = null; } },
    { enableHighAccuracy: true, maximumAge: 120000, timeout: 60000 });
}
/* Posición del momento, sin esperar: si no hay una lectura reciente (≤2 min) queda «sin GPS» y se guarda igual. */
function gpsAhora() {
  if (!$("optGps").checked) return { pos: null, estado: "apagado" };
  if (!navigator.geolocation) return { pos: null, estado: "este navegador no da ubicación" };
  iniciarGps();
  if (geo.pos && Date.now() - Date.parse(geo.pos.ts) <= 120000) return { pos: { lat: geo.pos.lat, lon: geo.pos.lon, precision_m: geo.pos.precision_m, leida_en: geo.pos.ts, antiguedad_s: Math.round((Date.now() - Date.parse(geo.pos.ts)) / 1000) }, estado: "ok" };
  return { pos: null, estado: geo.error || "GPS sin posición todavía" };
}
function detenerGps() { if (geo.watch !== null) { navigator.geolocation.clearWatch(geo.watch); geo.watch = null; } }
$("optGps").onchange = () => { if ($("optGps").checked) iniciarGps(); else detenerGps(); };
async function gps() {
  if (!$("optGps").checked) return { ubicacion: null, estado: "apagado" };
  if (!navigator.geolocation) return { ubicacion: null, estado: "este navegador no da ubicación" };
  iniciarGps();
  for (let i = 0; i < 30 && !geo.pos && geo.error !== "permiso de ubicación denegado"; i++) await new Promise((r) => setTimeout(r, 100));
  const fresca = geo.pos && Date.now() - Date.parse(geo.pos.ts) < 5 * 60000;
  return fresca ? { ubicacion: geo.pos, estado: "ok" } : { ubicacion: null, estado: geo.error || "GPS sin posición todavía" };
}

/* ================= ¿el GPS coincide con el predio elegido? =================
   La ficha no trae coordenadas: el lugar de cada predio se aprende de los GPS de sus registros anteriores (mediana, que no se
   mueve por unos pocos registros mal asignados). Si la ficha trae ubicacion {lat, lon, radio_km}, manda esa. Sin GPS o sin
   historia suficiente no se avisa nada. El aviso no bloquea: se puede guardar igual, y queda anotado en el registro. */
const LEJOS_KM = 20, CERCA_KM = 10, MIN_PUNTOS = 3;
function distKm(a, b) {
  const r = (x) => x * Math.PI / 180, dLa = r(b.lat - a.lat), dLo = r(b.lon - a.lon);
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLo / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
const mediana = (v) => { const o = [...v].sort((a, b) => a - b), m = o.length >> 1; return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2; };
function puntosDe(r) { // cada posición cuenta para el predio donde se tomó, no para el elegido al guardar
  return capturasDe(r).filter((c) => c.gps && !c.importado && c.gps.lat != null).map((c) => ({ predio: (c.contexto && c.contexto.predio && c.contexto.predio.id) || r.predio?.id, lat: c.gps.lat, lon: c.gps.lon }));
}
async function lugaresConocidos() {
  const pts = {}; let regs = []; try { regs = await allRegs(); } catch (e) {}
  for (const r of regs) { if ((r.anulaciones || []).length) continue; for (const p of puntosDe(r)) if (p.predio && p.predio !== OTRO.id) (pts[p.predio] = pts[p.predio] || []).push(p); }
  const out = {};
  for (const p of PREDIOS) {
    if (p.id === OTRO.id) continue;
    if (p.ubicacion && p.ubicacion.lat != null) out[p.id] = { lat: p.ubicacion.lat, lon: p.ubicacion.lon, radio: p.ubicacion.radio_km || LEJOS_KM, fuente: "ficha" };
    else if ((pts[p.id] || []).length >= MIN_PUNTOS) out[p.id] = { lat: mediana(pts[p.id].map((x) => x.lat)), lon: mediana(pts[p.id].map((x) => x.lon)), radio: LEJOS_KM, fuente: "registros", n: pts[p.id].length };
  }
  return out;
}
/* null = no hay nada que avisar; si no, { predio, km, sugerido } */
async function revisarLugar(predioId, pos) {
  if (!predioId || predioId === OTRO.id || !pos) return null;
  const L = await lugaresConocidos(), mio = L[predioId]; if (!mio) return null;
  const km = distKm(mio, pos); if (km <= mio.radio) return null;
  let sug = null;
  for (const [id, c] of Object.entries(L)) { if (id === predioId) continue; const d = distKm(c, pos); if (d <= CERCA_KM && (!sug || d < sug.km)) sug = { id, km: d, nombre: (PREDIOS.find((x) => x.id === id) || {}).nombre || id }; }
  return { predio: (PREDIOS.find((x) => x.id === predioId) || {}).nombre || predioId, km: Math.round(km), sugerido: sug };
}
/* Devuelve true si se puede seguir; si no, muestra el aviso en `donde` con botones y vuelve a llamar a `seguir` al confirmar. */
async function predioListo(donde, seguir) {
  if (!PREDIOS.some((x) => x.id === state.predio)) {
    $(donde).innerHTML = '<span class="err">Elige el predio antes de guardar.</span> No hay predio por defecto, para que nada quede en un predio equivocado. Lo capturado sigue en pantalla.';
    $("predio").focus(); return false;
  }
  if (state.lugarOk === state.predio || (state.recibido && donde === "msg")) return true; // una consulta recibida no depende de dónde estás
  const av = await revisarLugar(state.predio, gpsAhora().pos); if (!av) return true;
  $(donde).innerHTML = `<div class="warnbox" id="avisoLugar"><b>¿Seguro que estás en ${esc(av.predio)}?</b> El GPS del teléfono está a unos ${av.km} km de donde se ha registrado antes ese predio.${av.sugerido ? ` Parece que estás en <b>${esc(av.sugerido.nombre)}</b>.` : ""}
    <div class="row">${av.sugerido ? `<button class="b p" id="lugarCambiar" data-p="${esc(av.sugerido.id)}">Guardar en ${esc(av.sugerido.nombre)}</button>` : ""}<button class="b" id="lugarIgual">Sí, guardar en ${esc(av.predio)}</button><button class="b" id="lugarOtro">Elegir otro predio</button></div></div>`;
  $("lugarIgual").onclick = () => { state.lugarOk = state.predio; state.avisoConfirmado = { predio: state.predio, distancia_km: av.km, confirmado_en: new Date().toISOString() }; seguir(); };
  if ($("lugarCambiar")) $("lugarCambiar").onclick = () => { state.predio = $("lugarCambiar").dataset.p; ponerSector(); state.lugarOk = state.predio; drawSel(); if (capturaPendiente()) persistirCaptura(); seguir(); };
  $("lugarOtro").onclick = () => { $(donde).textContent = "Elige el predio correcto arriba y vuelve a guardar."; $("predio").focus(); };
  return false;
}
const avisoAnotado = () => (state.avisoConfirmado && state.avisoConfirmado.predio === state.predio ? { aviso_lugar: state.avisoConfirmado } : {});

/* ================= tocar: un evento operacional de un toque =================
   Un toque = un registro propio: qué se hizo (acción), cuándo, dónde estaba el teléfono y el predio/sector elegido.
   No necesita texto ni conexión; la falta de GPS no lo impide. Un toque por error no se borra: se anula con una capa nueva. */
const ACCIONES_BASE = [{ id: "revise-trampa", n: "Revisé trampa" }];
function accionesValidas(a) { return Array.isArray(a) ? a.filter((x) => x && x.id && x.n).map((x) => ({ id: String(x.id), n: String(x.n) })).slice(0, 6) : []; }
const accionesDe = () => (FICHA && FICHA.acciones && FICHA.acciones.length ? FICHA.acciones : ACCIONES_BASE);
function drawToques() { $("toques").innerHTML = accionesDe().map((a) => `<button class="b" data-toque="${esc(a.id)}">👆 ${esc(a.n)}</button>`).join(""); }
$("toques").onclick = (e) => { const b = e.target.closest("[data-toque]"); if (b) tocar(b.dataset.toque, b); };
let ultimoToque = null;
/* rec (opcional) = toque hecho desde una etiqueta leída: { recurso, predio, sector, acciones, msg }. La etiqueta manda el predio y el sector. */
async function tocar(accionId, btn, rec) {
  const msg = rec ? rec.msg : "toqueMsg";
  const a = (rec ? rec.acciones : accionesDe()).find((x) => x.id === accionId); if (!a || btn.disabled) return;
  if (rec && (state.predio !== rec.predio.id || state.sector !== rec.sector.id || state.sectores.length)) { state.predio = rec.predio.id; ponerSector(rec.sector.id); state.lugarOk = null; drawSel(); }
  if (!(await predioListo(msg, () => tocar(accionId, btn, rec)))) return;
  if (rec && state.predio !== rec.predio.id) { $(msg).innerHTML = `<span class="err">No se registró:</span> la etiqueta ${esc(rec.recurso.codigo)} es de ${esc(rec.predio.nombre)}. Lee el código escrito en la placa; si la etiqueta está en el predio equivocado, avisa.`; return; }
  if (state.sectores.length) { $(msg).innerHTML = `<span class="err">Elige un solo sector para este toque.</span> Ahora están elegidos ${esc(listaTxt(sectoresElegidos(PREDIOS.find((x) => x.id === state.predio))))}; una trampa está en uno solo.`; return; }
  btn.disabled = true;
  try {
    const sel = selActual(), ahora = new Date().toISOString(), g = gpsAhora(), id = uid();
    const recurso = rec ? { id: rec.recurso.id, codigo: rec.recurso.codigo, tipo: rec.recurso.tipo, por: "etiqueta" } : null;
    const evento = { origen: "toque_app", accion_id: a.id, accion: a.n, capturado_en: ahora, contexto: sel, gps: g.pos, gps_estado: g.estado, canal: "toque", ...(recurso ? { recurso } : {}) };
    const reg = {
      esquema: "fitopulso-captura/registro-v1", extension: "contexto-por-archivo-v2", tipo: "evento", id, rev: 1, creado: ahora, modificado: ahora, dispositivo,
      predio: sel.predio, sector: sel.sector, ubicacion: null, ...(recurso ? { recurso } : {}),
      ...(FICHA ? { ficha: { sha256: FICHA.sha256, generada: FICHA.generada || null } } : {}),
      captura: { gps: "por toque", app: VERSION, ...avisoAnotado() },
      original: { texto: "", sha256_texto: await shaTxt(""), archivos: [], evento, sha256_evento: await shaTxt(JSON.stringify(evento)) },
      transcripciones: [], lecturas: [], revisiones: [], anulaciones: [], sync: {}
    };
    await putReg(reg);
    const chk = await getReg(id); // relectura
    if (!chk || await shaTxt(JSON.stringify(chk.original.evento)) !== reg.original.sha256_evento) throw new Error("la relectura no coincide");
    ultimoToque = id; const dz = rec ? "deshacerEtq" : "deshacerToque";
    $(msg).innerHTML = `<span class="ok">Registrado:</span> ${esc(a.n)}${recurso ? " · " + esc(recurso.codigo) : ""} · ${ctxTxt(evento)} · ${new Date(ahora).toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" })} <button class="b" id="${dz}">Anular</button>`;
    $(dz).onclick = async () => { if (ultimoToque !== id) return; await anularToque(id); $(msg).innerHTML = `Toque «${esc(a.n)}» anulado (queda anotado, no se borra).`; render(); if (rec) drawEtiqueta(); };
    render(); if (rec) drawEtiqueta();
  } catch (e) { $(msg).innerHTML = `<span class="err">No se registró el toque: ${esc(e.message || e)}</span>`; }
  finally { btn.disabled = false; }
}
async function anularToque(id) {
  const r = await getReg(id); if (!r || !r.original.evento || (r.anulaciones || []).length) return r;
  return agregarCapa(id, "anulaciones", { creado: new Date().toISOString(), motivo: "anulado en el teléfono (toque por error)", autor: "asesor (este teléfono)" });
}

/* ================= etiqueta leída (QR o NFC → #e=<prefijo>.<código>, ver resolver.js) =================
   Se resuelve solo con la ficha del teléfono (sin conexión). La etiqueta fija el predio y el sector: si el predio del día era
   otro, se cambia y se avisa. Un código que no está en la ficha no se inventa: se avisa y se puede dictar igual. */
let ETQ = null, ETQ_AVISO = "";
const DEMO_TOQUES = {}; // toques de la demostración: solo en pantalla, nunca se guardan
const fechaCorta = (d) => String(d).slice(0, 10).split("-").reverse().join("-");
async function historiaRecurso(rid) {
  const rs = (await allRegs()).filter((r) => r.recurso && r.recurso.id === rid && r.original.evento && !(r.anulaciones || []).length).sort((a, b) => a.creado.localeCompare(b.creado));
  return rs.map((r) => ({ f: fecha(r.creado), t: r.original.evento.accion }));
}
async function abrirEtiqueta() {
  const e = FPResolver.parsear(location.hash); if (!e) return;
  history.replaceState(null, "", location.pathname + location.search); // leída una vez; recargar no la repite
  const r = FPResolver.resolver(FICHA ? vigentes(FICHA) : [], e); ETQ = r; ETQ_AVISO = ""; $("etqMsg").textContent = "";
  if (r.estado !== "sin_predio" && !r.prueba) {
    const antes = PREDIOS.find((x) => x.id === state.predio);
    if (antes && antes.id !== r.predio.id) ETQ_AVISO = `Cambié el predio de <b>${esc(antes.nombre)}</b> a <b>${esc(r.predio.nombre)}</b>, porque la etiqueta es de ese predio.`;
    if (!antes || antes.id !== r.predio.id) state.lugarOk = null;
    state.predio = r.predio.id; ponerSector(r.sector && r.sector.id); drawSel(); if (capturaPendiente()) persistirCaptura();
  }
  await drawEtiqueta(); $("etiqueta").hidden = false; $("etiqueta").scrollIntoView({ block: "start" });
}
async function drawEtiqueta() {
  const r = ETQ; if (!r) return; const e = r.etiqueta;
  if (r.estado === "sin_predio") {
    $("etqIn").innerHTML = `<div class="warnbox"><b>Etiqueta ${esc(e.prefijo)}.${esc(e.codigo)}</b>: ${r.multiples ? "ese código de predio está repetido en la ficha" : "es de un predio que no está en la ficha de este teléfono"}. Lee el código escrito en la placa y elige el predio a mano. No se guardó nada.</div>`; return;
  }
  const aviso = ETQ_AVISO ? `<p class="note" id="etqAviso">${ETQ_AVISO}</p>` : "";
  if (r.estado === "sin_codigo") {
    $("etqIn").innerHTML = `${aviso}<div class="warnbox"><b>${esc(FPResolver.NOMBRE[e.tipo])} ${esc(e.codigo)}</b> no está registrada en la ficha de ${esc(r.predio.nombre)}. Quedó elegido ${esc(r.predio.nombre)}${r.sector ? " · " + esc(r.sector.n) : ""}. Puedes dictar igual; avisa para registrar el código.</div>`; return;
  }
  const rec = r.recurso;
  const hist = r.prueba ? [...(FPResolver.HISTORIA_DEMO[rec.id] || []), ...(DEMO_TOQUES[rec.id] || [])] : await historiaRecurso(rec.id);
  const ult = hist[hist.length - 1];
  $("etqIn").innerHTML = `${r.prueba ? '<div class="warnbox" id="etqDemo"><b>Modo demostración:</b> datos de prueba. Lo que toques aquí no se guarda.</div>' : ""}${aviso}
    <div class="etq-cab"><span class="etq-ico" aria-hidden="true">${FPResolver.ICONO[rec.tipo]}</span><div><b class="etq-cod" id="etqCod">${esc(rec.codigo)}</b> · ${esc(FPResolver.NOMBRE[rec.tipo])}<br><small id="etqLugar">${esc(r.predio.nombre)} · ${esc(r.sector.n)}${rec.desde ? " · desde " + esc(fechaCorta(rec.desde)) : ""}</small></div></div>
    <p class="note" id="etqUlt"><b>Último registro:</b> ${ult ? esc(ult.t) + " · " + esc(ult.f) : "ninguno todavía"}</p>
    ${hist.length > 1 ? `<details class="more"><summary>Historia (${hist.length})</summary><ul class="etq-hist">${hist.slice().reverse().map((h) => `<li>${esc(h.f)} · ${esc(h.t)}</li>`).join("")}</ul></details>` : ""}
    <div class="row">${FPResolver.accionesDe(rec.tipo).map((a) => `<button class="b p" data-etq="${esc(a.id)}">👆 ${esc(a.n)}</button>`).join("")}<button class="b" id="etqDictar">🎙 Dictar sobre ${esc(rec.codigo)}</button></div>`;
}
$("etqIn").onclick = (ev) => {
  const r = ETQ; if (!r || r.estado !== "ok") return;
  if (ev.target.closest("#etqDictar")) {
    const t = $("texto"); if (!t.value.trim()) { t.value = r.recurso.codigo + " · "; t.dispatchEvent(new Event("input", { bubbles: true })); }
    $("h-obs").scrollIntoView({ behavior: "smooth", block: "start" }); return;
  }
  const b = ev.target.closest("[data-etq]"); if (!b) return;
  const acciones = FPResolver.accionesDe(r.recurso.tipo);
  if (r.prueba) {
    const a = acciones.find((x) => x.id === b.dataset.etq); if (!a) return;
    (DEMO_TOQUES[r.recurso.id] = DEMO_TOQUES[r.recurso.id] || []).push({ f: fecha(new Date().toISOString()), t: a.n + " (demostración)" });
    $("etqMsg").innerHTML = `<span class="ok">Registrado en la demostración:</span> ${esc(a.n)} · ${esc(r.recurso.codigo)}. En uso real queda guardado en el teléfono y pasa a la historia del predio.`;
    drawEtiqueta(); return;
  }
  tocar(b.dataset.etq, b, { recurso: r.recurso, predio: r.predio, sector: r.sector, acciones, msg: "etqMsg" });
};
$("etqCerrar").onclick = () => { ETQ = null; $("etiqueta").hidden = true; };

/* ================= guardar: original inmutable + huella + relectura ================= */
let dispositivo = null;
$("guardar").onclick = () => guardarRegistro();
// botón fijo de abajo: lleva la vista al mensaje del guardado (avisos de predio o GPS incluidos) y guarda igual que el de la sección 2
$("guardarBar").onclick = () => { $("msg").scrollIntoView({ behavior: "smooth", block: "center" }); guardarRegistro(); };
async function guardarRegistro() {
  if (state.rec) await detenerDictado();
  await guardandoCaptura;
  const texto = $("texto").value;
  if (!texto.trim() && !state.pend.length) { $("msg").textContent = "Dicta, toma una foto o escribe algo antes de guardar."; return false; }
  $("msg").textContent = "Guardando…"; // de inmediato: el mensaje del guardado anterior no debe seguir a la vista
  if (!(await predioListo("msg", () => guardarRegistro()))) return false;
  $("guardar").disabled = true; $("guardarBar").disabled = true;
  try {
    const sel = selActual();
    // lo capturado antes de elegir predio toma el elegido al guardar solo si no hay otro posible; en un recorrido queda dicho que faltó
    const predios = new Set([sel.predio.id, ...state.pend.map((a) => a.captura?.contexto?.predio?.id).filter(Boolean)]);
    if (predios.size === 1) for (const a of state.pend) if (a.captura && a.captura.contexto && !a.captura.contexto.predio.id) a.captura = { ...a.captura, contexto: sel, contexto_por: "elegido al guardar" };
    // la nota escrita durante un recorrido queda donde se escribió; una nota sola queda en el predio elegido al guardar
    const nota = state.pend.length && !state.recibido && state.nota && state.nota.contexto.predio.id ? state.nota : null;
    const usoVarios = esVarios({ contexto: nota ? nota.contexto : texto.trim() ? sel : null }) || state.pend.some((a) => esVarios(a.captura));
    const alc = alcanceListo(state.alcance), conAlcance = usoVarios || (state.predio === VARIOS.id && alc.tipo !== "sin_asignar");
    const archivos = [], blobs = [];
    for (const a of state.pend) {
      const f = a.file, h = await sha(f);
      archivos.push({ sha256: h, tipo: a.kind, mime: f.type || "", nombre: f.name || "", bytes: f.size, ...(a.duracion_s ? { duracion_s: a.duracion_s } : {}), ...(a.grabado_en_app ? { grabado_en_app: true } : {}), ...(a.captura ? { captura: a.captura } : {}) });
      blobs.push({ sha256: h, blob: new Blob([f], { type: f.type || "" }), bytes: f.size, mime: f.type || "", creado: new Date().toISOString() });
    }
    const ahora = new Date().toISOString(), id = uid(); const g = texto.trim() ? gpsAhora() : null;
    // GPS por archivo (archivos[i].captura) y por nota escrita (texto_captura); ya no hay un GPS único del registro
    const reg = {
      esquema: "fitopulso-captura/registro-v1", extension: "contexto-por-archivo-v2", id, rev: 1, creado: ahora, modificado: ahora, dispositivo,
      predio: sel.predio, sector: sel.sector, ubicacion: null,
      ...(FICHA ? { ficha: { sha256: FICHA.sha256, generada: FICHA.generada || null } } : {}),
      captura: { gps: "por archivo", texto_en_vivo: state.pend.filter((a) => a.texto_en_vivo).map((a) => a.texto_en_vivo), app: VERSION, ...avisoAnotado() },
      original: { texto, sha256_texto: await shaTxt(texto), archivos,
        ...(state.recibido ? { recibido: { ...state.recibido, incorporado_en: ahora } } : {}),
        ...(g && state.recibido ? { texto_captura: { origen: "consulta_recibida", canal: state.recibido.canal, importado: true, incorporado_en: ahora, contexto: sel, gps: null, gps_estado: "consulta recibida: no se le asigna el GPS de este momento" } }
          : nota ? { texto_captura: { origen: "nota_escrita", ...nota } }
          : g ? { texto_captura: { origen: "nota_escrita", capturado_en: ahora, contexto: sel, gps: g.pos, gps_estado: g.estado } } : {}) },
      ...(conAlcance ? { alcances: [{ creado: ahora, ...alc, autor: "asesor (este teléfono)", al_capturar: true }] } : {}),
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
    await limpiar();
    $("msg").innerHTML = `<span class="ok">Guardado y verificado en el teléfono</span> · ${archivos.length} archivo(s) · ${resumenGps(reg)}. ${reg.original.recibido ? "Consulta guardada; anota la respuesta en «Registros». " : ""}${variosLugares(reg) ? `Un solo registro con sus lugares: <b>${esc(lugarTxt(reg))}</b>. ` : ""}${reg.alcances ? `Alcance: <b>${esc(alcanceTxt(reg.alcances[0]))}</b>; puedes cambiarlo después en «Registros».` : reg.original.recibido ? "" : reg.lecturas?.length || baseTexto(reg).trim() ? "Borrador listo en «Registros»." : "Transcribe el audio para tener borrador."}`;
    render(); return true;
  } catch (e) { $("msg").innerHTML = `<span class="err">No se pudo guardar: ${esc(e.message || e)}. Lo capturado sigue en pantalla y guardado como captura en curso.</span>`; return false; }
  finally { $("guardar").disabled = false; $("guardarBar").disabled = false; }
}

function resumenGps(r) {
  const cs = [...r.original.archivos.map((a) => a.captura), r.original.texto_captura, r.original.evento].filter(Boolean);
  if (!cs.length) return r.ubicacion ? "GPS del registro" : "sin GPS";
  const con = cs.filter((c) => c.gps).length, imp = cs.filter((c) => c.importado).length, sin = cs.length - con - imp;
  return [con ? `${con} con GPS` : "", sin ? `<span style="color:var(--soil)">${sin} sin GPS</span>` : "", imp ? `${imp} importado(s) sin GPS de incorporación` : ""].filter(Boolean).join(" · ");
}
/* ================= borrador por reglas (sin conexión) =================
   Fuentes de un registro: la nota escrita y, por cada audio, su transcripción más reciente. Todas entran al borrador. */
function fuentes(r) {
  const out = [];
  if (r.original.texto.trim()) out.push({ id: "nota", tipo: "nota", etiqueta: "nota escrita", texto: r.original.texto, sha256: r.original.sha256_texto });
  const audios = r.original.archivos.filter((a) => a.tipo === "audio");
  audios.forEach((a, i) => {
    const ts = r.transcripciones.filter((t) => t.audio_sha256 === a.sha256 || (!t.audio_sha256 && i === 0));
    const t = ts[ts.length - 1];
    if (t) out.push({ id: a.sha256, tipo: "audio", etiqueta: "audio " + (i + 1) + (audios.length > 1 ? " de " + audios.length : ""), texto: t.texto, sha256: t.sha256, motor: t.motor });
  });
  return out;
}
const audiosSinTexto = (r) => { const con = new Set(fuentes(r).map((f) => f.id)); return r.original.archivos.filter((a) => a.tipo === "audio" && !con.has(a.sha256)).length; };
const baseTexto = (r) => fuentes(r).map((f) => f.texto.trim()).join(" · ");
const firma = (fs) => fs.map((f) => f.sha256).join("+");
async function generarLectura(id) {
  const r = await getReg(id); const fs = fuentes(r);
  if (!fs.length) return r; // solo audio sin texto: no se inventa borrador
  if (!generaBorrador(r)) return r; // consulta recibida, general, varios o sin asignar: se guarda y se consulta, no se convierte en labores
  const al = alcanceDe(r), s1 = al && al.lugares[0].sectores.length === 1 ? al.lugares[0].sectores[0] : null;
  const lec = FPReglas.validar(fs, FPReglas.leer(fs, al ? (s1 ? s1.n : TODO.n) : variosLugares(r) ? TODO.n : r.sector.n, al || variosLugares(r) ? "" : r.sector.d));
  const sin = audiosSinTexto(r); if (sin) lec.dudas_generales.push(`${sin} audio(s) sin transcribir: su contenido no está en este borrador.`);
  return agregarCapa(id, "lecturas", { ...lec, motor: "reglas-v2 tomate (en el teléfono)", base: { firma: firma(fs), fuentes: fs.map((f) => ({ id: f.id, sha256: f.sha256, etiqueta: f.etiqueta })) }, creado: new Date().toISOString() });
}

/* ================= lista ================= */
function estado(r) {
  if (r.original.evento) return (r.anulaciones || []).length ? ["Toque anulado", "st0"] : ["Toque registrado", "st2"];
  if (r.revisiones.length) return ["Revisado por el asesor", "st2"];
  const sin = audiosSinTexto(r);
  if (esContinuacion(r) && !sin) return ["Unido a su consulta", "st2"];
  if (r.original.recibido && !sin) return !FPConsultas.deRegistro(r).abierta ? ["Consulta cerrada", "st2"] : respondida(r) ? ["Consulta respondida", "st2"] : ["Consulta sin responder", "st0"];
  if (r.lecturas.length && generaBorrador(r)) return [sin ? `Borrador parcial · ${sin} audio(s) sin transcribir` : "Borrador para revisar", "st1"];
  if (sin) return [`Falta transcribir ${sin} audio(s)`, "st0"];
  return ["Guardado", "st0"];
}
const respaldado = (r) => (r.sync?.paquete?.rev || 0) >= r.rev || (r.sync?.servidor?.rev || 0) >= r.rev || (r.sync?.transito?.estado === "en_pc" && (r.sync.transito.rev || 0) >= r.rev);
const enCamino = (r) => !respaldado(r) && (r.sync?.transito?.rev || 0) >= r.rev;
async function render() {
  let regs = []; try { regs = await allRegs(); } catch (e) { return; }
  regs.sort((a, b) => b.creado.localeCompare(a.creado)); FPConsultas.indexar(regs);
  const sinResp = regs.filter((r) => !respaldado(r)).length;
  const hoy = diaLocal(), deHoy = regs.filter((r) => diaLocal(r.creado) === hoy), antes = regs.filter((r) => diaLocal(r.creado) !== hoy);
  $("resumen").textContent = deHoy.length ? `Jornada de hoy: ${deHoy.length} registro(s).` : regs.length ? "Jornada de hoy: todavía sin registros." : "Aún no hay registros en este teléfono.";
  const porAsignar = regs.filter((r) => alcanceDe(r)?.tipo === "sin_asignar").length;
  if (porAsignar) $("resumen").textContent += ` ${porAsignar} registro(s) sin asignar: ábrelos para clasificarlos cuando quieras.`;
  const porResponder = regs.filter((r) => r.original.recibido && !esContinuacion(r) && !respondida(r)).length;
  if (porResponder) $("resumen").textContent += ` ${porResponder} consulta(s) sin responder.`;
  $("respEstado").innerHTML = !regs.length ? "Nada que respaldar todavía." : sinResp ? `<b style="color:var(--soil)">${sinResp} registro(s) solo existen en este teléfono.</b> Crea un paquete o sincroniza cuando tengas señal.` : '<span class="ok">Todos los registros tienen respaldo fuera del teléfono.</span>';
  $("respaldarAhora").textContent = sinResp ? `Respaldar ${sinResp} pendiente(s)` : "Respaldar";
  mostrarTransito(regs); if (regs.some((r) => (r.sync?.transito?.rev || 0) < r.rev)) programarAutoRespaldo();
  $("lista").innerHTML = deHoy.map(tarjeta).join("");
  $("historial").hidden = !antes.length;
  $("histSum").textContent = `Jornadas anteriores (${antes.length} registro(s) en ${new Set(antes.map((r) => diaLocal(r.creado))).size} día(s))`;
  // el historial se dibuja solo cuando se abre: la pantalla de la jornada queda limpia y liviana
  historialPendiente = antes; if ($("historial").open) dibujarHistorial();
  storageInfo();
}
let historialPendiente = [];
function dibujarHistorial() {
  let dia = "";
  $("listaHist").innerHTML = historialPendiente.map((r) => { const d = diaLocal(r.creado); const cab = d !== dia ? `<h3 class="dia">${esc(new Date(r.creado).toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "long" }))}</h3>` : ""; dia = d; return cab + tarjeta(r); }).join("");
}
$("historial").addEventListener("toggle", () => { if ($("historial").open) dibujarHistorial(); else $("listaHist").innerHTML = ""; });
$("listaHist").onclick = (e) => { const b = e.target.closest("[data-open]"); if (b) openReg(b.dataset.open); };
function tarjeta(r) {
  {
    const [t, c] = estado(r); const a = r.original.archivos; const nA = a.filter((x) => x.tipo === "audio").length, nF = a.length - nA;
    const txt = r.original.evento ? "👆 " + r.original.evento.accion + " · " + new Date(r.original.evento.capturado_en).toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" }) : baseTexto(r) || "(solo audio, sin texto)";
    return `<article class="rec"><h3><span>${esc(lugarTxt(r))}</span><span class="st ${c}">${t}</span></h3>
      <div class="note">${fecha(r.creado)} · ${nA} audio · ${nF} foto(s) · ${resumenGps(r)} · ${respaldado(r) ? "respaldado" : enCamino(r) ? "cifrado, en camino al PC" : "<b>sin respaldo</b>"}</div>
      ${r.original.recibido ? `<div class="labor">${esc(recibidoTxt(r))}</div>` : ""}<div class="q">${esc(txt.slice(0, 140))}${txt.length > 140 ? "…" : ""}</div>
      <div class="row"><button class="b" data-open="${r.id}">${r.original.evento ? "Ver toque" : r.lecturas.length && generaBorrador(r) ? "Revisar borrador" : "Ver original"}</button></div></article>`;
  }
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
async function openReg(id, suelto) {
  const r = await getReg(id); if (!r) return; const todos = await allRegs(); FPConsultas.indexar(todos);
  const madre = !suelto && r.original.recibido && FPFlujo.continuaDe(r); if (madre && todos.some((x) => x.id === madre)) return openReg(madre); // la contestación se ve dentro de su consulta
  const urls = []; let fotos = "", audios = "";
  const auds = r.original.archivos.filter((a) => a.tipo === "audio");
  for (const a of r.original.archivos) {
    const b = await getOrig(a.sha256); if (!b) { fotos += `<div class="err">Falta el archivo ${a.sha256.slice(0, 10)}…</div>`; continue; }
    const u = URL.createObjectURL(b.blob); urls.push(u);
    if (a.tipo === "foto") { fotos += `<figure><img src="${u}" alt="Foto original"><figcaption class="mono">${a.sha256.slice(0, 10)}… ${fmtB(a.bytes)} · ${ctxTxt(a.captura)}</figcaption></figure>`; continue; }
    const n = auds.indexOf(a) + 1; const ts = r.transcripciones.filter((t) => t.audio_sha256 === a.sha256 || (!t.audio_sha256 && n === 1)); const ult = ts[ts.length - 1];
    audios += `<div class="item"><b>Audio ${n}${auds.length > 1 ? " de " + auds.length : ""}</b><audio controls src="${u}"></audio>
      <div class="mono">${a.duracion_s ? mmss(a.duracion_s) + " · " : ""}${a.sha256.slice(0, 10)}… ${fmtB(a.bytes)} · ${ctxTxt(a.captura)}</div>
      ${ts.map((t) => `<div class="capa"><span class="note">${esc(t.motor)}:</span><br>${esc(t.texto)}</div>`).join("") || '<div class="warn">Sin transcribir: no entra al borrador.</div>'}
      <details class="more"${ult ? "" : " open"}><summary>${ult ? "Corregir transcripción" : "Escribir lo que dice el audio"}</summary><textarea data-transc="${a.sha256}">${esc(ult ? ult.texto : "")}</textarea><button class="b" data-gtransc="${a.sha256}">Guardar como capa nueva</button></details></div>`;
  }
  const lec = r.lecturas.length && (generaBorrador(r) || r.revisiones.length) ? r.lecturas[r.lecturas.length - 1] : null;
  const cur = r.revisiones.length ? r.revisiones[r.revisiones.length - 1] : lec;
  const items = cur ? cur.items : []; const pr = PREDIOS.find((p) => p.id === r.predio.id); const sectores = pr ? sectoresDe(pr) : [r.sector]; // registros antiguos (otra ficha o demostración) se abren igual
  const cap = r.captura || {}; const vivo = (cap.texto_en_vivo || []).map((v) => v.estado === "ok" ? "ok" : v.estado === "apagado" ? "apagado" : srTexto(v.error));
  const dudasG = lec ? (lec.dudas_generales || (lec.sector_distinto ? [`El dictado menciona ${lec.sector_mencionado}, pero se guardó en ${r.sector.n}.`] : [])) : [];
  const consulta = r.original.recibido ? FPConsultas.deRegistro(r) : null;
  $("dlgIn").innerHTML = `<div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><h2>${alcanceDe(r) || variosLugares(r) ? esc(lugarTxt(r)) : `${esc(r.sector.n)} · ${esc(r.predio.nombre)}`}</h2><button class="b" id="cerrar">Cerrar</button></div>
    <div class="note">${fecha(r.creado)} · ${estado(r)[0]} · ${r.ubicacion ? `GPS del registro ${r.ubicacion.lat}, ${r.ubicacion.lon} (±${r.ubicacion.precision_m} m)` : resumenGps(r)}${vivo.length ? " · texto en vivo: " + esc([...new Set(vivo)].join("; ")) : ""}</div>
    ${consulta && !esContinuacion(r) ? '<div id="flujo" class="flujo"></div>' : ""}
    <h3 style="margin:0">Original (no se modifica)</h3>
    ${r.original.evento ? `<div class="orig">👆 ${esc(r.original.evento.accion)} · ${fecha(r.original.evento.capturado_en)} · ${ctxTxt(r.original.evento)}</div>${(r.anulaciones || []).length ? `<div class="warn">Anulado el ${fecha(r.anulaciones[0].creado)}: ${esc(r.anulaciones[0].motivo)}. El toque original se conserva.</div>` : `<button class="b" id="anularToque">Anular este toque (fue por error)</button>`}` : ""}
    ${r.original.texto.trim() ? `<div class="note">${r.original.recibido ? esc(recibidoTxt(r)) : "Nota escrita"}</div><div class="orig">${esc(r.original.texto)}</div>` : ""}
    ${fotos ? `<div class="att">${fotos}</div>` : ""}
    ${audios}
    ${r.original.evento ? "" : `<details class="more" id="alcBox"${alcanceDe(r)?.tipo === "sin_asignar" && !consulta ? " open" : ""}><summary>¿A qué corresponde? ${esc(lugarTxt(r))}</summary><div id="alcEd"></div><button class="b" id="gAlc">Guardar asociación</button><p class="note">Se anota sobre este mismo registro: no se copia ni cambia el original.${(r.alcances || []).length > 1 ? ` Asociaciones anteriores: ${esc(r.alcances.slice(0, -1).map(alcanceTxt).join("; "))}.` : ""}</p></details>`}
    ${r.original.evento || esContinuacion(r) ? "" : `<details class="more" id="segBox"><summary>${r.original.recibido ? "Historia y otras anotaciones (opcional)" : "Respuesta y seguimiento"}${(r.seguimientos || []).length ? ` (${r.seguimientos.length})` : ""}</summary>
      ${consulta ? `<p class="note"><b>${!consulta.abierta ? "Consulta cerrada." : consulta.tranquila ? "Respondida, sin pendientes." : "Falta: " + esc(consulta.falta.join(" · "))}</b> El mensaje es lo que informó otra persona: queda como declarado mientras no lo compruebes.</p>` : ""}
      ${(r.seguimientos || []).map((x) => `<div class="capa"><span class="note">${esc(r.original.recibido ? FPConsultas.NOMBRE[x.tipo] || x.tipo : nombreDe(SEGUIM, x.tipo))} · ${fecha(x.creado)}${x.muestra ? " · " + esc(nombreDe(FPConsultas.MUESTRAS, x.muestra)) : ""}${x.para ? " · para el " + esc(x.para) : ""}</span><br>${esc(x.texto)}${x.tipo === "compromiso" ? ((r.seguimientos || []).some((y) => y.tipo === "cumplido" && y.de === x.creado) ? '<br><span class="ok">Cumplido</span>' : `<br><button class="b" data-cumplido="${esc(x.creado)}">Marcar cumplido</button>`) : ""}</div>`).join("")}
      <select id="segTipo" aria-label="Tipo de anotación">${r.original.recibido ? FPConsultas.opciones(respondida(r) ? "seguimiento" : "respuesta") : SEGUIM.map(([v, n]) => `<option value="${v}"${v === "seguimiento" ? " selected" : ""}>${n}</option>`).join("")}</select>
      ${r.original.recibido ? `<select id="segMuestra" aria-label="Qué se muestreó" hidden>${FPConsultas.MUESTRAS.map(([v, n]) => `<option value="${v}">${n}</option>`).join("")}</select><label id="segParaL" class="note" hidden>Para cuándo (opcional) <input type="date" id="segPara"></label>` : ""}
      <textarea id="segTxt" aria-label="Texto de la respuesta o seguimiento" placeholder="Escribe o pega aquí"></textarea><button class="b" id="gSeg">Agregar a este registro</button>
      ${r.original.recibido ? '<details class="more" id="vinBox"><summary>Vincular antecedentes, análisis, visitas o recomendaciones</summary><div id="vinIn"><p class="note">Buscando registros del predio…</p></div></details>' : ""}</details>`}
    <div class="mono">huella nota ${r.original.sha256_texto.slice(0, 16)}… · ${r.original.archivos.length} archivo(s)</div>
    ${lec ? `<h3 style="margin:0">Borrador (${r.revisiones.length ? "revisión " + r.revisiones.length + " del asesor" : "lectura " + esc(lec.motor)})</h3>
    ${dudasG.map((d) => `<div class="warn">${esc(d)}</div>`).join("")}
    <label for="secConf">Sector confirmado</label><select id="secConf">${sectores.map((s) => `<option ${s.n === (cur.sector_confirmado || (variosLugares(r) ? TODO.n : r.sector.n)) ? "selected" : ""}>${esc(s.n)}</option>`).join("")}</select>
    <p class="note">${esc(lec.resumen || "")}</p>
    <div id="items" style="display:flex;flex-direction:column;gap:8px">${items.map((it, i) => itemHTML(it, i)).join("")}</div>
    <div class="row"><button class="b" id="addIt">Agregar ítem</button><button class="b p" id="gRev">Guardar revisión</button></div>` : r.original.evento ? "" : r.original.recibido ? "" : !conPredioUnico(r) ? '<p class="note">Registro general, de varios predios o sin asignar: se conserva tal cual y no genera labores ni recomendaciones.</p>' : `<p class="note">Sin texto todavía: escucha el audio y escribe lo que dice, o transcríbelo con Whisper en el PC desde el paquete de respaldo.</p>`}
    <div id="dmsg" class="note" role="status"></div>`;
  const dlg = $("dlg"); dlg.showModal();
  const close = () => { dlg.close(); urls.forEach(URL.revokeObjectURL); };
  $("cerrar").onclick = close;
  const anotar = async (capa, msj) => { await agregarCapa(r.id, "seguimientos", { creado: new Date().toISOString(), ...capa, sha256: await shaTxt(capa.texto), autor: "asesor (este teléfono)" }); close(); render(); await openReg(r.id); if ($("segBox")) $("segBox").open = true; $("dmsg").innerHTML = `<span class="ok">${msj || "Agregado."}</span> El original no cambió.`; document.dispatchEvent(new CustomEvent("fp:consulta")); };
  if ($("gSeg")) $("gSeg").onclick = async () => {
    const t = $("segTxt").value.trim(), tipo = $("segTipo").value; if (!t) { $("dmsg").textContent = "Escribe o pega el texto primero."; return; }
    await anotar({ tipo, texto: t, ...(tipo === "muestra" ? { muestra: $("segMuestra").value } : {}), ...(tipo === "compromiso" && $("segPara").value ? { para: $("segPara").value } : {}) });
  };
  if ($("segMuestra")) $("segTipo").onchange = () => { $("segMuestra").hidden = $("segTipo").value !== "muestra"; $("segParaL").hidden = $("segTipo").value !== "compromiso"; };
  for (const b of $("dlgIn").querySelectorAll("[data-cumplido]")) b.onclick = () => anotar({ tipo: "cumplido", texto: "Compromiso cumplido", de: b.dataset.cumplido }, "Compromiso cumplido.");
  if ($("vinBox")) $("vinBox").ontoggle = async () => { if ($("vinBox").open) await dibujarVinculos(r, anotar); };
  if ($("flujo")) dibujarFlujo(r, consulta, todos, async () => { close(); render(); await openReg(r.id); });
  if ($("alcEd")) {
    const s0 = sectores.find((s) => s.id === r.sector.id && s.id !== TODO.id); // un registro normal parte mostrando su predio y sector
    let nuevo = null;
    const recorrido = lugaresDe(r).map((g) => [g, PREDIOS.find((p) => p.id === g.id && p !== OTRO)]).filter((x) => x[1]) // un recorrido parte con todos sus lugares
      .map(([g, p]) => ({ id: p.id, nombre: p.nombre, org_id: p.org_id || null, sectores: g.todo ? [] : p.sectores.filter((s) => g.sectores.has(s.id)).map((s) => ({ id: s.id, n: s.n })) }));
    editorAlcance($("alcEd"), alcanceDe(r) || (variosLugares(r) && recorrido.length ? { tipo: "lugares", lugares: recorrido } : null) || (pr && pr !== OTRO ? { tipo: "lugares", lugares: [{ id: pr.id, nombre: pr.nombre, org_id: pr.org_id || null, sectores: s0 ? [{ id: s0.id, n: s0.n }] : [] }] } : null), (a) => { nuevo = a; });
    $("gAlc").onclick = async () => {
      if (!nuevo) { $("dmsg").textContent = "No cambiaste la asociación."; return; }
      await agregarCapa(r.id, "alcances", { creado: new Date().toISOString(), ...nuevo, autor: "asesor (este teléfono)" });
      const n = await getReg(r.id), fs = fuentes(n), l = n.lecturas[n.lecturas.length - 1];
      if (fs.length && (!l || l.base?.firma !== firma(fs))) await generarLectura(r.id);
      close(); render(); await openReg(r.id); $("dmsg").innerHTML = `<span class="ok">Asociado a: ${esc(alcanceTxt(nuevo))}.</span> El original no cambió.`;
    };
  }
  if ($("anularToque")) $("anularToque").onclick = async () => { await anularToque(r.id); close(); render(); openReg(r.id); };
  $("dlgIn").querySelectorAll("[data-gtransc]").forEach((b) => b.onclick = async () => {
    const h = b.dataset.gtransc; const t = $("dlgIn").querySelector(`[data-transc="${h}"]`).value.trim(); if (!t) return;
    await agregarCapa(r.id, "transcripciones", { texto: t, sha256: await shaTxt(t), motor: "transcripción manual del asesor", audio_sha256: h, creado: new Date().toISOString() });
    await generarLectura(r.id); close(); render(); openReg(r.id);
  });
  if ($("addIt")) $("addIt").onclick = () => { const d = document.createElement("div"); d.innerHTML = itemHTML({ categoria: "observación", texto: "", frase_origen: "", duda: false }, $("items").children.length); $("items").appendChild(d.firstElementChild); };
  if ($("gRev")) $("gRev").onclick = async () => {
    const its = [...$("items").querySelectorAll(".item[data-frase]")].filter((el) => !el.querySelector("[data-f=borrar]").checked)
      .map((el) => ({ categoria: el.querySelector("[data-f=categoria]").value, texto: el.querySelector("[data-f=texto]").value, labor: el.querySelector("[data-f=labor]").value || null, frase_origen: el.dataset.frase || "", fuente: el.dataset.fuente || null, temas: JSON.parse(el.dataset.temas || "[]") }));
    const nr = await agregarCapa(r.id, "revisiones", { creado: new Date().toISOString(), sector_confirmado: $("secConf").value, items: its, autor: "asesor (este teléfono)" });
    $("dmsg").innerHTML = `<span class="ok">Revisión ${nr.revisiones.length} guardada. El original y la lectura automática se conservan.</span>`; render();
  };
}
/* Vincular: se elige entre lo que la ficha sabe del predio (también sin señal, si ya se consultó) y las visitas de este teléfono.
   Queda como una capa más con el identificador de cada registro: no se copia ni se cambia ninguno. */
async function dibujarVinculos(r, anotar) {
  const c = FPConsultas.deRegistro(r), ya = new Set((r.seguimientos || []).flatMap((s) => (s.vinculos || []).map((v) => v.id)));
  if (!c.predios.length || c.predios.includes("varios")) { $("vinIn").innerHTML = '<p class="note">Primero asocia la consulta a un predio.</p>'; return; }
  const locales = (await allRegs()).filter((x) => x.id !== r.id && !x.original.recibido && !x.original.evento && FPConsultas.deRegistro({ ...x, original: { ...x.original, recibido: {} } }).predios.some((p) => c.predios.includes(p)))
    .map((x) => ({ id: "cap:" + x.id, en: x.creado, grupo: "visita", clase: "observación directa", lugar: lugarTxt(x), texto: baseTexto(x) || "(audio o foto sin texto)" }));
  let base = [], falla = ""; try { base = window.__central ? await window.__central.vinculables(c.predios) : []; } catch (e) { falla = e.message || String(e); }
  const enTel = new Set(locales.map((x) => x.id)), lista = [...locales, ...base.filter((x) => !enTel.has(x.id.split(":").slice(0, 2).join(":")))].filter((x) => !ya.has(x.id) && !x.id.startsWith("cap:" + r.id)).sort((a, b) => String(b.en).localeCompare(String(a.en))).slice(0, 80);
  if (!$("vinIn")) return;
  $("vinIn").innerHTML = (falla ? `<p class="note">La ficha no está disponible (${esc(falla)}). Se muestran solo los registros de este teléfono.</p>` : "") + (lista.length ? `<div class="lista vin">${lista.map((x, i) => `<label class="chk"><input type="checkbox" data-v="${i}"> <span><b>${esc(FPConsultas.GRUPOS[x.grupo] || x.grupo)}</b> · ${esc(String(x.en).slice(0, 10))} · ${esc(x.lugar)}<br>${esc(x.texto.slice(0, 140))}</span></label>`).join("")}</div><button class="b" id="gVin">Vincular lo marcado</button>` : '<p class="note">No hay otros registros de este predio.</p>');
  if ($("gVin")) $("gVin").onclick = async () => {
    const v = [...$("vinIn").querySelectorAll("input:checked")].map((x) => lista[+x.dataset.v]).map((x) => ({ id: x.id, en: x.en, grupo: x.grupo, clase: x.clase, lugar: x.lugar, texto: x.texto.slice(0, 200) }));
    if (!v.length) { $("dmsg").textContent = "Marca al menos un registro."; return; }
    await anotar({ tipo: "vinculo", texto: v.map((x) => `${FPConsultas.GRUPOS[x.grupo] || x.grupo} ${String(x.en).slice(0, 10)} ${x.lugar}`).join("; "), vinculos: v }, `${v.length} registro(s) vinculado(s).`);
  };
}
function itemHTML(it, i) {
  return `<div class="item${it.duda ? " duda" : ""}" data-frase="${esc(it.frase_origen)}" data-fuente="${esc(it.fuente || "")}" data-temas="${esc(JSON.stringify(it.temas || []))}">
    ${it.duda ? `<div class="warn">Duda: ${esc(it.motivo_duda || "revisar")}</div>` : ""}
    ${(it.alertas || []).map((a) => `<div class="warn">Alerta: ${esc(a)}</div>`).join("")}
    ${(it.temas || []).length || it.fuente_etiqueta ? `<div class="labor">${esc((it.temas || []).join(" · "))}${it.fuente_etiqueta ? ` <span class="note">(${esc(it.fuente_etiqueta)})</span>` : ""}</div>` : ""}
    <select data-f="categoria" aria-label="Categoría ${i + 1}">${CATS.map((c) => `<option ${c === it.categoria ? "selected" : ""}>${c}</option>`).join("")}</select>
    <input type="text" data-f="texto" aria-label="Texto ${i + 1}" value="${esc(it.texto)}">
    <select data-f="labor" aria-label="Labor ${i + 1}"><option value="">(sin labor)</option>${LABORES.map(([l]) => `<option ${l === it.labor ? "selected" : ""}>${l}</option>`).join("")}</select>
    ${it.frase_origen ? `<div class="q">«${esc(it.frase_origen)}»</div>` : ""}
    <label class="chk"><input type="checkbox" data-f="borrar"> quitar este ítem</label></div>`;
}

/* ================= paquete de respaldo (.zip) ================= */
async function crearPaquete(sel) {
  const regs = sel || await allRegs(); if (!regs.length) throw new Error("no hay registros");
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
  const manifiesto = { formato: "fitopulso-paquete-v1", app: "FitoPulso Captura " + VERSION, creado: new Date().toISOString(), dispositivo, registros: regs.map((r) => ({ id: r.id, rev: r.rev })), originales: [...vistos], datos: FICHA ? "captura con ficha de predios reales" : "demostración (predios sintéticos)", ...(FICHA ? { ficha: { sha256: FICHA.sha256, generada: FICHA.generada || null } } : {}) };
  files.unshift({ name: "manifiesto.json", data: enc.encode(JSON.stringify(manifiesto, null, 1)) });
  files.push({ name: "diagnostico.txt", data: enc.encode(await textoDiagnostico()) });
  let sums = ""; for (const f of files) sums += (await sha(f.data)) + "  " + f.name + "\n";
  files.push({ name: "SHA256SUMS", data: enc.encode(sums) });
  files.push({ name: "LEEME.txt", data: enc.encode("Paquete de respaldo de FitoPulso Captura.\nVerificar en Linux/Mac: sha256sum -c SHA256SUMS\nVerificar en Windows (PowerShell): Get-FileHash -Algorithm SHA256 <archivo>\nCada original se llama como su huella SHA-256.\nPara recuperar: abrir la app → Respaldo y recuperación → Recuperar desde paquete.\n") });
  const zip = FPZip.crearZip(files);
  // segundos, equipo y huella: dos envíos del mismo minuto (o de dos equipos) nunca comparten nombre en la carpeta del PC
  const nombre = `fitopulso-respaldo-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "")}-${dispositivo}-${(await sha(zip)).slice(0, 8)}.zip`;
  return { zip, nombre, regs, nOrig: vistos.size };
}
/* Estado del teléfono que acompaña a cada paquete (el diagnóstico completo, si se ejecutó, más el estado actual). */
async function textoDiagnostico() {
  const d = await getAj("diagnostico", null); let per = "?", est = {};
  try { per = navigator.storage.persisted ? await navigator.storage.persisted() : "?"; est = await navigator.storage.estimate(); } catch (e) {}
  const l = [`FitoPulso Captura ${VERSION} · estado al crear el paquete ${new Date().toISOString()}`,
    `Navegador: ${navigator.userAgent}`,
    `Abierta como app instalada: ${matchMedia("(display-mode: standalone)").matches ? "sí" : "no (pestaña de Chrome)"}`,
    `Service worker activo: ${navigator.serviceWorker?.controller ? "sí" : "no"} · Conexión: ${enLinea ? "sí" : "no"}`,
    `Almacenamiento persistente: ${per} · usado ${fmtB(est.usage || 0)} de ${fmtB(est.quota || 0)}`,
    `Reconocimiento de voz: ${SR ? "existe" : "no existe"} · Opción texto en vivo: ${$("optVivo").checked ? "encendida" : "apagada"} · Opción GPS: ${$("optGps").checked ? "encendida" : "apagada"}`, ""];
  l.push(d ? `Último diagnóstico completo (${d.fecha}):\n${d.texto}` : "Diagnóstico completo: no se ha ejecutado en este teléfono (Diagnóstico → Probar micrófono, cámara y almacenamiento).");
  return l.join("\n") + "\n";
}
/* Antes de respaldar: si hay una captura sin convertir en registro, se ofrece guardarla para que entre al paquete. */
function preguntarCapturaPendiente() {
  return new Promise((ok) => {
    if (!capturaPendiente()) return ok("seguir");
    $("dlgIn").innerHTML = `<h2>Hay una captura sin guardar</h2><p>${state.pend.length} archivo(s)${$("texto").value.trim() ? " y una nota" : ""} todavía no son un registro, así que no entrarían al respaldo. Están a salvo en el teléfono.</p>
      <div class="row"><button class="b p" id="cpGuardar">Guardar y respaldar</button><button class="b" id="cpSin">Respaldar sin ella</button><button class="b" id="cpNo">Cancelar</button></div>`;
    $("dlg").showModal();
    $("cpGuardar").onclick = () => { $("dlg").close(); ok("guardar"); }; $("cpSin").onclick = () => { $("dlg").close(); ok("seguir"); }; $("cpNo").onclick = () => { $("dlg").close(); ok("cancelar"); };
  });
}
async function exportar() {
  const dec = await preguntarCapturaPendiente();
  if (dec === "cancelar") return;
  if (dec === "guardar" && !(await guardarRegistro())) { $("respMsg").innerHTML = '<span class="err">No se pudo guardar la captura; no se creó el paquete.</span>'; return; }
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
$("respaldarAhora").onclick = async () => {
  const url = await getAj("servidor", "");
  if (!(url && await net())) return exportar();
  const dec = await preguntarCapturaPendiente(); if (dec === "cancelar") return;
  if (dec === "guardar" && !(await guardarRegistro())) return;
  $("srvMsg").textContent = ""; await sincronizar(url);
};

/* ================= respaldo automático cifrado (NG-RES-2) =================
   Con el teléfono vinculado (enlace #vincular=… una sola vez), los registros nuevos o cambiados se empaquetan solos,
   se verifican, se CIFRAN aquí con el certificado público de respaldos y se suben al tránsito cuando hay internet.
   Nada sale sin cifrar. El PC del Director los baja, verifica y descifra; solo entonces se borran del tránsito.
   Si no hay señal quedan en cola dentro del teléfono y se reintenta solo. */
const LLAVE_T = "transito-llave", COLA_T = "transito-cola";
let autoT = null, autoCorriendo = false, ultimoEstadoT = 0;
function programarAutoRespaldo(ms = 20000) { clearTimeout(autoT); autoT = setTimeout(autoRespaldo, ms); }
async function autoRespaldo() {
  if (!idb || autoCorriendo || !window.FPTransito) return;
  const llave = await getAj(LLAVE_T, ""); if (!llave) return;
  if (capturaPendiente() || state.rec) return programarAutoRespaldo(60000); // no interrumpir una captura
  autoCorriendo = true;
  try {
    let cola = await getAj(COLA_T, []);
    const enCola = new Set(cola.flatMap((e) => e.regs.map((x) => x.id + ":" + x.rev)));
    const nuevos = (await allRegs()).filter((r) => (r.sync?.transito?.rev || 0) < r.rev && !enCola.has(r.id + ":" + r.rev));
    if (nuevos.length) {
      const { zip, nombre } = await crearPaquete(nuevos);
      const v = await revisarPaquete(zip); if (v.errores.length) throw new Error("el paquete no pasó su verificación: " + v.errores[0]);
      const env = await FPTransito.preparar(new Uint8Array(await zip.arrayBuffer()), nombre.replace("respaldo", "auto"));
      env.regs = nuevos.map((r) => ({ id: r.id, rev: r.rev }));
      cola.push(env); await setAj(COLA_T, cola);
      for (const r of nuevos) { const x = await getReg(r.id); x.sync = x.sync || {}; x.sync.transito = { rev: r.rev, grupo: env.grupo, ts: env.creado, estado: "en_cola" }; await putReg(x); }
    }
    if (cola.length && await net()) {
      for (const env of [...cola]) {
        await FPTransito.subir(llave, env);
        for (const x of env.regs) { const r = await getReg(x.id); if (r?.sync?.transito?.grupo === env.grupo) { r.sync.transito.estado = "en_transito"; await putReg(r); } }
        cola = cola.filter((e) => e.grupo !== env.grupo); await setAj(COLA_T, cola);
      }
      await setAj("transito-ultimo", { ts: new Date().toISOString(), ok: true });
    }
    if (enLinea && Date.now() - ultimoEstadoT > 120000) { ultimoEstadoT = Date.now(); await revisarLlegadaPC(llave); }
  } catch (e) { await setAj("transito-ultimo", { ts: new Date().toISOString(), ok: false, error: String(e.message || e) }); }
  finally { autoCorriendo = false; }
  render();
}
/* Pregunta si los envíos ya llegaron y se verificaron en el PC. */
async function revisarLlegadaPC(llave) {
  const grupos = new Map();
  for (const r of await allRegs()) if (r.sync?.transito?.estado === "en_transito") grupos.set(r.sync.transito.grupo, true);
  for (const g of grupos.keys()) {
    const e = await FPTransito.estado(llave, g);
    if (e.estado !== "en_pc") continue;
    for (const r of await allRegs()) if (r.sync?.transito?.grupo === g) { r.sync.transito.estado = "en_pc"; r.sync.transito.confirmado = e.confirmado; await putReg(r); }
  }
}
async function mostrarTransito(regs) {
  const box = $("transitoEstado"); if (!box) return;
  const llave = await getAj(LLAVE_T, "");
  const vb = $("vincularBtn"); if (vb) vb.hidden = !!llave;
  if (!llave) { box.innerHTML = "Respaldo automático cifrado: <b>no vinculado</b> en este teléfono."; return; }
  const cola = await getAj(COLA_T, []), u = await getAj("transito-ultimo", null);
  const camino = regs.filter(enCamino).length, pc = regs.filter((r) => r.sync?.transito?.estado === "en_pc").length;
  box.innerHTML = `Respaldo automático cifrado: <span class="ok">activo</span> · ${pc} registro(s) ya verificados en el PC · ${camino} en camino` +
    (cola.length ? ` · ${cola.length} envío(s) esperando señal` : "") + (u ? ` · último intento ${fecha(u.ts)}${u.ok ? "" : ' <span class="err">(' + esc(u.error) + ")</span>"}` : "");
}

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
/* Une las capas de dos copias del mismo registro (nada se pierde: transcripciones, lecturas, revisiones y anulaciones se suman). */
function fusionar(ex, r) {
  const clave = (c) => (c.creado || "") + "|" + (c.sha256 || c.motor || c.autor || "");
  let cambio = false; const m = JSON.parse(JSON.stringify(ex));
  for (const campo of ["transcripciones", "lecturas", "revisiones", "anulaciones", "alcances", "seguimientos"]) {
    const ya = new Set((m[campo] || []).map(clave));
    for (const c of r[campo] || []) if (!ya.has(clave(c))) { (m[campo] = m[campo] || []).push(c); cambio = true; }
    if (m[campo]) m[campo].sort((a, b) => (a.creado || "").localeCompare(b.creado || ""));
  }
  if (!cambio) return null;
  m.rev = Math.max(ex.rev || 1, r.rev || 1) + 1; m.modificado = new Date().toISOString(); m.sync = { ...(ex.sync || {}), ...(r.sync || {}) }; return m;
}
/* Si hay una transcripción más nueva que la última lectura, se prepara un borrador nuevo. */
async function lecturasPendientes() {
  let n = 0;
  for (const r of await allRegs()) {
    const fs = fuentes(r), l = r.lecturas[r.lecturas.length - 1];
    if (generaBorrador(r) && fs.length && (!l || l.base?.firma !== firma(fs))) { await generarLectura(r.id); n++; }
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
  log(null, "Versión " + VERSION + " · navegador " + NAV + " · " + navigator.userAgent.replace(/\s*\(KHTML.*?\)/, ""));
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
    $("verRes").textContent = out.join("\n") + "\n🎙 HABLA AHORA durante 3 segundos…";
    rec.start(); await new Promise((r) => setTimeout(r, 3000)); await new Promise((r) => { rec.onstop = r; rec.stop(); }); s.getTracks().forEach((t) => t.stop());
    const blob = new Blob(ch, { type: rec.mimeType }); const info = await analizarAudio(blob);
    log(blob.size > 0 && !!info.duracion_s && !info.silencio, `Micrófono: grabó ${fmtB(blob.size)}, ${info.duracion_s ?? "?"} s, nivel máximo ${info.pico ?? "?"}${info.silencio ? " · no se oyó voz: repite hablando durante la prueba; si sigue en silencio, otra app (grabadora, llamada, asistente) tiene el micrófono" : ""}`);
  } catch (e) { log(false, "Micrófono: " + (e.name || "") + " " + e.message); }
  if (!SR) log(false, "Reconocimiento de voz: no existe en este navegador (el texto en vivo no funcionará; el audio sí)");
  else {
    // se arranca 4 s sin grabar: «no-speech» o un resultado significan que el servicio responde
    $("verRes").textContent = out.join("\n") + "\n🗣 Di «prueba de voz» ahora (5 s)…";
    const res = await new Promise((ok) => {
      let fin = false; const done = (v) => { if (!fin) { fin = true; try { s.abort(); } catch (e) {} ok(v); } };
      const s = new SR(); s.lang = "es-CL"; s.interimResults = true;
      let oye = false; s.onaudiostart = () => { oye = true; };
      s.onresult = (e) => { const t = [...e.results].map((x) => x[0].transcript).join(" ").trim(); if (t) done("ok:" + t); }; s.onerror = (e) => done(e.error); s.onend = () => done(oye ? "escuchó sin voz" : "terminó sin escuchar");
      try { s.start(); } catch (e) { done(e.message); } setTimeout(() => done(oye ? "escuchó sin voz" : "sin respuesta en 5 s"), 5000);
    });
    const bien = res.startsWith("ok:"); // solo cuenta si de verdad transcribió algo
    log(bien, "Reconocimiento de voz (texto en vivo): " + (NAV === "edge" ? "[Edge] " : "") + (bien ? "funciona, entendió «" + res.slice(3) + "»" : "no transcribió nada" + (res === "no-speech" || res === "escuchó sin voz" ? " aunque escuchó (si hablaste, este navegador no lo transcribe)" : " (" + srTexto(res) + ")") + " [" + res + "]. El audio se graba igual; transcribe con Whisper en el PC."));
    await setAj("vivoProbado", { ok: bien, nav: NAV, fecha: new Date().toISOString() });
    ajustarVivo();
  }
  if (navigator.geolocation) {
    const g = await new Promise((ok) => navigator.geolocation.getCurrentPosition((p) => ok(`posición ±${Math.round(p.coords.accuracy)} m`), (e) => ok(e.code === 1 ? "✗permiso denegado" : e.code === 2 ? "✗sin posición (¿ubicación apagada?)" : "✗sin posición en 15 s (normal sin datos móviles: el GPS tarda en la primera posición)"), { enableHighAccuracy: true, timeout: 15000, maximumAge: 300000 }));
    log(!g.startsWith("✗"), "GPS: " + g.replace("✗", ""));
  } else log(false, "GPS: no disponible");
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } } }); const tr = s.getVideoTracks()[0]; const st = tr.getSettings();
    let foto = ""; try { if (window.ImageCapture) { const b = await new ImageCapture(tr).takePhoto(); foto = `, foto ${fmtB(b.size)}`; } } catch (e) { foto = ", takePhoto no disponible (se usa captura de video)"; }
    s.getTracks().forEach((t) => t.stop()); log(true, `Cámara: ${st.width}×${st.height}${foto}`);
  } catch (e) { log(false, "Cámara: " + (e.name || "") + " " + e.message); }
  log(!!(navigator.canShare && navigator.canShare({ files: [new File(["x"], "x.zip", { type: "application/zip" })] })), "Compartir el paquete de respaldo a otras apps");
  const v = await verificarLocal(); log(!v.bad.length, `Huellas locales: ${v.ok}/${v.n} archivos, ${v.textos} textos`);
  await storageInfo(); log(null, $("almac").textContent);
  log(null, "Fecha " + new Date().toISOString());
  await setAj("diagnostico", { texto: out.join("\n"), fecha: new Date().toISOString() }); // viaja en el próximo paquete de respaldo
};
$("copiarDiag").onclick = async () => { try { await navigator.clipboard.writeText($("verRes").textContent); $("copiarDiag").textContent = "Copiado"; } catch (e) { $("copiarDiag").textContent = "No se pudo copiar"; } };
$("borrarTodo").onclick = () => {
  $("dlgIn").innerHTML = `<h2>Borrar datos de este teléfono</h2><p>Se borran todos los registros y originales guardados aquí. Úsalo para probar la recuperación desde un paquete. Escribe <b>BORRAR</b> para confirmar.</p><input type="text" id="confBorrar" autocomplete="off"><div class="row"><button class="b danger" id="okBorrar">Borrar</button><button class="b" id="noBorrar">Cancelar</button></div>`;
  $("dlg").showModal(); $("noBorrar").onclick = () => $("dlg").close();
  $("okBorrar").onclick = async () => { if ($("confBorrar").value.trim() !== "BORRAR") return; await tx(["registros", "originales"], "readwrite", (t) => { t.objectStore("registros").clear(); t.objectStore("originales").clear(); }); try { await window.__central?.olvidarTelefono?.(); } catch (e) {} $("dlg").close(); render(); $("verRes").textContent = "Datos del teléfono borrados (también la sesión y las consultas guardadas de la ficha)."; };
};

/* ================= instalación y actualizaciones ================= */
let instalarEv = null;
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); instalarEv = e; $("instalar").hidden = false; avisoProteccion(); });
$("instalar").onclick = async () => { if (!instalarEv) return; instalarEv.prompt(); await instalarEv.userChoice; instalarEv = null; $("instalar").hidden = true; };
addEventListener("appinstalled", () => { $("instalar").hidden = true; try { navigator.storage.persist(); } catch (e) {} });
function aviso(html) { $("banner").innerHTML = html; $("banner").hidden = false; }
/* Sin app instalada Chrome puede no conceder almacenamiento persistente: si el teléfono se llena, podría borrar los datos.
   Se avisa hasta que la protección esté concedida. */
const NAV = /EdgA\//.test(navigator.userAgent) ? "edge" : /SamsungBrowser/.test(navigator.userAgent) ? "samsung" : /HuaweiBrowser/.test(navigator.userAgent) ? "huawei" : /Chrome\//.test(navigator.userAgent) ? "chrome" : "otro";
/* Texto en vivo: no se promete donde no funciona. En Edge para Android quedó probado que no transcribe (no-speech),
   así que viene apagado salvo que el diagnóstico del propio teléfono demuestre que sí transcribe. */
async function ajustarVivo() {
  const p = await getAj("vivoProbado", null); const nota = $("vivoNota");
  const probadoMal = p && p.nav === NAV && !p.ok, probadoBien = p && p.nav === NAV && p.ok;
  const sinSR = !SR;
  if (sinSR || probadoMal || (NAV === "edge" && !probadoBien)) {
    $("optVivo").checked = false; nota.hidden = false;
    nota.textContent = sinSR ? "Este navegador no tiene reconocimiento de voz: el texto en vivo no está disponible."
      : NAV === "edge" ? "En Edge el texto en vivo no transcribe (probado en tu teléfono). Queda apagado: tu audio se guarda siempre y se transcribe con Whisper en el PC."
      : "El diagnóstico de este teléfono mostró que el texto en vivo no transcribe. Queda apagado: el audio se guarda siempre.";
  } else if (probadoBien) { nota.hidden = false; nota.textContent = "Texto en vivo probado en este teléfono: funciona con señal."; }
  else nota.hidden = true;
}
const PASOS_INSTALAR = {
  edge: "En Edge toca el menú <b>···</b> (abajo al centro) y elige <b>Agregar al teléfono</b> o <b>Instalar app</b>. Si no aparece, usa <b>Agregar a la pantalla de inicio</b>.",
  chrome: "En Chrome toca el menú <b>⋮</b> y elige <b>Instalar aplicación</b> o <b>Agregar a pantalla principal</b>.",
  samsung: "En Samsung Internet toca el menú <b>≡</b> y elige <b>Agregar página a → Pantalla de inicio</b>.",
  huawei: "En el navegador de Huawei toca el menú y elige <b>Agregar a pantalla de inicio</b>.",
  otro: "En el menú del navegador busca <b>Instalar app</b> o <b>Agregar a la pantalla de inicio</b>." };
/* Sin protección del almacenamiento el navegador podría borrar los datos si el teléfono se llena: se avisa hasta conseguirla.
   Si ya está protegido pero la app no está instalada, solo se sugiere instalarla. */
async function avisoProteccion() {
  let per = false; try { per = await navigator.storage.persisted(); } catch (e) {}
  const inst = matchMedia("(display-mode: standalone)").matches || matchMedia("(display-mode: fullscreen)").matches;
  const box = $("proteger"); if (per && inst) { box.hidden = true; return; }
  box.hidden = false;
  const huawei = /huawei|honor|; (ELE|VOG|LYA|ANE|MAR)-/i.test(navigator.userAgent) || NAV !== "otro";
  const pasos = `<li>${PASOS_INSTALAR[NAV]}${instalarEv ? "" : " En Huawei, si el ícono no aparece, ve a Ajustes → Aplicaciones → " + (NAV === "edge" ? "Edge" : "el navegador") + " → Permisos y activa <b>Accesos directos en pantalla de inicio</b> (o <b>Crear accesos directos</b>) y vuelve a intentarlo."}</li><li>Abre la app desde el ícono nuevo.</li>`;
  if (per) {
    box.innerHTML = `<b>Los originales están protegidos en este teléfono.</b> Para usarla como app (pantalla completa, ícono propio):<ol>${pasos}</ol>${instalarEv ? '<div class="row"><button class="b p" id="instalar2">Instalar app</button><button class="b" id="ocultarAviso">Ahora no</button></div>' : '<div class="row"><button class="b" id="ocultarAviso">Ahora no</button></div>'}`;
  } else {
    box.innerHTML = `<b>Protege los originales de este teléfono.</b> ${inst ? "La app está instalada, pero el navegador todavía no concede almacenamiento protegido." : "Estás usando la app dentro del navegador: podría borrar sus datos si el teléfono se queda sin espacio."}
    <ol>${inst ? "" : pasos}<li>Toca <b>Proteger ahora</b>.</li></ol>
    <div class="row">${instalarEv ? '<button class="b p" id="instalar2">Instalar app</button>' : ""}<button class="b" id="proteger2">Proteger ahora</button></div>
    <p class="note" id="protMsg">Mientras tanto, respalda seguido: el paquete .zip es la copia segura.</p>`;
    $("proteger2").onclick = async () => { let ok = false; try { ok = await navigator.storage.persist(); } catch (e) {} $("protMsg").innerHTML = ok ? '<span class="ok">Protección concedida.</span>' : "El navegador no la concedió todavía. Suele concederla cuando la app está instalada y se usa a menudo. Sigue respaldando."; if (ok) setTimeout(avisoProteccion, 1500); storageInfo(); };
  }
  if ($("instalar2")) $("instalar2").onclick = () => $("instalar").click();
  if ($("ocultarAviso")) $("ocultarAviso").onclick = () => { box.hidden = true; try { sessionStorage.setItem("fp-aviso", "1"); } catch (e) {} };
  try { if (per && sessionStorage.getItem("fp-aviso")) box.hidden = true; } catch (e) {}
}
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").then((reg) => {
    const ofrecer = (w) => { aviso(`Hay una versión nueva de la app. <button class="b" id="actualizar">Actualizar</button>`); $("actualizar").onclick = () => w.postMessage("activar");
      // también arriba, junto al número: se nota aunque se haya cerrado el aviso
      const v = $("verCorta"); v.textContent = VER_CORTA + " · hay una más nueva: tocar para actualizar"; v.classList.add("nueva"); v.setAttribute("role", "button"); v.onclick = () => w.postMessage("activar"); };
    // revisar si hay una versión nueva cada vez que se vuelve a la app (si estuvo abierta en segundo plano)
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") reg.update().catch(() => {}); });
    if (reg.waiting && navigator.serviceWorker.controller) ofrecer(reg.waiting);
    reg.addEventListener("updatefound", () => { const w = reg.installing; w.addEventListener("statechange", () => { if (w.state === "installed" && navigator.serviceWorker.controller) ofrecer(w); }); });
  }).catch((e) => console.warn("service worker", e));
  let recargado = false; const habiaControl = !!navigator.serviceWorker.controller; // primera instalación: no recargar
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (recargado || state.rec || !habiaControl) return; recargado = true; location.reload(); });
}

/* ================= ficha de predios (identidades canónicas, solo en el teléfono) =================
   Fuente oficial: la base FitoPulso (app_predios, mismos identificadores que el registro maestro). Con sesión y señal la
   ficha se arma desde la base y queda guardada en el teléfono para usarla sin señal. El archivo .json queda como respaldo.
   Mientras la base no tenga los nombres y atributos oficiales de cada sector, se conservan los de la ficha anterior
   (mismo identificador). Lo que ya no viene de la base queda «retirado», nunca se borra. Predios sintéticos (org-…) fuera. */
const SINTETICO = (p) => !window.FP_MOSTRAR_PRUEBA && (/^org-/.test(String(p.org_id || "")) || /^org-/.test(String(p.id || ""))); // FP_MOSTRAR_PRUEBA: solo pruebas automáticas
function combinarFicha(base, anterior, ahora) {
  const ant = anterior && Array.isArray(anterior.predios) ? anterior.predios : [];
  const antP = new Map(ant.map((p) => [p.id, p]));
  const enBase = (base || []).filter((p) => p && p.id && !SINTETICO(p));
  if (!enBase.length) return null; // sin predios reales con acceso: no se toca la ficha del teléfono
  const predios = enBase.map((b) => {
    const a = antP.get(b.id) || {}; const antS = new Map((a.sectores || []).map((s) => [s.id, s]));
    const bs = (Array.isArray(b.sectores) ? b.sectores : []).map((s) => { const x = antS.get(s.id); return { id: s.id, n: x ? x.n : (s.codigo || s.nombre || "").replace(/^S\.(\d)/, "S$1"), d: x ? x.d || "" : (s.superficie_ha ? String(s.superficie_ha).replace(".", ",") + " ha" : ""), ...(x && x.recursos && x.recursos.length ? { recursos: x.recursos } : {}), ...(x ? {} : { nuevo: true }) }; });
    const ids = new Set(bs.map((s) => s.id));
    const ret = (a.sectores || []).filter((s) => !ids.has(s.id)).map((s) => ({ id: s.id, n: s.n, d: s.d || "", retirado: true }));
    return { id: b.id, nombre: a.nombre || b.nombre || b.codigo, org_id: b.org_id || a.org_id || null, ...(a.prefijo ? { prefijo: a.prefijo } : {}), ...(a.ubicacion ? { ubicacion: a.ubicacion } : {}), sectores: [...bs, ...ret], ...(a.id ? {} : { nuevo: true }) };
  });
  const idsB = new Set(predios.map((p) => p.id));
  for (const a of ant) if (!idsB.has(a.id) && !SINTETICO(a)) predios.push({ ...a, retirado: true });
  return { formato: "fitopulso-ficha-v1", generada: ahora, origen: "base", predios, acciones: (anterior && anterior.acciones) || [] };
}
const firmaFicha = (f) => JSON.stringify((f.predios || []).map((p) => [p.id, p.nombre, !!p.retirado, (p.sectores || []).map((s) => [s.id, s.n, s.d, !!s.retirado])]));
let fichaLista; const fichaLeida = new Promise((r) => (fichaLista = r)); // la ficha guardada se lee al abrir la base local
async function fichaDesdeBase(base) {
  await fichaLeida; if (!idb) return { cambio: false };
  const ahora = new Date().toISOString(); const nueva = combinarFicha(base, FICHA, ahora);
  if (!nueva) return { cambio: false, motivo: "sin predios reales" };
  if (FICHA && firmaFicha(FICHA) === firmaFicha(nueva)) return { cambio: false };
  const txt = JSON.stringify(nueva); const ficha = { ...nueva, sha256: await shaTxt(txt), cargada: ahora, archivo: null, anterior: FICHA ? { sha256: FICHA.sha256, origen: FICHA.origen || "archivo" } : null };
  await setAj("ficha", ficha); usarFicha(ficha); drawSel(); drawToques(); // la elección del día se conserva si el predio sigue vigente
  return { cambio: true, predios: vigentes(ficha).length };
}
$("fFicha").onchange = async (e) => {
  const f = e.target.files[0]; e.target.value = ""; if (!f) return;
  try {
    const txt = await f.text(); const j = JSON.parse(txt);
    if (j.formato !== "fitopulso-ficha-v1" || !Array.isArray(j.predios) || !j.predios.length) throw new Error("no es una ficha de FitoPulso (formato fitopulso-ficha-v1)");
    for (const p of j.predios) { if (!p.id || !p.nombre || !Array.isArray(p.sectores)) throw new Error("predio incompleto en la ficha"); for (const s of p.sectores) if (!s.id || !s.n) throw new Error("sector incompleto en " + p.nombre); }
    const ficha = { formato: j.formato, generada: j.generada || null, origen: j.origen || null, predios: j.predios.map((p) => ({ id: p.id, nombre: p.nombre, org_id: p.org_id || null, ...(FPResolver.prefijoValido(p.prefijo) ? { prefijo: FPResolver.prefijoValido(p.prefijo) } : {}), ...(p.ubicacion && isFinite(p.ubicacion.lat) && isFinite(p.ubicacion.lon) ? { ubicacion: { lat: +p.ubicacion.lat, lon: +p.ubicacion.lon, radio_km: +p.ubicacion.radio_km || LEJOS_KM } } : {}), sectores: p.sectores.map((s) => ({ id: s.id, n: s.n, d: s.d || "", ...(FPResolver.recursosValidos(s.recursos).length ? { recursos: FPResolver.recursosValidos(s.recursos) } : {}) })) })), acciones: accionesValidas(j.acciones), sha256: await shaTxt(txt), cargada: new Date().toISOString(), archivo: f.name };
    await setAj("ficha", ficha); usarFicha(ficha); state.predio = ""; ponerSector(); drawSel(); drawToques();
    $("fichaMsg").innerHTML = `<span class="ok">Ficha cargada:</span> ${ficha.predios.length} predio(s). Los registros anteriores no cambian.`;
  } catch (err) { $("fichaMsg").innerHTML = `<span class="err">No se cargó la ficha: ${esc(err.message || err)}. Se siguen usando los predios anteriores.</span>`; }
};

/* ================= visor de fotos: tocar una miniatura la abre grande; + / − o pellizcar para acercar; doble toque alterna ================= */
const visor = { z: 1 };
function visorAjustar(z) {
  const img = $("vImg"), caja = $("vCaja"); if (!img.naturalWidth) return;
  const base = Math.min(caja.clientWidth / img.naturalWidth, caja.clientHeight / img.naturalHeight, 1);
  const cx = (caja.scrollLeft + caja.clientWidth / 2) / (img.width || 1), cy = (caja.scrollTop + caja.clientHeight / 2) / (img.height || 1);
  visor.z = Math.max(1, Math.min(8, z)); img.style.width = Math.round(img.naturalWidth * base * visor.z) + "px";
  caja.style.placeItems = visor.z > 1 ? "start" : "center";
  caja.scrollLeft = cx * img.width - caja.clientWidth / 2; caja.scrollTop = cy * img.height - caja.clientHeight / 2;
}
function abrirVisor(src) {
  const img = $("vImg"); img.style.width = ""; if (!$("visor").open) $("visor").showModal(); /* modal: queda por encima de la ficha del registro, que también lo es */ document.body.style.overflow = "hidden";
  img.onload = () => visorAjustar(1); img.src = src; if (img.complete) visorAjustar(1);
  if (!history.state || !history.state.visor) history.pushState({ visor: true }, ""); // «atrás» del teléfono cierra la foto
}
function cerrarVisor() { if ($("visor").open) $("visor").close(); }
// por ✕, por «atrás» o porque el navegador cerró el diálogo: siempre termina aquí, sin dejar un «atrás» de más
$("visor").addEventListener("close", () => { document.body.style.overflow = ""; $("vImg").removeAttribute("src"); if (history.state && history.state.visor) history.back(); });
document.addEventListener("click", (e) => { const im = e.target.closest && e.target.closest(".att img"); if (im) { e.preventDefault(); abrirVisor(im.src); } });
$("vMas").onclick = () => visorAjustar(visor.z * 1.6); $("vMenos").onclick = () => visorAjustar(visor.z / 1.6);
$("vCerrar").onclick = () => { if (history.state && history.state.visor) history.back(); else cerrarVisor(); };
$("vImg").ondblclick = () => visorAjustar(visor.z > 1 ? 1 : 2.5);
addEventListener("popstate", cerrarVisor);
(() => { let d0 = 0, z0 = 1; const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  $("vCaja").addEventListener("touchstart", (e) => { if (e.touches.length === 2) { d0 = dist(e.touches); z0 = visor.z; } }, { passive: true });
  $("vCaja").addEventListener("touchmove", (e) => { if (e.touches.length === 2 && d0) { e.preventDefault(); visorAjustar(z0 * dist(e.touches) / d0); } }, { passive: false });
  $("vCaja").addEventListener("touchend", (e) => { if (e.touches.length < 2) d0 = 0; }); })();

/* ================= Medir (FitoPocket) ================= */
/* Medir es otra app y vive en Chrome: ahí están su Bluetooth, sus fichas y sus mediciones. Desde Edge se le pide a Android que la abra en
   Chrome («intent»). Si no se puede, se vuelve a esta app con un aviso; nunca se abre Medir en este navegador, donde estaría vacío. */
const MEDIR = "https://homerocristi-bot.github.io/fitopulso-piloto-bd2/medir/?terreno";
const ANDROID = /Android/.test(navigator.userAgent);
const medirNo = (t) => { $("medirMsg").innerHTML = `${t} Abre Chrome tú y escribe esta dirección: <b>${esc(MEDIR.replace("https://", ""))}</b> <button type="button" class="b" id="medirCopiar">Copiar dirección</button>`;
  $("medirCopiar").onclick = async () => { try { await navigator.clipboard.writeText(MEDIR); $("medirCopiar").textContent = "Copiada"; } catch (e) { $("medirCopiar").textContent = "No se pudo copiar"; } }; };
if (ANDROID && NAV === "chrome") { $("medir").href = MEDIR; $("medir").target = "_blank"; $("medir").rel = "noopener"; }
else if (ANDROID) $("medir").href = MEDIR.replace("https:", "intent:") + "#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=" + encodeURIComponent(location.origin + location.pathname + "?medir=no") + ";end";
$("medir").addEventListener("click", async (e) => {
  if (state.rec) { e.preventDefault(); $("medirMsg").textContent = "Estás grabando. Termina el dictado y vuelve a tocar este botón."; return; }
  if (!ANDROID) { e.preventDefault(); medirNo("Medir se usa en el teléfono, con Chrome."); return; }
  if (NAV === "chrome") { persistirCaptura(); return; }
  e.preventDefault(); clearTimeout(tTexto); // primero queda a salvo lo que está sin guardar; recién entonces se sale
  if (!(await Promise.race([persistirCaptura().then(() => true), new Promise((ok) => setTimeout(ok, 3000, false))]))) { $("medirMsg").textContent = "El teléfono todavía está guardando lo pendiente. Vuelve a tocar en unos segundos."; return; }
  if (state.rec) return;
  $("medirMsg").textContent = "Abriendo Medir en Chrome…";
  let salio = false; const ver = () => { if (document.hidden) { salio = true; $("medirMsg").textContent = ""; } };
  document.addEventListener("visibilitychange", ver);
  setTimeout(() => { document.removeEventListener("visibilitychange", ver); if (!salio) medirNo("Si el teléfono pregunta, elige Chrome. ¿No se abrió?"); }, 3000);
  location.href = $("medir").href;
});
if (/[?&]medir=no/.test(location.search)) { history.replaceState(null, "", location.pathname); medirNo("No se pudo abrir Chrome desde aquí. No se perdió nada de lo que tenías sin guardar."); $("medir").scrollIntoView({ block: "center" }); }

/* ================= inicio ================= */
$("ver").textContent = VERSION;
// Número corto y visible arriba (pedido del director 23-12): «Versión 13» = la publicación u13; se compara a simple vista entre el P15 y el P30
const VER_CORTA = (VERSION.match(/-u(\d+)$/) || [])[1] ? "Versión " + VERSION.match(/-u(\d+)$/)[1] : "Versión " + VERSION;
$("verCorta").textContent = VER_CORTA;
drawSel(); drawToques(); net();
openDB().then(async (d) => {
  idb = d;
  dispositivo = await getAj("dispositivo", null); if (!dispositivo) { dispositivo = "tel-" + uid().slice(0, 8); await setAj("dispositivo", dispositivo); }
  $("srvUrl").value = await getAj("servidor", "");
  usarFicha(await getAj("ficha", null)); drawSel(); drawToques(); fichaLista();
  await recuperarCaptura(); actualizarAvisoCaptura(); await ajustarVivo();
  const mv = location.hash.match(/^#vincular=([A-Za-z0-9_-]{20,})$/);
  if (mv) { await setAj(LLAVE_T, mv[1]); history.replaceState(null, "", location.pathname + location.search); $("respMsg").innerHTML = '<span class="ok">Teléfono vinculado al respaldo automático cifrado.</span>'; }
  // Vincular desde dentro de la app instalada (la app de la pantalla de inicio no tiene barra de direcciones): pegar el enlace.
  $("vincularBtn")?.addEventListener("click", async () => {
    const t = prompt("Pega aquí el enlace de vinculación que te mandé:") || "";
    const m = t.trim().match(/(?:#vincular=)?([A-Za-z0-9_-]{20,})\s*$/);
    if (!m) { $("respMsg").innerHTML = '<span class="err">Ese texto no es un enlace de vinculación. No se cambió nada.</span>'; return; }
    await setAj(LLAVE_T, m[1]); $("respMsg").innerHTML = '<span class="ok">Teléfono vinculado al respaldo automático cifrado.</span>';
    render(); programarAutoRespaldo(1500);
  });
  await recogerCompartido(); document.addEventListener("visibilitychange", () => { if (!document.hidden) recogerCompartido(); });
  await abrirEtiqueta(); addEventListener("hashchange", () => abrirEtiqueta());
  render(); net().then(autoSync); avisoProteccion(); iniciarGps(); setInterval(() => programarAutoRespaldo(1000), 600000);
  try { navigator.storage?.persist?.(); } catch (e) {}
}).catch((e) => { $("fatal").hidden = false; $("fatal").textContent = "Este navegador no permite guardar datos aquí (" + (e?.message || e) + "). No uses esta vista para capturar."; $("guardar").disabled = true; });
window.__fp = { recibir, lugares: lugaresConocidos, recogerCompartido, abrir: openReg, lugaresDe, elegir, fichaDesdeBase, combinarFicha, sel: () => ({ predio: state.predio, sector: state.sector }), autoRespaldo, transitoRevisar: async () => { await revisarLlegadaPC(await getAj(LLAVE_T, "")); render(); }, transitoCola: () => getAj(COLA_T, []), ficha: () => FICHA, allRegs, getOrig, sha, crearPaquete, verificarLocal, VERSION, captura: () => getAj(CAPTURA, null), revisarLugar, diaLocal, grabacion: () => getAj(GRAB, null), esperar: () => guardandoCaptura };
})();
