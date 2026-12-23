// Varios sectores para un mismo dictado u observación (pedido del director 23-12-2026): se tocan S1 y S3, quedan ambos en verde y
// arriba, y cada audio, foto y nota los conserva. Es una sola observación, no copias. Solo datos sintéticos.
// Uso: node pruebas/varios-sectores.cjs <carpeta con la versión anterior> [carpeta-salida]
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), os = require("os");
const { spawn } = require("child_process");
const APP = path.resolve(__dirname, ".."), ANT = path.resolve(process.argv[2]), OUT = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), "fp-sectores-")));
fs.mkdirSync(OUT, { recursive: true });
const PUERTO = 8103, URL_APP = `http://localhost:${PUERTO}/`;
let ok = 0, mal = 0;
const check = (c, n, det = "") => { if (c) ok++; else mal++; console.log(`${c ? "PASA" : "FALLA"} · ${n}${det !== "" ? " · " + det : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const servir = async (dir) => { const s = spawn("python3", ["-m", "http.server", String(PUERTO), "--bind", "127.0.0.1"], { cwd: dir, stdio: "ignore" }); await sleep(900); return s; };
const parar = async (s) => { s.kill(); await sleep(400); };
const sectores = (p, ns) => ns.map((n) => ({ id: `sec_${p}-${n}`, n: "S" + n, d: "" }));
const ficha = { formato: "fitopulso-ficha-v1", generada: "2026-12-22T10:00:00Z", origen: "sintético de prueba", predios: [
  { id: "pred_a1", nombre: "Alerce 1", org_id: "emp_a", sectores: sectores("a1", [1, 2, 7]) }, { id: "pred_a2", nombre: "Alerce 2", org_id: "emp_a", sectores: sectores("a2", [9, 10]) },
  { id: "pred_b", nombre: "Boldo", org_id: "emp_b", sectores: sectores("b", [1, 2, 3, 4, 5, 6]) }] };
const fFicha = path.join(OUT, "ficha.json"); fs.writeFileSync(fFicha, JSON.stringify(ficha));
const LUGAR = { pred_a1: { latitude: -33.05, longitude: -71.2 }, pred_a2: { latitude: -33.4, longitude: -71.2 }, pred_b: { latitude: -34.1, longitude: -71.2 } };

(async () => {
  const errores = []; let srv, A;
  const abrir = async (perfil) => {
    const c = await chromium.launchPersistentContext(path.join(OUT, perfil), { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, locale: "es-CL", permissions: ["geolocation", "microphone"], args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"], geolocation: { ...LUGAR.pred_a1, accuracy: 8 }, serviceWorkers: "block" });
    await c.route("**/*", (r) => r.continue());
    const p = c.pages()[0] || await c.newPage(); p.on("pageerror", (e) => errores.push(e.message));
    await p.goto(URL_APP); await p.waitForFunction(() => window.__fp && document.getElementById("predio").options.length > 0 && document.getElementById("resumen").textContent); return { c, p };
  };
  const cargarFicha = async (p) => { await p.setInputFiles("#fFicha", fFicha); await p.waitForFunction(() => /Ficha cargada/.test(document.getElementById("fichaMsg").textContent)); };
  const regs = (p) => p.evaluate(async () => (await window.__fp.allRegs()).sort((a, b) => a.creado.localeCompare(b.creado)));
  let nf = 0;
  const foto = async (p) => { const n = await p.$$eval("#adjuntos figure", (e) => e.length); await p.setInputFiles("#fFoto", { name: `f${++nf}.jpg`, mimeType: "image/jpeg", buffer: Buffer.from("foto-sintetica-" + nf) }); await p.waitForFunction((k) => document.querySelectorAll("#adjuntos figure").length === k + 1, n); await sleep(150); await p.evaluate(() => window.__fp.esperar()); };
  const en = async (p, predio, sector) => { if (LUGAR[predio]) { await p.context().setGeolocation({ ...LUGAR[predio], accuracy: 8 }); await sleep(300); } await p.selectOption("#predio", predio); if (sector) await p.click(`[data-s="${sector}"]`); };
  const guardar = async (p) => {
    const n = (await regs(p)).length; await p.click("#guardarBar");
    for (let i = 0; i < 100 && (await regs(p)).length === n; i++) { if (await p.$("#lugarIgual")) await p.click("#lugarIgual"); await sleep(50); }
    await p.waitForFunction(() => /Guardado y verificado/.test(document.getElementById("msg").textContent)); return (await regs(p)).pop();
  };
  const titulo = async (p, id) => p.$eval(`article.rec:has([data-open="${id}"]) h3 span`, (e) => e.textContent);
  const lugares = (r) => r.original.archivos.map((a) => a.captura.contexto.predio.id + "/" + a.captura.contexto.sector.id).join(" ");
  const abrirReg = async (p, id) => { await p.click(`[data-open="${id}"]`); await p.waitForSelector("#dlg[open]"); };
  const recorrido = async (p) => { await en(p, "pred_a1", "sec_a1-1"); await foto(p); await p.click('[data-s="sec_a1-7"]'); await foto(p); await en(p, "pred_a2"); await foto(p); await en(p, "pred_b", "sec_b-2"); await foto(p); };
  const ESPERADO = "pred_a1/sec_a1-1 pred_a1/sec_a1-7 pred_a2/predio pred_b/sec_b-2", NOMBRE = "Alerce 1 (S1, S7) + Alerce 2 + Boldo (S2)";
  const verdes = (p) => p.$$eval("#sectores [data-s]", (e) => e.filter((x) => x.getAttribute("aria-pressed") === "true").map((x) => x.textContent.replace(/o lo digo.*/, "").trim()).join());
  const franja = (p) => p.textContent("#franjaTxt");
  const tocar = (p, s) => p.click(`[data-s="${s}"]`);
  const dictar = async (p) => { const n = await p.$$eval("#adjuntos figure", (e) => e.length); await p.click("#dictar"); await sleep(1300); await p.click("#dictar"); await p.waitForFunction((k) => document.querySelectorAll("#adjuntos figure").length === k + 1, n); await sleep(150); await p.evaluate(() => window.__fp.esperar()); };
  const secs = (c) => (c.contexto.sectores || [c.contexto.sector]).map((s) => s.id).join();
  try {
    srv = await servir(APP); A = await abrir("a"); let p = A.p; await cargarFicha(p);
    // ---------- 1. tocar ----------
    await en(p, "pred_b", "sec_b-1"); await tocar(p, "sec_b-3");
    check(await verdes(p) === "S1,S3" && await franja(p) === "Boldo · S1 y S3", "basta con tocar S1 y S3: quedan en verde y arriba dice cuáles", await franja(p));
    check(/^Queda en: S1 y S3/.test(await p.textContent("#queda")), "junto a «Dictar» también se lee dónde queda", await p.textContent("#queda"));
    await tocar(p, "sec_b-3"); check(await verdes(p) === "S1", "tocar de nuevo desmarca", await verdes(p));
    await tocar(p, "sec_b-1"); check(await verdes(p) === "Todo el predio", "sin ninguno marcado vuelve a «Todo el predio»", await verdes(p));
    await tocar(p, "sec_b-1"); await tocar(p, "sec_b-3");
    await p.locator("#h-predio").scrollIntoViewIfNeeded(); await p.screenshot({ path: path.join(OUT, "1_varios_sectores.png") });
    check((await p.evaluate(() => document.documentElement.scrollWidth)) <= 360, "no ensancha la pantalla de 360 px");
    await p.click("#toques [data-toque]"); await sleep(300);
    check(/Elige un solo sector/.test(await p.textContent("#toqueMsg")) && !(await regs(p)).length, "«Revisé trampa» pide un solo sector: una trampa no está en dos");
    // ---------- 2. cada cosa conserva los suyos ----------
    await dictar(p); await p.fill("#texto", "Hojas amarillas en ambos."); await foto(p); await foto(p);
    check(await p.$$eval("#adjuntos [data-fs]", (e) => e.length) === 6, "cada foto ofrece dejarla en uno de esos sectores");
    await p.click('#adjuntos [data-fi="1"][data-fs="sec_b-3"]'); await sleep(300);
    await p.locator("#adjuntos").scrollIntoViewIfNeeded(); await p.screenshot({ path: path.join(OUT, "2_foto_a_un_sector.png") });
    await tocar(p, "sec_b-5");
    check(await verdes(p) === "S5" && await franja(p) === "Boldo · S5", "después de capturar, tocar otro sector deja solo ese (no se arrastran los anteriores)", await franja(p));
    await foto(p); await p.reload(); await p.waitForFunction(() => /recuperó/.test(document.getElementById("msg").textContent));
    const r = await guardar(p), a = r.original.archivos;
    check(a.map((x) => secs(x.captura)).join(" ") === "sec_b-1,sec_b-3 sec_b-3 sec_b-1,sec_b-3 sec_b-5", "audio en S1 y S3, foto en S3, foto en ambos y foto en S5, aunque la app se cerró a medias", a.map((x) => secs(x.captura)).join(" "));
    check(secs(r.original.texto_captura) === "sec_b-1,sec_b-3", "la nota conserva los dos sectores donde se escribió");
    check(a[1].captura.precisado.de.sectores.length === 2, "queda anotado que la foto se precisó a mano y de qué venía");
    check((await regs(p)).length === 1 && await titulo(p, r.id) === "Boldo (S1, S3, S5)", "un solo registro, con sus sectores en el nombre", await titulo(p, r.id));
    await abrirReg(p, r.id); await p.locator("#dlg").screenshot({ path: path.join(OUT, "3_registro.png") });
    check(/Boldo · S1 y S3/.test(await p.textContent("#dlgIn")), "dentro del registro se lee «S1 y S3»"); await p.click("#cerrar");
    // ---------- 3. volver a uno, quitar, cambiar ----------
    await tocar(p, "sec_b-1"); check(await verdes(p) === "S1", "después de guardar también se empieza de nuevo", await verdes(p)); await tocar(p, "sec_b-3"); await tocar(p, "sec_b-4"); await tocar(p, "sec_b-3");
    check(await franja(p) === "Boldo · S1 y S4", "tocar de nuevo uno verde lo quita", await franja(p));
    await p.reload(); await p.waitForFunction(() => window.__fp && document.getElementById("resumen").textContent); await sleep(300);
    check(await franja(p) === "Boldo · S1 y S4", "al reabrir el mismo día sigue a la vista lo elegido"); await tocar(p, "sec_b-2");
    check(await franja(p) === "Boldo · S1, S2 y S4", "y se puede seguir marcando, porque todavía no se había capturado nada", await franja(p));
    await p.selectOption("#predio", "pred_a1"); check(await franja(p) === "Alerce 1 · todo el predio", "al cambiar de predio no se arrastra ningún sector");
    await tocar(p, "sec_a1-1"); await tocar(p, "sec_a1-2"); await tocar(p, "predio");
    check(await verdes(p) === "Todo el predio", "«Todo el predio» vuelve a uno", await verdes(p));
    // ---------- 4. nota sola y consulta recibida ----------
    await tocar(p, "sec_a1-2"); await tocar(p, "sec_a1-7"); await p.fill("#texto", "Hay que eliminar brotes."); const n = await guardar(p);
    check(await titulo(p, n.id) === "Alerce 1 (S2, S7)" && secs(n.original.texto_captura) === "sec_a1-2,sec_a1-7" && n.lecturas.length === 1 && !JSON.stringify(n.lecturas[0].items).includes("S2"), "una nota en S2 y S7: un registro, y el borrador no elige uno por su cuenta");
    // ---------- 5. respaldo, y versión anterior ----------
    const b64 = await p.evaluate(async () => { const { zip } = await window.__fp.crearPaquete(); let t = ""; for (const b of new Uint8Array(await zip.arrayBuffer())) t += String.fromCharCode(b); return btoa(t); });
    fs.writeFileSync(path.join(OUT, "sectores_sintetico.zip"), Buffer.from(b64, "base64")); const todos = JSON.stringify(await regs(p));
    await A.c.close(); await parar(srv); srv = await servir(ANT); A = await abrir("a"); p = A.p;
    check(JSON.stringify(await regs(p)) === todos, "si se vuelve a la versión anterior no se pierde nada");
    check(/S2 y S7|S2, S7/.test(await titulo(p, n.id)), "y ahí el registro también dice sus sectores", await titulo(p, n.id));
    const v = await (async () => { await en(p, "pred_a1", "sec_a1-1"); await foto(p); return guardar(p); })(); const j = JSON.stringify(v);
    await A.c.close(); await parar(srv); srv = await servir(APP); A = await abrir("a"); p = A.p;
    check(JSON.stringify((await regs(p)).pop()) === j && await titulo(p, v.id) === "Alerce 1 · S1", "lo guardado con la versión anterior queda idéntico y se ve igual");
  } catch (e) { check(false, "la prueba se interrumpió", e.stack); }
  finally { if (A) await A.c.close().catch(() => {}); if (srv) await parar(srv); }
  check(!errores.length, "sin errores de JavaScript", errores.join(" | "));
  console.log(`\n${ok}/${ok + mal} pruebas de varios sectores`); process.exit(mal ? 1 : 0);
})();
