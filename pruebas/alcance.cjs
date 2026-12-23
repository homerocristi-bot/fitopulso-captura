// Alcance de los registros (22-12-2026): un registro puede ser de un predio, de varios, de sectores de varios predios, general o
// quedar sin asignar y clasificarse después. Siempre un solo registro, con el original intacto. Solo datos sintéticos.
// Origen: reuniones que abarcan varios campos y notas que no son de ningún predio.
// Uso: node pruebas/alcance.cjs <carpeta con la versión anterior> [carpeta-salida]
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), os = require("os");
const { spawn } = require("child_process");
const APP = path.resolve(__dirname, ".."), ANT = path.resolve(process.argv[2]), OUT = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), "fp-alcance-")));
fs.mkdirSync(OUT, { recursive: true });
const PUERTO = 8098, URL_APP = `http://localhost:${PUERTO}/`;
let ok = 0, mal = 0;
const check = (c, n, det = "") => { if (c) ok++; else mal++; console.log(`${c ? "PASA" : "FALLA"} · ${n}${det !== "" ? " · " + det : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const servir = async (dir) => { const s = spawn("python3", ["-m", "http.server", String(PUERTO), "--bind", "127.0.0.1"], { cwd: dir, stdio: "ignore" }); await sleep(900); return s; };
const parar = async (s) => { s.kill(); await sleep(400); };
const sectores = (p, ns) => ns.map((n) => ({ id: `sec_${p}-${n}`, n: "S" + n, d: "" }));
const ficha = { formato: "fitopulso-ficha-v1", generada: "2026-12-22T10:00:00Z", origen: "sintético de prueba", predios: [
  { id: "pred_a1", nombre: "Alerce 1", org_id: "emp_a", sectores: sectores("a1", [1, 2, 7]) }, { id: "pred_a2", nombre: "Alerce 2", org_id: "emp_a", sectores: sectores("a2", [9, 10]) },
  { id: "pred_a3", nombre: "Alerce 3", org_id: "emp_a", sectores: sectores("a3", [15]) }, { id: "pred_b", nombre: "Boldo", org_id: "emp_b", sectores: sectores("b", [1, 2]) }] };
const fFicha = path.join(OUT, "ficha.json"); fs.writeFileSync(fFicha, JSON.stringify(ficha));
const LABOR = "Hay que eliminar brotes y aplicar azufre";

(async () => {
  const errores = [];
  const abrir = async (perfil, extra) => {
    const c = await chromium.launchPersistentContext(path.join(OUT, perfil), { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, locale: "es-CL", acceptDownloads: true, permissions: ["geolocation"], geolocation: { latitude: -33.05, longitude: -71.2, accuracy: 8 }, ...extra });
    if (extra) await c.route("**/*", (r) => r.continue()); // sin caché HTTP: al cambiar de versión se lee la nueva
    const p = c.pages()[0] || await c.newPage(); p.on("pageerror", (e) => errores.push(e.message)); return { c, p };
  };
  const ir = async (p) => { await p.goto(URL_APP); await p.waitForFunction(() => window.__fp && document.getElementById("predio").options.length > 0 && document.getElementById("resumen").textContent); };
  const cargarFicha = async (p) => { await p.setInputFiles("#fFicha", fFicha); await p.waitForFunction(() => /Ficha cargada/.test(document.getElementById("fichaMsg").textContent)); };
  const regs = (p) => p.evaluate(async () => (await window.__fp.allRegs()).sort((a, b) => a.creado.localeCompare(b.creado)));
  const guardar = async (p, texto) => { const n = (await regs(p)).length; await p.fill("#texto", texto); await p.click("#guardarBar"); for (let i = 0; i < 100 && (await regs(p)).length === n; i++) await sleep(50); await p.waitForFunction(() => /Guardado y verificado/.test(document.getElementById("msg").textContent)); return (await regs(p)).pop(); };
  const abrirReg = async (p, id) => { if (!(await p.$(`[data-open="${id}"]`))) await p.click("#histSum"); await p.click(`[data-open="${id}"]`); await p.waitForSelector("#dlg[open]"); };
  const ultimo = (r) => r.alcances[r.alcances.length - 1];
  let srv, A;
  try {
    srv = await servir(APP); A = await abrir("a"); let p = A.p; await ir(p); await cargarFicha(p);

    // ---------- 1. captura con cada alcance ----------
    await p.selectOption("#predio", "pred_a1"); await p.click('[data-s="sec_a1-2"]');
    const r1 = await guardar(p, LABOR + ".");
    check(r1.predio.id === "pred_a1" && r1.sector.id === "sec_a1-2" && !r1.alcances && r1.lecturas.length === 1, "un predio y un sector: el registro es igual que antes (sin capa de alcance, con su borrador)");

    await p.selectOption("#predio", "varios");
    check(/^Sin asignar$/.test(await p.textContent("#franjaTxt")), "al elegir la opción nueva parte en «Sin asignar», visible en la franja", await p.textContent("#franjaTxt"));
    const r2 = await guardar(p, "Idea por investigar: " + LABOR + ".");
    check(ultimo(r2).tipo === "sin_asignar" && r2.predio.id === "otro", "sin asignar: se guarda de inmediato y no cae en ningún predio");
    check(/1 registro\(s\) sin asignar/.test(await p.textContent("#resumen")), "la lista avisa cuántos quedan sin asignar");

    await p.click('[data-at="general"]');
    const r3 = await guardar(p, "Aclaración para todos: " + LABOR + ".");
    check(ultimo(r3).tipo === "general" && !ultimo(r3).lugares.length, "general: queda sin predio, para todos");

    await p.click('[data-at="lugares"]');
    for (const x of ["pred_a1", "pred_a2", "pred_a3"]) await p.check(`[data-ap="${x}"]`);
    await p.fill("[data-ao]", "Campo Nuevo");
    await p.screenshot({ path: path.join(OUT, "1_captura_varios_predios.png"), fullPage: false });
    await p.locator("#h-predio").scrollIntoViewIfNeeded(); await p.locator("#sectores").screenshot({ path: path.join(OUT, "2_selector_varios.png") });
    check((await p.evaluate(() => document.documentElement.scrollWidth)) <= 360, "el selector no ensancha la pantalla de 360 px");
    const n0 = (await regs(p)).length;
    await p.setInputFiles("#fFoto", { name: "f.jpg", mimeType: "image/jpeg", buffer: Buffer.from("foto-sintetica") });
    const r4 = await guardar(p, "Reunión (sintética). " + LABOR + "."); const a4 = ultimo(r4);
    check((await regs(p)).length === n0 + 1, "reunión de 4 unidades: UN solo registro");
    check(a4.lugares.map((l) => l.id).join() === "pred_a1,pred_a2,pred_a3" && a4.por_confirmar.join() === "Campo Nuevo" && a4.lugares.every((l) => l.org_id === "emp_a"), "queda asociado a los 3 predios con su identidad oficial, y el campo sin ficha «por confirmar»");
    check(await p.evaluate(async (h) => !!(await window.__fp.getOrig(h)), r4.original.archivos[0].sha256) && r4.original.archivos.length === 1, "la foto se guarda una vez");
    check(r2.lecturas.length + r3.lecturas.length + r4.lecturas.length === 0, "sin asignar, general y varios: el texto «hay que eliminar brotes y aplicar azufre» NO se convierte en labores");

    await p.click('[data-at="lugares"]'); await p.fill("[data-ao]", ""); await p.uncheck('[data-ap="pred_a3"]'); await p.uncheck('[data-ap="pred_a2"]');
    await p.click('[data-as="sec_a1-7"]'); await p.click('[data-as="sec_a1-1"]'); await p.check('[data-ap="pred_b"]'); await p.click('[data-as="sec_b-2"]');
    const r5 = await guardar(p, "Observación en sectores de dos agricultores.");
    check(ultimo(r5).lugares.map((l) => l.id + ":" + l.sectores.map((s) => s.n)).join(" ") === "pred_a1:S1,S7 pred_b:S2", "sectores de varios predios y agricultores", await p.textContent("#franjaTxt"));

    await p.uncheck('[data-ap="pred_a1"]'); await p.uncheck('[data-ap="pred_b"]');
    const r6 = await guardar(p, "Elegí «predios» pero no marqué ninguno.");
    check(ultimo(r6).tipo === "sin_asignar", "si no se marca ninguno no se bloquea ni se adivina: queda sin asignar");

    // ---------- 2. sin señal, cierre y recuperación de la captura en curso ----------
    await p.waitForFunction(() => navigator.serviceWorker.controller || navigator.serviceWorker.ready.then(() => false)); await p.reload(); await p.waitForFunction(() => window.__fp);
    for (let i = 0; i < 40 && !(await p.evaluate(() => !!navigator.serviceWorker.controller)); i++) await sleep(100);
    await parar(srv); srv = null; await A.c.setOffline(true);
    await p.reload(); await p.waitForFunction(() => window.__fp && document.getElementById("resumen").textContent);
    check(await p.$eval("#predio", (e) => e.value) === "varios", "sin señal la app abre y conserva la elección del día");
    await p.click('[data-at="lugares"]'); await p.check('[data-ap="pred_a2"]'); await p.check('[data-ap="pred_b"]');
    await p.fill("#texto", "Nota a medio escribir"); await sleep(700); await p.evaluate(() => window.__fp.esperar());
    await p.evaluate(() => localStorage.removeItem("fp-sel")); await p.reload(); await p.waitForFunction(() => /recuperó/.test(document.getElementById("msg").textContent));
    check(await p.textContent("#franjaTxt") === "Alerce 2 + Boldo" && await p.inputValue("#texto") === "Nota a medio escribir", "sin señal, si la app se cierra se recupera la nota con sus predios", await p.textContent("#franjaTxt"));
    const r7 = await guardar(p, "Nota a medio escribir, terminada sin señal.");
    check(ultimo(r7).lugares.length === 2, "sin señal se guarda con varios predios");

    // ---------- 3. clasificar después ----------
    const antes = JSON.stringify(r2.original), total = (await regs(p)).length;
    await abrirReg(p, r2.id); check(await p.$eval("#alcBox", (e) => e.open), "un registro sin asignar se abre con «¿A qué corresponde?» desplegado");
    await p.locator("#dlg").screenshot({ path: path.join(OUT, "3_clasificar_despues.png") });
    await p.click('#alcEd [data-at="lugares"]'); await p.check('#alcEd [data-ap="pred_a1"]'); await p.check('#alcEd [data-ap="pred_a2"]'); await p.click("#gAlc");
    await p.waitForFunction(() => /Asociado a/.test((document.getElementById("dmsg") || {}).textContent)); await p.click("#cerrar");
    let c2 = (await regs(p)).find((r) => r.id === r2.id);
    check(c2.alcances.length === 2 && c2.alcances[0].tipo === "sin_asignar" && ultimo(c2).lugares.length === 2 && c2.rev === r2.rev + 1, "clasificar sin señal agrega una capa y conserva la anterior (historia completa)");
    check(JSON.stringify(c2.original) === antes && (await regs(p)).length === total, "el original no cambia y no aparece otro registro");
    check(c2.lecturas.length === 0, "asociado a varios predios sigue sin generar labores");
    await abrirReg(p, r2.id); await p.click("#alcBox summary"); await p.uncheck('#alcEd [data-ap="pred_a2"]'); await p.click('#alcEd [data-as="sec_a1-2"]'); await p.click("#gAlc");
    await p.waitForFunction(() => /Asociado a/.test((document.getElementById("dmsg") || {}).textContent)); await p.click("#cerrar");
    c2 = (await regs(p)).find((r) => r.id === r2.id);
    check(c2.lecturas.length === 1 && c2.revisiones.length === 0, "recién cuando el asesor lo asocia a UN predio aparece el borrador de siempre, para revisar (nada aprobado solo)");
    // un registro normal también se puede ampliar
    await abrirReg(p, r1.id); await p.click("#alcBox summary");
    check(await p.isChecked('#alcEd [data-ap="pred_a1"]') && await p.$eval('#alcEd [data-as="sec_a1-2"]', (e) => e.getAttribute("aria-pressed")) === "true", "un registro normal muestra su predio y sector como punto de partida");
    await p.check('#alcEd [data-ap="pred_b"]'); await p.click("#gAlc"); await p.waitForFunction(() => /Asociado a/.test((document.getElementById("dmsg") || {}).textContent)); await p.click("#cerrar");
    const c1 = (await regs(p)).find((r) => r.id === r1.id);
    check(c1.predio.id === "pred_a1" && c1.lecturas.length === 1 && ultimo(c1).lugares.length === 2, "ampliarlo a otro predio conserva el predio original y su borrador");
    await p.locator("#lista").screenshot({ path: path.join(OUT, "4_lista.png") });

    // ---------- 4. respaldo, recuperación y unión de copias ----------
    const zip = path.join(OUT, "respaldo_sintetico.zip");
    const b64 = await p.evaluate(async () => { const { zip } = await window.__fp.crearPaquete(); const u = new Uint8Array(await zip.arrayBuffer()); let s = ""; for (const b of u) s += String.fromCharCode(b); return btoa(s); });
    fs.writeFileSync(zip, Buffer.from(b64, "base64")); const todos = await regs(p); await A.c.close(); A = null;
    srv = await servir(APP); A = await abrir("b"); p = A.p; await ir(p);
    const importar = async (pg, f) => { await pg.setInputFiles("#fImport", f); await pg.waitForFunction(() => /Recuperación verificada|No se pudo|rechazado/.test(document.getElementById("respMsg").textContent)); return pg.textContent("#respMsg"); };
    const m = await importar(p, zip); const rec = await regs(p);
    check(/Recuperación verificada/.test(m) && rec.length === todos.length && JSON.stringify(rec.map((r) => r.alcances || null)) === JSON.stringify(todos.map((r) => r.alcances || null)), "respaldo → otro teléfono: vuelven todos los registros con todos sus alcances", `${rec.length} registros`);
    const m2 = await importar(p, zip); check(/0 nuevo\(s\), 0 actualizado\(s\)/.test(m2), "recuperar dos veces no duplica");
    await A.c.close(); A = null; await parar(srv); srv = null;

    // ---------- 5. actualización desde la versión anterior y vuelta atrás ----------
    const X = { serviceWorkers: "block" };
    srv = await servir(ANT); A = await abrir("c", X); p = A.p; await ir(p); const vAnt = await p.evaluate(() => window.__fp.VERSION); await cargarFicha(p);
    await p.selectOption("#predio", "otro"); const v1 = await guardar(p, "Reunión (sintética), abarca Alerce 1, Alerce 2, Alerce 3 y Campo Nuevo.");
    await p.selectOption("#predio", "pred_b"); const v2 = await guardar(p, "Riego normal en Boldo.");
    await A.c.close(); await parar(srv); srv = await servir(APP); A = await abrir("c", X); p = A.p; await ir(p);
    check(JSON.stringify(await regs(p)) === JSON.stringify([v1, v2]), "al actualizar desde la versión anterior los registros quedan idénticos", `${vAnt} → ${await p.evaluate(() => window.__fp.VERSION)}`);
    await abrirReg(p, v1.id); await p.click("#alcBox summary"); await p.click('#alcEd [data-at="lugares"]');
    for (const x of ["pred_a1", "pred_a2", "pred_a3"]) await p.check(`#alcEd [data-ap="${x}"]`); await p.fill("#alcEd [data-ao]", "Campo Nuevo"); await p.click("#gAlc");
    await p.waitForFunction(() => /Asociado a/.test((document.getElementById("dmsg") || {}).textContent)); await p.click("#cerrar");
    const w1 = (await regs(p)).find((r) => r.id === v1.id);
    check(ultimo(w1).lugares.length === 3 && JSON.stringify(w1.original) === JSON.stringify(v1.original), "una reunión grabada HOY con «Otro predio» se puede asociar después a las 4 unidades, sin tocar el original");
    await p.selectOption("#predio", "varios"); await p.click('[data-at="general"]'); const w3 = await guardar(p, "General, antes de volver atrás."); const total5 = await regs(p);
    await A.c.close(); await parar(srv); srv = await servir(ANT); A = await abrir("c", X); p = A.p; await ir(p);
    check(JSON.stringify(await regs(p)) === JSON.stringify(total5), "si se vuelve a la versión anterior no se pierde nada (los alcances siguen guardados)");
    const conoce = await p.$eval("#predio", (e) => [...e.options].some((o) => o.value === "varios")); // desde 2026.12.23-u5 la «anterior» ya conoce la opción y la conserva en el día
    check(await p.$eval("#predio", (e) => e.value) === (conoce ? "varios" : ""), "la versión anterior no asume ningún predio", conoce ? "conserva «Varios predios…»" : "pide elegirlo");
    await abrirReg(p, w3.id); check(/General, antes de volver atrás/.test(await p.textContent("#dlgIn")), "la versión anterior abre también los registros nuevos"); await p.click("#cerrar");
    await p.selectOption("#predio", "pred_b"); await guardar(p, "Sigo trabajando en la versión anterior."); check((await regs(p)).length === total5.length + 1, "y sigue capturando");
    check(errores.length === 0, "sin errores de JavaScript en la página", errores.join(" | "));
  } catch (e) { check(false, "la prueba terminó por un error", e.stack.split("\n").slice(0, 4).join(" | ")); }
  finally { if (A) await A.c.close(); if (srv) srv.kill(); console.log(`\n${ok} pasan, ${mal} fallan · salida: ${OUT}`); process.exit(mal ? 1 : 0); }
})();
