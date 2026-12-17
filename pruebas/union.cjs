// NG-UNI · App única (Captura + ficha del predio): criterios A1–A13 y seguridad offline entre usuarios (S1–S5).
// Actualiza desde la versión publicada con datos en el teléfono, trabaja sin señal, entra con el cliente de sesión REAL (sesion.js)
// contra un Supabase simulado, arma la ficha de predios desde la base y vuelve a la versión anterior. Solo datos sintéticos.
// Uso: node pruebas/union.cjs <dir-version-anterior> [carpeta-salida]
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), crypto = require("crypto"), os = require("os"), http = require("http");
const { spawn, execFileSync } = require("child_process");

const OUT = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), "fp-union-")));
fs.mkdirSync(OUT, { recursive: true });
// se sirven copias: el cambio de fecha de los archivos publicados (ver servir) no toca el repositorio ni la carpeta de la versión anterior
const copia = (de, a) => { fs.rmSync(a, { recursive: true, force: true }); fs.cpSync(de, a, { recursive: true, filter: (f) => !/[\\/](\.git|node_modules|pruebas|fuente-sesion)([\\/]|$)/.test(f.slice(de.length)) }); return a; };
const NUEVA = copia(path.resolve(__dirname, ".."), path.join(OUT, "sitio-nueva")), ANTERIOR = copia(path.resolve(process.argv[2]), path.join(OUT, "sitio-anterior"));
const URL_APP = "http://localhost:8090/", SUPA = "http://localhost:8093", TRANSITO = "http://localhost:8094";
let ok = 0, mal = 0; const res = [];
const check = (id, c, n, det = "") => { if (c) ok++; else mal++; res.push({ id, ok: !!c, n, det: String(det).slice(0, 300) }); console.log(`${c ? "PASA" : "FALLA"} · ${id} · ${n}${det !== "" ? " · " + String(det).slice(0, 300) : ""}`); };
const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function wav(file) {
  const sr = 16000, n = sr * 3, b = Buffer.alloc(44 + n * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + n * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / sr * 2 * Math.PI * 440) * 12000), 44 + i * 2);
  fs.writeFileSync(file, b);
}
const jpeg = (file, color) => execFileSync("python3", ["-c", `from PIL import Image\nImage.new('RGB',(800,600),tuple(${JSON.stringify(color)})).save(${JSON.stringify(file)},quality=85)`]);
let srv = null;
async function servir(dir) { // cambia lo publicado en la misma dirección y comprueba que ya se sirve esa versión
  if (srv) { const viejo = srv; await new Promise((r) => { viejo.once("exit", r); viejo.kill(); }); }
  // como al publicar en Pages: lo publicado es «más nuevo» que lo que tiene el teléfono (si no, el servidor de prueba responde 304)
  const ahora = new Date(); for (const f of ["sw.js", "index.html"]) fs.utimesSync(path.join(dir, f), ahora, ahora);
  srv = spawn("python3", ["-m", "http.server", "8090", "--bind", "127.0.0.1"], { cwd: dir, stdio: "ignore" });
  const quiero = fs.readFileSync(path.join(dir, "sw.js"), "utf8");
  for (let i = 0; i < 50; i++) { try { const t = await (await fetch(URL_APP + "sw.js", { cache: "no-store" })).text(); if (t === quiero) return; } catch (e) {} await sleep(200); }
  throw new Error("el servidor de prueba no quedó sirviendo " + dir);
}

/* ---------- tránsito simulado (mismo contrato que la función «transito») con clave de PRUEBA ---------- */
const LLAVE = "llave-de-prueba-" + crypto.randomBytes(16).toString("hex");
const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 4096 });
const spki = publicKey.export({ type: "spki", format: "der" }).toString("base64");
const meta = new Map(), objetos = new Map();
http.createServer((req, res) => {
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type, x-fp-llave", "access-control-allow-methods": "POST, PUT, OPTIONS" };
  if (req.method === "OPTIONS") { res.writeHead(204, cors); return res.end(); }
  const partes = []; req.on("data", (c) => partes.push(c)); req.on("end", () => {
    const cuerpo = Buffer.concat(partes);
    if (req.url.startsWith("/put/")) { objetos.set(decodeURIComponent(req.url.slice(5)), cuerpo); res.writeHead(200, cors); return res.end("{}"); }
    const j = (o, s = 200) => { res.writeHead(s, { ...cors, "content-type": "application/json" }); res.end(JSON.stringify(o)); };
    if (req.headers["x-fp-llave"] !== LLAVE) return j({ error: "no autorizado" }, 401);
    const b = JSON.parse(cuerpo.toString() || "{}");
    if (b.accion === "subir") { if (b.parte === 1) meta.set(b.grupo, { ...b }); const ruta = `telefono/${b.grupo}.p${String(b.parte).padStart(2, "0")}-${b.sha256}.fpc`; if (objetos.has(ruta)) return j({ ya_estaba: true, ruta }); return j({ ruta, url: TRANSITO + "/put/" + encodeURIComponent(ruta) }); }
    if (b.accion === "estado") return j({ estado: "en_transito" });
    j({ error: "acción no permitida" }, 403);
  });
}).listen(8094);
function descifrar(buf) {
  const wk = buf.slice(4, 516), iv = buf.slice(516, 532), ct = buf.slice(532, buf.length - 32), tag = buf.slice(buf.length - 32);
  const k = crypto.privateDecrypt({ key: privateKey, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" }, wk);
  if (!crypto.timingSafeEqual(crypto.createHmac("sha256", k.slice(32)).update(Buffer.concat([Buffer.from("FPC2"), iv, ct])).digest(), tag)) throw new Error("HMAC");
  const d = crypto.createDecipheriv("aes-256-cbc", k.slice(0, 32), iv); return Buffer.concat([d.update(ct), d.final()]);
}
const envio = (g) => Buffer.concat([...objetos.entries()].filter(([r]) => r.startsWith(`telefono/${g}.p`)).sort(([a], [b]) => a.localeCompare(b)).map(([, v]) => v));

/* ---------- Supabase simulado: GoTrue (contraseña, salida) + funciones app_* de solo lectura ---------- */
const USR = { "ana.prueba@fitopulso.test": "u-ana-0001", "beto.prueba@fitopulso.test": "u-beto-001" };
const BASE_PREDIOS = [ // misma forma que public.app_predios(); identificadores = los de la ficha; nombres «de base» distintos
  { id: "pred_a", codigo: "PA", nombre: "Predio A (nombre en la base)", org_id: "emp_1", sectores: [{ id: "sec_a1", codigo: "S.1", nombre: "Sector 1" }, { id: "sec_a2", codigo: "S.2", nombre: "Sector 2" }, { id: "sec_a3", codigo: "S.3", nombre: "Sector 3", superficie_ha: 0.5 }] },
  { id: "pred_b", codigo: "PB", nombre: "Predio B", org_id: "emp_2", sectores: [{ id: "sec_b1", codigo: "L1", nombre: "L1" }] },
  { id: "org-a-pd-piloto", codigo: "PIL", nombre: "Predio piloto sintético", org_id: "org-a", sectores: [{ id: "org-a-S4", codigo: "S4", nombre: "S4" }] }];
let pedidos = 0;
http.createServer((req, res) => {
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET, POST, PUT, OPTIONS" };
  if (req.method === "OPTIONS") { res.writeHead(204, cors); return res.end(); }
  const partes = []; req.on("data", (c) => partes.push(c)); req.on("end", () => {
    const j = (o, s = 200) => { res.writeHead(s, { ...cors, "content-type": "application/json" }); res.end(JSON.stringify(o)); };
    const b = (() => { try { return JSON.parse(Buffer.concat(partes).toString() || "{}"); } catch (e) { return {}; } })();
    if (req.url.startsWith("/auth/v1/token")) {
      const id = USR[b.email]; if (!id || b.password !== "clave-de-prueba-1") return j({ error: "invalid_grant", error_description: "Invalid login credentials", msg: "Invalid login credentials" }, 400);
      const ahora = Math.floor(Date.now() / 1000);
      return j({ access_token: "tok-" + id, token_type: "bearer", expires_in: 3600, expires_at: ahora + 3600, refresh_token: "ref-" + id, user: { id, aud: "authenticated", role: "authenticated", email: b.email, user_metadata: {}, app_metadata: {} } });
    }
    if (req.url.startsWith("/auth/v1/logout")) { res.writeHead(204, cors); return res.end(); }
    if (req.url.startsWith("/auth/v1/user")) return j({ id: "u-ana-0001", email: "ana.prueba@fitopulso.test", user_metadata: {} });
    const m = req.url.match(/^\/rest\/v1\/rpc\/(\w+)/); if (!m) return j({ message: "no existe" }, 404);
    const uid = String(req.headers.authorization || "").replace(/^Bearer tok-/, ""); if (!Object.values(USR).includes(uid)) return j({ message: "JWT inválido" }, 401);
    pedidos++; const ana = uid === "u-ana-0001";
    const R = {
      app_predios: ana ? BASE_PREDIOS : [],
      app_inicio: { desde: "2026-12-09", ultimo_informe: { fecha: "2026-12-09" }, novedades: [{ lugar: "S1", tipo: "observacion", fecha: "2026-12-15", texto: "MARCADOR-INICIO polilla en S1", motivos: ["nuevo"] }], ficha: { pendientes: [], carencias_y_reingresos_activos: [] }, para_encargado: [], sin_validar: 0 },
      app_ficha: { lugar: { nivel: "predio", nombre: "Predio A (nombre en la base)", codigo: "PA" }, registros: 1, ficha: { decisiones_vigentes: [{ producto: "MARCADOR-DECISION", estado: "sin programar", fecha: "2026-12-15" }] } },
      app_linea: [{ fecha: "2026-12-15", lugar: "S1", tipo: "observacion", clase_informacion: "hecho documentado", texto: "MARCADOR-LINEA polilla" }],
      app_buscar: [], app_analisis: { analisis: [], lugares: [] },
    }[m[1]];
    j(R === undefined ? { message: "no existe" } : R, R === undefined ? 404 : 200);
  });
}).listen(8093);

/* ---------- huellas de TODO lo guardado en el teléfono (leído directo de la base local, igual en cualquier versión) ---------- */
const huellas = (page) => page.evaluate(async () => {
  const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
  const d = await new Promise((ok, mal) => { const r = indexedDB.open("fitopulso-captura"); r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); });
  const todo = (s) => new Promise((ok) => { const q = d.transaction(s).objectStore(s).getAll(); q.onsuccess = () => ok(q.result); });
  const regs = (await todo("registros")).sort((a, b) => a.id.localeCompare(b.id));
  const origs = []; for (const o of (await todo("originales")).sort((a, b) => a.sha256.localeCompare(b.sha256))) { const blob = o.blob || o.datos || o.data; const buf = blob instanceof Blob ? await blob.arrayBuffer() : blob; origs.push({ sha256: o.sha256, real: buf ? hex(await crypto.subtle.digest("SHA-256", buf)) : null }); }
  const aj = Object.fromEntries((await todo("ajustes")).map((x) => [x.k, x.v])); d.close();
  return { regs: regs.map((r) => ({ id: r.id, rev: r.rev, original: r.original, predio: r.predio, sector: r.sector, transcripciones: r.transcripciones, lecturas: r.lecturas, revisiones: r.revisiones })), origs,
    aj: { dispositivo: aj.dispositivo, llave: aj["transito-llave"], cola: (aj["transito-cola"] || []).map((e) => e.grupo), ficha: aj.ficha ? aj.ficha.sha256 : null, captura: aj["captura-en-curso"] ? aj["captura-en-curso"].texto || "" : null } };
});

(async () => {
  const tono = path.join(OUT, "tono.wav"); wav(tono); const fCam = path.join(OUT, "camara.jpg"); jpeg(fCam, [30, 120, 60]);
  const ficha = { formato: "fitopulso-ficha-v1", generada: "2026-12-16T13:00:00Z", origen: "ng.lugares (sintético de prueba)", predios: [
    { id: "pred_a", nombre: "Predio A (nombre oficial)", org_id: "emp_1", sectores: [{ id: "sec_a1", n: "S1", d: "4.000 m cinta · 0,4 ha" }, { id: "sec_a2", n: "S2", d: "0,3 ha" }, { id: "sec_ret", n: "Pimentón", d: "" }] },
    { id: "pred_b", nombre: "Predio B (nombre oficial)", org_id: "emp_2", sectores: [{ id: "sec_b1", n: "L1", d: "0,7 ha" }] }] };
  const fFicha = path.join(OUT, "ficha_prueba.json"); fs.writeFileSync(fFicha, JSON.stringify(ficha, null, 1));
  const opts = { viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, locale: "es-CL", timezoneId: "America/Santiago", acceptDownloads: true, permissions: ["microphone", "camera"],
    args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--use-file-for-fake-audio-capture=" + tono] };
  const ctx = await chromium.launchPersistentContext(path.join(OUT, "perfil"), opts);
  await ctx.addInitScript((c) => { window.FP_TRANSITO_PRUEBA = c.t; window.FP_SESION_PRUEBA = c.s; }, { t: { spki, funcion: TRANSITO + "/transito" }, s: { api: SUPA, clave: "clave-de-prueba" } });
  const page = ctx.pages()[0] || await ctx.newPage(); const errores = []; page.on("pageerror", (e) => errores.push(e.message));
  const guardado = () => page.waitForFunction(() => /Guardado y verificado/.test(document.getElementById("msg").textContent), null, { timeout: 15000 });
  let abrirFicha = false; // desde que la persona abrió la ficha una vez, cada recarga la vuelve a abrir (la ficha parte cerrada)
  const listo = async () => { await page.waitForFunction(async () => { try { await window.__fp.allRegs(); return true; } catch (e) { return false; } }, null, { timeout: 20000 });
    if (abrirFicha) await page.evaluate(() => { const d = document.getElementById("fichaBox"); if (d) d.open = true; }); };
  const actualizar = async (vAnt) => {
    const u = await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update().then(() => "ok", (e) => "error " + e.message)));
    await page.waitForSelector("#actualizar", { timeout: 25000 }).catch(async (e) => { console.log("diag actualizar:", u, await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return JSON.stringify({ inst: !!r.installing, wait: !!r.waiting, act: r.active && r.active.scriptURL, ban: document.getElementById("banner").outerHTML.slice(0, 200) }); })); throw e; }); await page.click("#actualizar");
    await page.waitForFunction((v) => document.getElementById("ver") && document.getElementById("ver").textContent !== v, vAnt, { timeout: 25000 }); await listo();
  };
  let cortarTransito = true; await ctx.route(TRANSITO + "/**", (r) => (cortarTransito ? r.abort() : r.continue()));
  try {
    /* ===== 1. versión ANTERIOR (la del teléfono hoy): registros, fotos, audio, captura en curso y envíos en cola ===== */
    await servir(ANTERIOR);
    await page.goto(URL_APP + "#vincular=" + LLAVE); await page.waitForFunction(() => navigator.serviceWorker.ready.then(() => true));
    await page.reload(); await page.waitForFunction(() => !!navigator.serviceWorker.controller); await listo();
    const vAnt = await page.textContent("#ver");
    await page.click("#h-predio ~ details summary").catch(() => {}); await page.setInputFiles("#fFicha", fFicha);
    await page.waitForFunction(() => /Ficha cargada/.test(document.getElementById("fichaMsg").textContent));
    await page.selectOption("#predio", "pred_a"); await page.click('[data-s="sec_ret"]');
    await page.fill("#texto", "Sintético: pimentón con trips (sector que la base ya no tiene)."); await page.setInputFiles("#fFoto", fCam); await page.waitForSelector("#adjuntos img"); await page.click("#guardar"); await guardado();
    await page.click('[data-s="sec_a1"]'); await page.click("#dictar"); await sleep(1800); await page.click("#dictar"); await page.waitForSelector("#adjuntos audio"); await page.click("#guardar"); await guardado();
    await page.evaluate(() => window.__fp.autoRespaldo()); // sin tránsito: el envío queda cifrado en cola en el teléfono
    await page.fill("#texto", "Captura EN CURSO sin guardar al actualizar (sintética)."); await page.evaluate(() => window.__fp.esperar()); await sleep(1500);
    const H0 = await huellas(page);
    console.log("prep:", H0.regs.length, H0.origs.length, JSON.stringify(H0.aj).slice(0, 300));
    check("prep", H0.regs.length === 2 && H0.origs.length === 2 && H0.aj.cola.length >= 1 && /EN CURSO/.test(H0.aj.captura || ""), `versión anterior ${vAnt}: 2 registros, 2 originales (foto y audio), ${H0.aj.cola.length} envío(s) en cola y una captura en curso`);

    /* ===== 2. se publica la versión NUEVA en la misma dirección: el teléfono solo toca «Actualizar» ===== */
    await servir(NUEVA); await actualizar(vAnt);
    const vNueva = await page.textContent("#ver");
    check("A1", true, `pasa a la versión nueva con «Actualizar», sin reinstalar: ${vAnt} → ${vNueva}`);
    const H1 = await huellas(page);
    const comp = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    check("A1", comp(H0.regs, H1.regs) && comp(H0.origs, H1.origs) && H1.origs.every((o) => o.real === o.sha256), "registros, originales (con su SHA-256 recalculado) idénticos después de actualizar");
    check("A1", H1.aj.dispositivo === H0.aj.dispositivo && H1.aj.llave === H0.aj.llave && H1.aj.ficha === H0.aj.ficha, "identidad del teléfono, vinculación del respaldo y ficha intactas");
    check("A2", /EN CURSO/.test(await page.inputValue("#texto")), "la captura a medio hacer se recupera completa");
    check("A3", comp(H1.aj.cola, H0.aj.cola), "los envíos en cola siguen en cola (se mandan al volver el tránsito)");
    check("A13", (await page.textContent("h1")) === "FitoPulso NG" && !!(await page.$("#secCentral")) && !(await page.$("#secSag")) && !(await page.$("#histPredio")), "una sola app «FitoPulso NG» con la ficha del predio; sin libro SAG ni historia de prueba");

    /* ===== 3. sin señal desde el primer arranque ===== */
    await ctx.setOffline(true); await page.reload(); await listo();
    check("A4", (await page.textContent("#ver")) === vNueva && (await page.$$eval("#predio option", (o) => o.length)) > 2, "abre sin señal (archivos guardados por la app), con la lista de predios");
    await page.fill("#texto", ""); await page.selectOption("#predio", "pred_a"); await page.click('[data-s="sec_a2"]');
    await page.fill("#texto", "Sintético sin señal: desbrote pendiente en S2."); await page.setInputFiles("#fFoto", fCam); await page.waitForSelector("#adjuntos img"); await page.click("#guardar"); await guardado();
    check("A5", (await page.evaluate(() => window.__fp.allRegs())).length === 3, "sin señal se captura y guarda con huella como siempre");

    /* ===== 4. vuelve la señal: envío al tránsito (como lo recibe el PC) ===== */
    await ctx.setOffline(false); cortarTransito = false; await page.evaluate(() => window.__fp.autoRespaldo()); await sleep(500); await page.evaluate(() => window.__fp.autoRespaldo());
    const cola = await page.evaluate(() => window.__fp.transitoCola());
    const recibidos = new Set(); let verifica = true;
    for (const g of meta.keys()) { const z = descifrar(envio(g)); verifica = verifica && sha(z) === meta.get(g).sha256_original; const f = path.join(OUT, `envio-${g.slice(0, 8)}.zip`); fs.writeFileSync(f, z);
      for (const l of execFileSync("unzip", ["-Z1", f]).toString().split("\n")) { const mm = l.match(/^registros\/(.+?)\.json$/); if (mm) recibidos.add(mm[1].replace(/-r\d+$/, "").replace(/_r\d+$/, "")); }
      execFileSync("bash", ["-c", `cd ${OUT} && rm -rf zz && mkdir zz && cd zz && unzip -q ${f} && sha256sum -c SHA256SUMS >/dev/null`]); }
    const ids3 = (await page.evaluate(() => window.__fp.allRegs())).map((r) => r.id);
    check("A3", cola.length === 0 && verifica, "con señal la cola se vacía; cada envío se descifra con la clave del PC y pasa sha256sum -c");
    check("A9", ids3.every((id) => [...recibidos].some((x) => x.includes(id) || id.includes(x))), `los 3 registros (2 anteriores + 1 hecho sin señal) llegaron al tránsito`, `${recibidos.size} en paquetes`);

    /* ===== 5. acceso único con el cliente de sesión real; ficha de predios desde la base ===== */
    await page.fill("#psCorreo", "ana.prueba@fitopulso.test"); await page.fill("#psClave", "clave-de-prueba-1"); await page.click("#psEntrar");
    await page.waitForFunction(() => window.__fp.ficha() && window.__fp.ficha().origen === "base", null, { timeout: 10000 }).catch(() => {});
    const F = await page.evaluate(() => window.__fp.ficha());
    check("ID", F && F.origen === "base" && F.predios.filter((p) => !p.retirado).map((p) => p.id).join() === "pred_a,pred_b", "al entrar, la ficha de predios del teléfono se arma desde la base (mismos identificadores)", F && F.predios.map((p) => p.id).join());
    const etq = await page.evaluate(() => { const ant = { predios: [{ id: "pred_a", nombre: "A", prefijo: "QA", sectores: [{ id: "sec_a1", n: "S1", d: "", recursos: [{ id: "rec_1", codigo: "S1-C1", tipo: "colmena", desde: "2026-12-21" }] }] }] };
      const n = window.__fp.combinarFicha([{ id: "pred_a", org_id: "emp_x", sectores: [{ id: "sec_a1", codigo: "S.1" }] }], ant, "2026-12-17T00:00:00Z"); const p = n.predios[0];
      return p.prefijo === "QA" && p.sectores[0].recursos && p.sectores[0].recursos[0].codigo === "S1-C1"; });
    check("ID", etq, "al actualizar la ficha desde la base se conservan el código de predio y los recursos de etiquetas (colmena, trampa, punto)");
    const opciones = await page.$$eval("#predio option", (o) => o.map((x) => x.value + "=" + x.textContent));
    check("A13", !opciones.some((x) => /org-a|piloto/.test(x)), "el predio sintético de la base no aparece", opciones.join(" | "));
    check("ID", opciones.includes("pred_a=Predio A (nombre oficial)"), "se conservan los nombres oficiales de la ficha (la base los escribe distinto)");
    await page.selectOption("#predio", "pred_a");
    const chips = await page.$$eval("#sectores [data-s]", (c) => c.map((x) => x.dataset.s + "=" + x.firstChild.textContent));
    check("A13", chips.join() === "predio=Todo el predio,sec_a1=S1,sec_a2=S2,sec_a3=S3", "un sector retirado no se puede elegir; uno nuevo de la base aparece; nombres «S1» conservados", chips.join());
    const regsTras = await page.evaluate(() => window.__fp.allRegs());
    check("A13", regsTras.length === 3 && regsTras.some((r) => r.sector.id === "sec_ret" && r.sector.n === "Pimentón"), "el registro del sector retirado sigue en el teléfono con su sector");
    check("A13", (await page.evaluate(() => window.__fp.ficha().predios.find((p) => p.id === "pred_a").sectores.find((s) => s.id === "sec_ret"))).retirado === true, "el sector retirado queda marcado, no borrado");
    // una sola elección gobierna ficha y captura
    check("A13", (await page.evaluate(() => document.getElementById("fichaBox").open)) === false && !(await page.isVisible("#ceTabs")), "la ficha del predio parte cerrada (desplegable) y no ocupa la pantalla");
    await page.click("#fichaBox > summary"); abrirFicha = true;
    check("A13", await page.isVisible("#ceTabs"), "al tocar «Ficha del predio» se despliega");
    await page.click('[data-s="sec_a1"]'); await page.click('#ceTabs [data-t="ficha"]');
    await page.waitForFunction(() => /MARCADOR-LINEA/.test(document.getElementById("ceFicha").textContent), null, { timeout: 8000 }).catch(() => {});
    const pressed = await page.$eval('#ceLugares [aria-pressed="true"]', (b) => b.dataset.l).catch(() => "");
    check("A13", pressed === "sec_a1" && /MARCADOR-LINEA/.test(await page.textContent("#ceFicha")), "la ficha muestra el predio y sector elegidos arriba (una sola elección)");
    await page.click('#ceLugares [data-l="sec_a2"]'); await sleep(400);
    check("A13", (await page.evaluate(() => window.__fp.sel())).sector === "sec_a2" && /S2/.test(await page.textContent("#franjaTxt")), "elegir un sector en la ficha lo elige también para la captura (franja)");
    await page.click('#ceTabs [data-t="inicio"]'); await page.waitForFunction(() => /MARCADOR-INICIO/.test(document.getElementById("ceInicio").textContent), null, { timeout: 8000 }).catch(() => {});
    check("A6", /MARCADOR-INICIO/.test(await page.textContent("#ceInicio")), "con señal, el inicio del día trae las novedades del predio");
    const claves = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("fp-central:")));
    check("S1", claves.length > 0 && claves.every((k) => k.startsWith("fp-central:u-ana-0001:")), "las consultas guardadas llevan el usuario en la clave", claves.length + " claves");

    /* ===== 6. sin señal: ficha y lista desde lo guardado ===== */
    await ctx.setOffline(true); await page.reload(); await listo(); await page.click('#ceTabs [data-t="ficha"]');
    await page.waitForFunction(() => /MARCADOR-LINEA/.test(document.getElementById("ceFicha").textContent), null, { timeout: 8000 }).catch(() => {});
    check("A6", /MARCADOR-LINEA/.test(await page.textContent("#ceFicha")) && /Sin conexión/.test(await page.textContent("#ceFicha")), "sin señal la ficha muestra lo último consultado, con su hora");
    check("A7", (await page.$$eval("#predio option", (o) => o.map((x) => x.value))).includes("pred_b"), "sin señal la lista de predios (de la base) sigue disponible");
    // sesión vencida: se fuerza el vencimiento de la sesión guardada
    await page.evaluate(() => { const k = "fp-piloto-bd2-auth"; const s = JSON.parse(localStorage.getItem(k)); s.expires_at = Math.floor(Date.now() / 1000) - 60; localStorage.setItem(k, JSON.stringify(s)); });
    await page.reload(); await listo(); await page.click('#ceTabs [data-t="ficha"]'); await page.waitForFunction(() => /MARCADOR-LINEA/.test(document.getElementById("ceFicha").textContent), null, { timeout: 8000 }).catch(() => {});
    const ficha8 = await page.textContent("#ceFicha");
    await page.fill("#texto", "Sintético con sesión vencida y sin señal."); await page.click("#guardar"); await guardado();
    const n8 = (await page.evaluate(() => window.__fp.allRegs())).length, s8 = await page.evaluate(() => !!localStorage.getItem("fp-piloto-bd2-auth"));
    check("A8", /MARCADOR-LINEA/.test(ficha8) && n8 === 4, "con la sesión vencida y sin señal: la ficha muestra lo guardado y la captura funciona", `registros ${n8} · sesión guardada ${s8} · ${ficha8.slice(0, 160)}`);
    await ctx.setOffline(false);

    /* ===== 7. seguridad offline entre usuarios ===== */
    // vuelve a entrar ana (la sesión estaba vencida); el acceso está en «4. Respaldo, acceso y recuperación»
    await page.$eval("#accBox", (d) => (d.open = true)); await page.fill("#psCorreo", "ana.prueba@fitopulso.test"); await page.fill("#psClave", "clave-de-prueba-1"); await page.click("#psEntrar"); await sleep(1200);
    await page.click("#psSalir"); await sleep(400);
    const tras = await page.evaluate(() => ({ claves: Object.keys(localStorage).filter((k) => k.startsWith("fp-central")), sesion: localStorage.getItem("fp-piloto-bd2-auth") }));
    check("S2", tras.claves.length === 0 && !tras.sesion, "al salir se borran la sesión y todas las consultas guardadas de la ficha", JSON.stringify(tras.claves));
    await ctx.setOffline(true); await page.reload(); await listo(); await page.click('#ceTabs [data-t="ficha"]'); await sleep(800);
    const sinSesion = await page.textContent("#secCentral");
    check("S3", !/MARCADOR/.test(sinSesion) && /Entra con tu usuario/.test(sinSesion), "después de salir, sin señal no queda nada de la ficha a la vista");
    check("S3", (await page.evaluate(() => window.__fp.allRegs())).length === 4, "lo capturado sigue en el teléfono (pendiente de respaldo, no se pierde al salir)");
    await ctx.setOffline(false); await page.$eval("#accBox", (d) => (d.open = true));
    await page.fill("#psCorreo", "beto.prueba@fitopulso.test"); await page.fill("#psClave", "clave-de-prueba-1"); await page.click("#psEntrar"); await sleep(1200);
    const b = await page.evaluate(() => ({ msg: document.getElementById("psMsg").textContent, sesion: localStorage.getItem("fp-piloto-bd2-auth") }));
    check("S4", /otra persona/.test(b.msg) && !b.sesion, "otra persona no puede entrar en este teléfono: se rechaza y no queda su sesión", b.msg);
    await page.click('#ceTabs [data-t="inicio"]'); await sleep(500);
    check("S4", !/MARCADOR/.test(await page.textContent("#secCentral")), "la otra persona no ve consultas de la dueña");

    /* ===== 8. vuelta a la versión ANTERIOR (reversión) ===== */
    const H2 = await huellas(page);
    await servir(ANTERIOR); await actualizar(vNueva);
    const vVuelta = await page.textContent("#ver"); const H3 = await huellas(page);
    check("A10", vVuelta === vAnt && comp(H2.regs, H3.regs) && comp(H2.origs, H3.origs) && H3.origs.every((o) => o.real === o.sha256), `revertir a ${vAnt} no cambia ninguna huella (${H3.regs.length} registros, ${H3.origs.length} originales)`);
    const v = await page.evaluate(() => window.__fp.verificarLocal());
    const nuevos = H3.regs.filter((r) => !H0.regs.some((x) => x.id === r.id));
    check("A11", v.bad.length === 0 && nuevos.length === 2, "la versión anterior lee y verifica los registros creados con la nueva", JSON.stringify(v));
    await page.click("#exportar").catch(() => {}); await sleep(1500);
    const f3 = await page.evaluate(() => window.__fp.ficha());
    check("A12", f3 && f3.origen === "base" && (await page.$$eval("#predio option", (o) => o.map((x) => x.value))).includes("pred_b"), "la versión anterior usa la ficha de origen «base» (mismo formato)");
    check("S5", errores.length === 0, "sin errores de JavaScript en todo el recorrido", errores.join(" | "));
  } catch (e) { check("x", false, "error inesperado", e.stack || e); try { await page.screenshot({ path: path.join(OUT, "error.png"), fullPage: true }); } catch (_) {} }
  await ctx.close(); if (srv) srv.kill();
  const pesos = Object.fromEntries(["sesion.js", "central.js", "analisis.js", "respuestas.js"].map((f) => [f, fs.statSync(path.join(__dirname, "..", f)).size]));
  console.log("pesos agregados (bytes): " + JSON.stringify(pesos) + " total " + Object.values(pesos).reduce((a, b) => a + b, 0));
  fs.writeFileSync(path.join(OUT, "resultado_union.json"), JSON.stringify({ ok, mal, res, pesos }, null, 1));
  console.log(`\n${ok}/${ok + mal} comprobaciones de la unión · evidencias en ${OUT}`); process.exit(mal ? 1 : 0);
})();
