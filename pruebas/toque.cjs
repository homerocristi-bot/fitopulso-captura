// Evento de un toque («tocar», 11-12-2026): «Revisé trampa» con hora, GPS y predio/sector del momento, sin texto ni conexión;
// anular sin borrar; acciones propias desde la ficha; respaldo y recuperación; actualización sin perder lo del teléfono. Solo datos sintéticos.
// Uso: node pruebas/toque.cjs <dir-version-anterior> <carpeta-salida>
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), crypto = require("crypto"), os = require("os");
const { spawn, execFileSync } = require("child_process");
const NUEVA = path.resolve(__dirname, ".."), ANTERIOR = path.resolve(process.argv[2]), OUT = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), "fp-toque-")));
fs.mkdirSync(OUT, { recursive: true });
const URL_APP = "http://localhost:8091/";
let ok = 0, mal = 0;
const check = (c, n, det = "") => { if (c) ok++; else mal++; console.log(`${c ? "PASA" : "FALLA"} · ${n}${det !== "" ? " · " + det : ""}`); };
const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let srv = null;
function servir(dir) { if (srv) srv.kill(); srv = spawn("python3", ["-m", "http.server", "8091", "--bind", "127.0.0.1"], { cwd: dir, stdio: "ignore" }); return sleep(900); }
(async () => {
  const ficha = { formato: "fitopulso-ficha-v1", generada: "2026-12-11T12:00:00Z", origen: "ng.lugares (sintético de prueba)",
    predios: [{ id: "pred_prueba-1", nombre: "Predio Prueba Uno", org_id: "emp_prueba", sectores: [1, 2, 3].map((n) => ({ id: "sec_prueba-" + n, n: "Sector " + n, d: "" })) }] };
  const fFicha = path.join(OUT, "ficha_prueba.json"); fs.writeFileSync(fFicha, JSON.stringify(ficha, null, 1));
  const fFicha2 = path.join(OUT, "ficha_prueba_acciones.json");
  fs.writeFileSync(fFicha2, JSON.stringify({ ...ficha, acciones: [{ id: "riego-abierto", n: "Abrí riego" }, { id: "riego-cerrado", n: "Cerré riego" }, { n: "sin id" }] }, null, 1));
  const ctx = await chromium.launchPersistentContext(path.join(OUT, "perfil"), { viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, locale: "es-CL",
    acceptDownloads: true, permissions: ["geolocation"], geolocation: { latitude: -33.1111, longitude: -71.2222, accuracy: 7 } });
  const page = ctx.pages()[0] || await ctx.newPage(); const errores = [];
  page.on("pageerror", (e) => errores.push(e.message));
  const regs = () => page.evaluate(() => window.__fp.allRegs());
  try {
    // 1. versión anterior con un registro
    await servir(ANTERIOR);
    await page.goto(URL_APP); await page.waitForFunction(() => navigator.serviceWorker.ready.then(() => true));
    await page.reload(); await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    const vAnt = await page.textContent("#ver");
    // desde 2026.12.15-1 la versión anterior tampoco trae predio por defecto
    if (!(await page.inputValue("#predio"))) await page.selectOption("#predio", { index: 1 });
    await page.fill("#texto", "Registro anterior sintético: trampa con 3 capturas."); await page.click("#guardar");
    await page.waitForFunction(() => /Guardado y verificado/.test(document.getElementById("msg").textContent));
    const antes = await regs();
    // 2. actualización
    await servir(NUEVA);
    await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update()));
    await page.waitForSelector("#actualizar", { timeout: 20000 }); await page.click("#actualizar");
    await page.waitForFunction((v) => document.getElementById("ver").textContent !== v, vAnt, { timeout: 20000 });
    const vN = await page.textContent("#ver");
    const desp = await regs();
    check(vN === require("fs").readFileSync(require("path").join(__dirname, "..", "app.js"), "utf8").match(/VERSION = "([^"]+)"/)[1] && JSON.stringify(antes) === JSON.stringify(desp), "actualiza desde la versión del teléfono sin cambiar lo guardado", `${vAnt} → ${vN}`);
    const botones = await page.$$eval("#toques [data-toque]", (b) => b.map((x) => x.textContent.trim()));
    check(botones.length === 1 && /Revisé trampa/.test(botones[0]), "aparece el botón «Revisé trampa» bajo Dictar/Foto", botones.join(","));
    // 3. con ficha: un toque en el sector 3
    await page.evaluate(() => { const d = document.getElementById("diag"); d.open = true; d.querySelector("details.more").open = true; }); await page.setInputFiles("#fFicha", fFicha);
    await page.waitForFunction(() => /Ficha cargada/.test(document.getElementById("fichaMsg").textContent));
    await page.waitForTimeout(1500); await page.selectOption("#predio", "pred_prueba-1"); await page.click('[data-s="sec_prueba-3"]');
    await page.click('[data-toque="revise-trampa"]');
    await page.waitForFunction(() => /Registrado/.test(document.getElementById("toqueMsg").textContent));
    let rs = await regs(); const t1 = rs.find((r) => r.tipo === "evento");
    const e1 = t1?.original.evento;
    check(e1 && e1.accion === "Revisé trampa" && e1.accion_id === "revise-trampa" && e1.capturado_en && e1.origen === "toque_app",
      "un toque = un registro con la acción y la hora, sin escribir nada");
    check(e1 && e1.gps?.precision_m === 7 && e1.contexto.predio.id === "pred_prueba-1" && e1.contexto.sector.id === "sec_prueba-3" && t1.predio.canonico && t1.ubicacion === null,
      "lleva GPS y precisión de ese momento y el predio/sector canónico elegido (S3)", JSON.stringify(e1?.gps));
    check(t1 && t1.original.sha256_evento === sha(JSON.stringify(e1)), "el toque queda con su huella SHA-256 (original inmutable)");
    check(/Toque registrado/.test(await page.textContent("#lista")) && /Revisé trampa/.test(await page.textContent("#lista")), "en «Registros» se ve «Revisé trampa» como toque registrado");
    check(rs.length === 2 && !t1.lecturas.length, "no inventa borrador ni lectura para un toque");
    // 4. anular sin borrar
    await page.click("#deshacerToque"); await page.waitForFunction(() => /anulado/.test(document.getElementById("toqueMsg").textContent));
    rs = await regs(); const t1b = rs.find((r) => r.id === t1.id);
    check(t1b.anulaciones.length === 1 && JSON.stringify(t1b.original) === JSON.stringify(t1.original) && t1b.rev === 2,
      "«Anular» agrega una capa de anulación; el toque original no se borra ni cambia");
    await page.click(`[data-open="${t1.id}"]`); await page.waitForSelector("#dlg[open]");
    check(/Anulado el/.test(await page.textContent("#dlgIn")) && !(await page.$("#anularToque")), "la ficha del toque muestra que fue anulado (no se puede anular dos veces)");
    await page.click("#cerrar");
    // 5. sin señal y sin GPS
    await ctx.setOffline(true); await ctx.clearPermissions(); await ctx.setGeolocation(null).catch(() => {});
    await page.reload(); await page.waitForSelector("#toques [data-toque]");
    // desde 2026.12.15-1, al reabrir el mismo día se conserva el sector elegido; tiene que verse antes de tocar
    check(/Sector 3/.test(await page.textContent("#franjaTxt")), "al reabrir el mismo día sigue elegido el Sector 3 y se ve en la franja de arriba", await page.textContent("#franjaTxt"));
    await page.click('[data-toque="revise-trampa"]'); await page.waitForFunction(() => /Registrado/.test(document.getElementById("toqueMsg").textContent));
    rs = await regs(); const t2 = rs.filter((r) => r.tipo === "evento").find((r) => r.id !== t1.id);
    check(t2 && !t2.original.evento.gps && t2.original.evento.gps_estado && /sin GPS/.test(await page.textContent("#toqueMsg")),
      "sin señal y sin permiso de GPS el toque se registra igual, rotulado «sin GPS»", t2?.original.evento.gps_estado);
    check(t2?.sector.id === "sec_prueba-3" && /Sector 3/.test(await page.textContent("#toqueMsg")), "el aviso del toque dice en qué sector quedó, con «Anular» al lado");
    await ctx.setOffline(false);
    // 6. acciones propias desde la ficha
    await page.evaluate(() => { const d = document.getElementById("diag"); d.open = true; d.querySelector("details.more").open = true; }); await page.setInputFiles("#fFicha", fFicha2);
    await page.waitForFunction(() => /Ficha cargada/.test(document.getElementById("fichaMsg").textContent));
    const b2 = await page.$$eval("#toques [data-toque]", (b) => b.map((x) => x.dataset.toque));
    check(JSON.stringify(b2) === '["riego-abierto","riego-cerrado"]', "la ficha puede traer otras acciones (las mal formadas se ignoran)", b2.join(","));
    await page.selectOption("#predio", "pred_prueba-1"); // la ficha nueva deja el predio sin elegir
    await page.click('[data-toque="riego-abierto"]'); await page.waitForFunction(() => /Abrí riego/.test(document.getElementById("toqueMsg").textContent));
    // 7. respaldo, borrado y recuperación (y volver a importar el mismo paquete)
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#exportar")]);
    const zip = path.join(OUT, "respaldo_toque.zip"); await dl.saveAs(zip);
    const sumas = execFileSync("bash", ["-c", `cd ${OUT} && rm -rf z && mkdir z && cd z && unzip -q ../respaldo_toque.zip && sha256sum -c --quiet SHA256SUMS && echo OK`]).toString().trim();
    const man = JSON.parse(fs.readFileSync(path.join(OUT, "z/manifiesto.json")));
    check(sumas === "OK" && man.registros.length === 4, "el paquete de respaldo lleva los 3 toques y el registro anterior, y se verifica con sha256sum", man.registros.length);
    const todos = await regs();
    await page.evaluate(() => { document.getElementById("diag").open = true; }); await page.click("#borrarTodo"); await page.fill("#confBorrar", "BORRAR"); await page.click("#okBorrar");
    await page.waitForFunction(() => window.__fp.allRegs().then((r) => r.length === 0));
    await page.setInputFiles("#fImport", zip); await page.waitForFunction(() => /Recuperación verificada/.test(document.getElementById("respMsg").textContent), null, { timeout: 20000 });
    const norm = (x) => JSON.stringify(x.map((r) => ({ id: r.id, original: r.original, anul: r.anulaciones || null })).sort((a, b) => a.id.localeCompare(b.id)));
    const rec = await regs();
    check(norm(todos) === norm(rec), "recuperado desde el paquete: toques, anulación y registro anterior idénticos");
    await page.setInputFiles("#fImport", zip); await page.waitForFunction(() => /4 ya estaban/.test(document.getElementById("respMsg").textContent), null, { timeout: 20000 });
    check(norm(await regs()) === norm(rec), "importar dos veces el mismo paquete no duplica nada (incluye registros antiguos sin capa de anulación)");
    check(errores.length === 0, "sin errores de JavaScript", errores.join(" | "));
  } catch (e) { check(false, "la prueba no terminó", e.message); }
  finally { await ctx.close(); if (srv) srv.kill(); }
  console.log(`\n${ok}/${ok + mal} pruebas del toque · evidencias en ${OUT}`); process.exit(mal ? 1 : 0);
})();
