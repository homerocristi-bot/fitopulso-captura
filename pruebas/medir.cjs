// Botón «Medir con FitoPocket»: desde Edge pide a Android abrir Medir en Chrome; si no se puede, la app sigue aquí con un aviso.
// También: pasar de la versión anterior a esta con registros, audios, fotos y una captura pendiente, y abrirla sin señal.
// NO comprueba que un teléfono real abra Chrome: eso solo se ve en el P30. Solo datos sintéticos.
// Uso: node pruebas/medir.cjs <carpeta con la versión anterior> [carpeta-salida]
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), os = require("os");
const { spawn } = require("child_process");
const APP = path.resolve(__dirname, ".."), ANT = path.resolve(process.argv[2]), OUT = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), "fp-medir-")));
fs.mkdirSync(OUT, { recursive: true });
const PUERTO = 8107, URL_APP = `http://localhost:${PUERTO}/`, MEDIR = "homerocristi-bot.github.io/fitopulso-piloto-bd2/medir/?terreno";
const UA = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36", EDGE = UA + " EdgA/140.0.0.0";
let ok = 0, mal = 0; const check = (c, n, det = "") => { if (c) ok++; else mal++; console.log(`${c ? "PASA" : "FALLA"} · ${n}${det !== "" ? " · " + det : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let srv; const servir = async (dir) => { if (srv) { srv.kill(); await sleep(400); } srv = spawn("python3", ["-m", "http.server", String(PUERTO), "--bind", "127.0.0.1"], { cwd: dir, stdio: "ignore" }); await sleep(900); };
const ficha = { formato: "fitopulso-ficha-v1", generada: "2026-12-22T10:00:00Z", origen: "sintético de prueba", predios: [{ id: "pred_b", nombre: "Boldo", org_id: "emp_b", sectores: [1, 2, 3].map((n) => ({ id: "sec_b-" + n, n: "S" + n, d: "" })) }] };
const fFicha = path.join(OUT, "ficha.json"); fs.writeFileSync(fFicha, JSON.stringify(ficha));
(async () => {
  const errores = [];
  const abrir = async (perfil, userAgent) => {
    const c = await chromium.launchPersistentContext(path.join(OUT, perfil + "-" + Date.now()), { userAgent, viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, locale: "es-CL", permissions: ["geolocation", "microphone", "clipboard-read", "clipboard-write"], geolocation: { latitude: -34.1, longitude: -71.2, accuracy: 8 }, args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] });
    const p = c.pages()[0]; p.on("pageerror", (e) => errores.push(e.message)); await p.goto(URL_APP); await listo(p); return { c, p };
  };
  const listo = (p) => p.waitForFunction(() => window.__fp && document.getElementById("predio").options.length > 0 && document.getElementById("resumen").textContent);
  const foto = async (p, n) => { const k = await p.$$eval("#adjuntos figure", (e) => e.length); await p.setInputFiles("#fFoto", { name: `f${n}.jpg`, mimeType: "image/jpeg", buffer: Buffer.from("foto-sintetica-" + n) }); await p.waitForFunction((x) => document.querySelectorAll("#adjuntos figure").length === x + 1, k); };
  const audio = async (p) => { const k = await p.$$eval("#adjuntos figure", (e) => e.length); await p.click("#dictar"); await sleep(1500); await p.click("#dictar"); await p.waitForFunction((x) => document.querySelectorAll("#adjuntos figure").length === x + 1, k, { timeout: 15000 }); await p.evaluate(() => window.__fp.esperar()); };
  const estado = (p) => p.evaluate(async () => {
    const regs = (await window.__fp.allRegs()).sort((a, b) => a.id.localeCompare(b.id)), cap = await window.__fp.captura(), h = [];
    for (const s of [...regs.flatMap((r) => (r.original.archivos || []).map((a) => a.sha256)), ...((cap && cap.items) || (cap && cap.archivos) || []).map((a) => a.sha256)]) { const o = await window.__fp.getOrig(s); h.push([s, o ? await window.__fp.sha(o.blob || o) : "FALTA"]); }
    return { regs, cap, h };
  });
  const quieto = (p) => p.evaluate(() => { window.__salida = "no salió"; navigation.addEventListener("navigate", (e) => { if (/^intent:/.test(e.destination.url)) window.__salida = e.destination.url; }); });
  try {
    await servir(ANT); let { c, p } = await abrir("edge", EDGE); const vAnt = await p.evaluate(() => window.__fp.VERSION);
    await p.setInputFiles("#fFicha", fFicha); await p.waitForFunction(() => /Ficha cargada/.test(document.getElementById("fichaMsg").textContent));
    await p.evaluate(() => navigator.serviceWorker.ready.then(() => true)); await p.reload(); await listo(p); await p.waitForFunction(() => !!navigator.serviceWorker.controller);
    await p.selectOption("#predio", "pred_b"); await p.click('[data-s="sec_b-1"]'); await audio(p); await foto(p, 1); await p.fill("#texto", "Registro guardado antes de actualizar (sintético)."); await p.click("#guardarBar");
    for (let i = 0; i < 60 && !/Guardado y verificado/.test(await p.textContent("#msg")); i++) { if (await p.$("#lugarIgual")) await p.click("#lugarIgual"); await sleep(100); }
    await p.click('[data-s="sec_b-2"]'); await audio(p); await foto(p, 2); await p.fill("#texto", "Pendiente sin guardar (sintético)."); await sleep(1500); await p.evaluate(() => window.__fp.esperar());
    const antes = await estado(p);
    check(antes.regs.length === 1 && antes.h.length === 4 && antes.h.every(([a, b]) => a === b), "punto de partida: un registro y una captura pendiente, cada uno con audio y foto", vAnt);
    await servir(APP); await p.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update()));
    await p.waitForSelector("#actualizar", { timeout: 25000 }); await Promise.all([p.waitForEvent("load"), p.click("#actualizar")]); await listo(p); await p.waitForFunction(() => document.querySelectorAll("#adjuntos figure").length === 2);
    const vNueva = await p.evaluate(() => window.__fp.VERSION), desp = await estado(p);
    check(vNueva !== vAnt && JSON.stringify(desp.regs) === JSON.stringify(antes.regs), "al actualizar, el registro guardado queda idéntico", `${vAnt} → ${vNueva}`);
    check(JSON.stringify(desp.h) === JSON.stringify(antes.h) && await p.inputValue("#texto") === "Pendiente sin guardar (sintético).", "y la captura pendiente vuelve con su audio, su foto y su nota, con las mismas huellas");
    await c.setOffline(true); srv.kill(); srv = null; await p.reload(); await listo(p);
    check(await p.isVisible("#medir") && await p.evaluate(() => window.__fp.VERSION) === vNueva, "sin señal la app abre con el botón");
    const href = await p.getAttribute("#medir", "href"), m = href.match(/^intent:\/\/(.+?)#Intent;scheme=https;package=com\.android\.chrome;S\.browser_fallback_url=([^;]+);end$/);
    check(m && m[1] === MEDIR && decodeURIComponent(m[2]) === URL_APP + "?medir=no", "en Edge el botón pide abrir Medir en Chrome y, si no se puede, volver a esta app", href);
    await quieto(p); await p.fill("#texto", "Pendiente cambiada justo antes de salir (sintético)."); await p.click("#medir"); await sleep(600);
    check(await p.evaluate(() => window.__salida) === href && /Abriendo Medir/.test(await p.textContent("#medirMsg")), "tocar el botón sale hacia Chrome, también sin señal");
    await p.waitForFunction(() => /¿No se abrió/.test(document.getElementById("medirMsg").textContent), null, { timeout: 6000 });
    check((await p.textContent("#medirMsg")).includes(MEDIR), "si la pantalla sigue aquí, explica cómo abrirlo a mano"); await p.locator("#h-obs").scrollIntoViewIfNeeded(); await p.screenshot({ path: path.join(OUT, "1_aviso.png") });
    // Lo que hace Android si no puede abrir Chrome: cargar la dirección de vuelta, aquí sin señal y en el mismo instante en que la app sale
    await p.evaluate(() => { window.__salida = "no salió"; }); await p.fill("#texto", "Última nota antes de salir (sintético)."); await p.click("#medir"); await p.waitForFunction(() => window.__salida !== "no salió"); await p.goto(decodeURIComponent(m[2])); await listo(p); await p.waitForFunction(() => document.querySelectorAll("#adjuntos figure").length === 2);
    check(p.url() === URL_APP && /No se pudo abrir Chrome/.test(await p.textContent("#medirMsg")) && await p.inputValue("#texto") === "Última nota antes de salir (sintético).", "si Chrome no abre se queda en la app con el aviso, sin perder lo pendiente", [p.url(), await p.textContent("#medirMsg"), await p.inputValue("#texto")].join(" · "));
    const fin = await estado(p); check(JSON.stringify(fin.h) === JSON.stringify(antes.h) && JSON.stringify(fin.regs) === JSON.stringify(antes.regs), "registros, audios y fotos siguen idénticos");
    await quieto(p); await p.click("#dictar"); await p.waitForSelector("#grabando:not([hidden])"); await sleep(800); await p.click("#medir"); await sleep(500);
    check(await p.evaluate(() => window.__salida) === "no salió" && await p.isVisible("#grabando") && /Estás grabando/.test(await p.textContent("#medirMsg")), "mientras se graba no sale: avisa y la grabación sigue"); await p.click("#dictar"); await p.waitForFunction(() => document.querySelectorAll("#adjuntos figure").length === 3);
    // Solo lo que agrega este botón: el rótulo «Borrador parcial…» de un registro ya guardado puede sobresalir con letras más anchas, igual que en la versión anterior
    await p.evaluate(() => { document.getElementById("medirMsg").textContent = ""; }); await p.click("#medir"); await p.waitForSelector("#medirCopiar", { timeout: 6000 });
    const ancho = await p.evaluate(() => { const der = []; for (const id of ["medir", "medirMsg"]) { const r = document.createRange(); r.selectNodeContents(document.getElementById(id)); der.push(document.getElementById(id).getBoundingClientRect().right, ...[...r.getClientRects()].map((q) => q.right)); } return Math.round(Math.max(...der)); });
    check(ancho <= 345, "el botón y su aviso caben en la pantalla de 360 px", ancho); await c.close();
    await servir(APP); ({ c, p } = await abrir("chrome", UA));
    check(await p.getAttribute("#medir", "href") === "https://" + MEDIR && await p.getAttribute("#medir", "target") === "_blank", "si la app ya está en Chrome, abre Medir en otra pestaña"); await c.close();
    ({ c, p } = await abrir("pc", UA.replace("Linux; Android 10; K", "Windows NT 10.0; Win64; x64").replace(" Mobile", "") + " Edg/140.0.0.0"));
    await p.click("#medir"); check(p.url() === URL_APP && /con Chrome/.test(await p.textContent("#medirMsg")), "en el computador no abre nada y explica"); await c.close();
    check(!errores.length, "sin errores de JavaScript", errores.join(" | "));
  } catch (e) { check(false, "la prueba se interrumpió", e.stack); } finally { srv?.kill(); }
  console.log(`\n${ok}/${ok + mal} pruebas del botón Medir`); process.exit(mal ? 1 : 0);
})();
