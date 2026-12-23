// Un solo guardado después de visitar varios predios (23-12-2026): cada audio, foto y nota conserva su lugar y el registro se muestra
// con todos sus predios, no con el nombre del último. Los registros ya guardados se ven bien sin cambiarlos. Solo datos sintéticos.
// Uso: node pruebas/recorrido.cjs <carpeta con la versión anterior> [carpeta-salida]
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), os = require("os");
const { spawn } = require("child_process");
const APP = path.resolve(__dirname, ".."), ANT = path.resolve(process.argv[2]), OUT = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), "fp-recorrido-")));
fs.mkdirSync(OUT, { recursive: true });
const PUERTO = 8101, URL_APP = `http://localhost:${PUERTO}/`;
let ok = 0, mal = 0;
const check = (c, n, det = "") => { if (c) ok++; else mal++; console.log(`${c ? "PASA" : "FALLA"} · ${n}${det !== "" ? " · " + det : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const servir = async (dir) => { const s = spawn("python3", ["-m", "http.server", String(PUERTO), "--bind", "127.0.0.1"], { cwd: dir, stdio: "ignore" }); await sleep(900); return s; };
const parar = async (s) => { s.kill(); await sleep(400); };
const sectores = (p, ns) => ns.map((n) => ({ id: `sec_${p}-${n}`, n: "S" + n, d: "" }));
const ficha = { formato: "fitopulso-ficha-v1", generada: "2026-12-22T10:00:00Z", origen: "sintético de prueba", predios: [
  { id: "pred_a1", nombre: "Alerce 1", org_id: "emp_a", sectores: sectores("a1", [1, 2, 7]) }, { id: "pred_a2", nombre: "Alerce 2", org_id: "emp_a", sectores: sectores("a2", [9, 10]) },
  { id: "pred_b", nombre: "Boldo", org_id: "emp_b", sectores: sectores("b", [1, 2]) }] };
const fFicha = path.join(OUT, "ficha.json"); fs.writeFileSync(fFicha, JSON.stringify(ficha));
const LUGAR = { pred_a1: { latitude: -33.05, longitude: -71.2 }, pred_a2: { latitude: -33.4, longitude: -71.2 }, pred_b: { latitude: -34.1, longitude: -71.2 } };

(async () => {
  const errores = []; let srv, A;
  const abrir = async (perfil) => {
    const c = await chromium.launchPersistentContext(path.join(OUT, perfil), { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, locale: "es-CL", permissions: ["geolocation"], geolocation: { ...LUGAR.pred_a1, accuracy: 8 }, serviceWorkers: "block" });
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
  try {
    // ---------- 1. la falla, tal como la vio el director, en la versión anterior ----------
    srv = await servir(ANT); A = await abrir("a"); let p = A.p; await cargarFicha(p);
    await recorrido(p); const v = await guardar(p); const tAnt = await titulo(p, v.id), arregla = tAnt === NOMBRE;
    check(lugares(v) === ESPERADO, "versión anterior: cada foto ya guardaba su propio predio y sector (nada se perdió)", lugares(v));
    check(arregla || tAnt === "Boldo · S2", "versión anterior: se veía con el nombre del último predio visitado", tAnt);
    await A.c.close(); await parar(srv); srv = await servir(APP); A = await abrir("a"); p = A.p;
    check(await titulo(p, v.id) === NOMBRE, "al actualizar, ese mismo registro se muestra con todos sus predios", await titulo(p, v.id));
    check(JSON.stringify((await regs(p))[0]) === JSON.stringify(v), "sin cambiar nada de lo guardado");
    await abrirReg(p, v.id); const pies = await p.$$eval("#dlg figcaption", (e) => e.map((x) => x.textContent));
    check(/Alerce 1 · S1/.test(pies[0]) && /Alerce 1 · S7/.test(pies[1]) && /Alerce 2/.test(pies[2]) && /Boldo · S2/.test(pies[3]), "dentro del registro cada foto dice su predio y su sector");
    check((await p.$eval("#dlg h2", (e) => e.textContent)) === NOMBRE && (await p.evaluate(() => document.documentElement.scrollWidth)) <= 360, "el título del registro también, sin ensanchar la pantalla de 360 px");
    check((await p.$$eval("#alcEd [data-ap]", (e) => e.filter((x) => x.checked).map((x) => x.dataset.ap).join())) === "pred_a1,pred_a2,pred_b", "si se quiere ajustar a qué corresponde, parte con todos sus predios marcados, no solo el último");
    await p.locator("#dlg").screenshot({ path: path.join(OUT, "1_registro_de_un_recorrido.png") }); await p.click("#cerrar");

    // ---------- 2. recorrido nuevo con nota, cierre a medias y un solo guardado al final ----------
    await en(p, "pred_a1", "sec_a1-1"); await foto(p); await p.fill("#texto", "Hay que eliminar brotes."); await p.click('[data-s="sec_a1-7"]'); await foto(p); await en(p, "pred_a2"); await foto(p);
    await sleep(600); await p.evaluate(() => window.__fp.esperar()); await p.reload(); await p.waitForFunction(() => /recuperó/.test(document.getElementById("msg").textContent));
    await en(p, "pred_b", "sec_b-2"); await foto(p); const r = await guardar(p);
    check(lugares(r) === ESPERADO && await titulo(p, r.id) === NOMBRE, "un solo guardado al final: todos los predios en el nombre, aunque la app se haya cerrado a medias", await titulo(p, r.id));
    check(r.original.texto_captura.contexto.predio.id === "pred_a1" && r.original.texto_captura.contexto.sector.id === "sec_a1-1" && Math.abs(r.original.texto_captura.gps.lat + 33.05) < 0.01, "la nota queda donde se escribió, con su GPS, no en el último predio");
    check(/Un solo registro con sus lugares/.test(await p.textContent("#msg")), "al guardar se confirma a qué lugares corresponde");
    check(r.lecturas.length === 1 && !JSON.stringify(r.lecturas).includes('"S2"'), "el borrador no se atribuye al sector del último predio");
    await p.locator("#lista").screenshot({ path: path.join(OUT, "2_lista.png") });

    // ---------- 3. aviso de GPS: cada posición enseña su predio ----------
    for (let i = 0; i < 2; i++) { await recorrido(p); await guardar(p); }
    check(await p.evaluate(async (g) => (await window.__fp.revisarLugar("pred_b", { lat: g.latitude, lon: g.longitude })) === null, LUGAR.pred_b), "el GPS del recorrido no confunde el lugar del último predio");
    const av = await p.evaluate(async (g) => window.__fp.revisarLugar("pred_b", { lat: g.latitude, lon: g.longitude }), LUGAR.pred_a1);
    check(av && av.sugerido && av.sugerido.id === "pred_a1", "y si se elige el predio equivocado sugiere el correcto", JSON.stringify(av));

    // ---------- 4. lo que no debe cambiar ----------
    await en(p, "pred_a1", "sec_a1-2"); await foto(p); const u = await guardar(p);
    check(await titulo(p, u.id) === "Alerce 1 · S2" && !u.alcances, "un solo predio y sector: igual que siempre", await titulo(p, u.id));
    await en(p, "pred_a1", "sec_a1-1"); await p.fill("#texto", "Nota sola."); await en(p, "pred_b", "sec_b-1"); const s = await guardar(p);
    check(await titulo(p, s.id) === "Boldo · S1" && s.original.texto_captura.contexto.predio.id === "pred_b", "una nota sola queda en el predio elegido al guardar (se puede corregir antes)");

    // ---------- 5. recorrido y reunión en el mismo guardado ----------
    await p.selectOption("#predio", "varios"); await p.click('[data-at="lugares"]'); await p.check('[data-ap="pred_a1"]'); await p.check('[data-ap="pred_a2"]'); await foto(p);
    await en(p, "pred_b", "sec_b-2"); await foto(p); const m = await guardar(p);
    check(m.alcances?.length === 1 && m.alcances[0].lugares.map((l) => l.id).join() === "pred_a1,pred_a2" && await titulo(p, m.id) === "Boldo (S2) + Alerce 1 + Alerce 2", "una foto de varios predios y otra de uno: no se pierde la asociación de la primera", await titulo(p, m.id));
    await abrirReg(p, m.id); await p.click("#alcBox summary"); await p.click('#alcEd [data-at="general"]'); await p.click("#gAlc"); await p.waitForFunction(() => /Asociado a/.test((document.getElementById("dmsg") || {}).textContent)); await p.click("#cerrar");
    check(await titulo(p, m.id) === "General (sin predio)", "lo que el asesor clasifica después manda en el nombre");
    await p.evaluate(() => localStorage.removeItem("fp-sel")); await p.reload(); await p.waitForFunction(() => window.__fp && document.getElementById("resumen").textContent);
    check(await p.$eval("#predio", (e) => e.value) === "", "un día nuevo parte sin predio elegido"); await foto(p); await en(p, "pred_a1"); await foto(p); await en(p, "pred_b"); await foto(p); const x = await guardar(p);
    check(await titulo(p, x.id) === "Alerce 1 + Boldo + algo sin predio elegido" && x.original.archivos[0].captura.contexto.predio.id === "", "lo capturado antes de elegir predio no se atribuye al último: se avisa", await titulo(p, x.id));

    // ---------- 6. respaldo para la prueba del adaptador, y vuelta atrás ----------
    const b64 = await p.evaluate(async () => { const { zip } = await window.__fp.crearPaquete(); let t = ""; for (const b of new Uint8Array(await zip.arrayBuffer())) t += String.fromCharCode(b); return btoa(t); });
    fs.writeFileSync(path.join(OUT, "recorrido_sintetico.zip"), Buffer.from(b64, "base64")); const todos = JSON.stringify(await regs(p));
    await A.c.close(); await parar(srv); srv = await servir(ANT); A = await abrir("a"); p = A.p;
    check(JSON.stringify(await regs(p)) === todos, "si se vuelve a la versión anterior no se pierde nada");
    await abrirReg(p, m.id); check(await p.isVisible("#dlg h2"), "y los registros nuevos se abren");
  } catch (e) { check(false, "la prueba se interrumpió", e.stack); }
  finally { if (A) await A.c.close().catch(() => {}); if (srv) await parar(srv); }
  check(!errores.length, "sin errores de JavaScript", errores.join(" | "));
  console.log(`\n${ok}/${ok + mal} pruebas de un recorrido con un solo guardado`); process.exit(mal ? 1 : 0);
})();
