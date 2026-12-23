// Etiquetas QR/NFC (FP-ID-06, D1): la dirección …/#e=<prefijo>.<código> abre la ficha del recurso (colmena, trampa, punto)
// desde la ficha del teléfono, sin conexión; la etiqueta fija el predio (evita el predio equivocado); registrar un toque deja
// el id canónico del recurso; código o predio desconocidos no se inventan; la demostración (PD) no guarda nada. Solo datos sintéticos.
// Uso: node pruebas/resolver.cjs [carpeta-salida]
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), crypto = require("crypto"), os = require("os");
const { spawn } = require("child_process");
const APP = path.resolve(__dirname, ".."), OUT = path.resolve(process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), "fp-resolver-")));
fs.mkdirSync(OUT, { recursive: true });
const URL_APP = "http://localhost:8096/";
let ok = 0, mal = 0;
const check = (c, n, det = "") => { if (c) ok++; else mal++; console.log(`${c ? "PASA" : "FALLA"} · ${n}${det !== "" ? " · " + det : ""}`); };
const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// 1. funciones puras (Node)
const R = require(path.join(APP, "resolver.js"));
check(JSON.stringify(R.parsear("#e=qx1.s2-c1")) === JSON.stringify({ prefijo: "QX1", codigo: "S2-C1", sector: "S2", tipo: "colmena" }), "lee #e=<prefijo>.<código> (mayúsculas o minúsculas)");
check(R.parsear("#vincular=abcdefghijklmnopqrstuvwxyz") === null && R.parsear("#e=QX1.S2-X1") === null && R.parsear("#e=QX1") === null && R.parsear("") === null, "ignora #vincular= y direcciones mal formadas");
check(R.parsear("#e=QX1.S12-T3").tipo === "trampa" && R.parsear("#e=QX1.S1-P2").tipo === "punto", "C = colmena, T = trampa, P = punto");
check(R.prefijoValido("PD") === null && R.prefijoValido("qx1") === "QX1" && R.prefijoValido("muy-largo") === null, "PD queda reservado a la demostración");
const dup = R.resolver([{ prefijo: "AA", sectores: [] }, { prefijo: "AA", sectores: [] }], R.parsear("#e=AA.S1-C1"));
check(dup.estado === "sin_predio" && dup.multiples, "un prefijo repetido en la ficha no se adivina");

let srv = null;
function servir(dir) { if (srv) srv.kill(); srv = spawn("python3", ["-m", "http.server", "8096", "--bind", "127.0.0.1"], { cwd: dir, stdio: "ignore" }); return sleep(900); }
(async () => {
  const sect = (pre, n) => ({ id: `sec_${pre}-${n}`, n: "S" + n, d: "" });
  const ficha = { formato: "fitopulso-ficha-v1", generada: "2026-12-17T12:00:00Z", origen: "registro de identidades (sintético de prueba)",
    predios: [
      { id: "pred_prueba-1", nombre: "Predio Prueba Uno", org_id: "emp_prueba", prefijo: "qx1", sectores: [sect("p1", 1), { ...sect("p1", 2), recursos: [
        { id: "rec_prueba-c1", codigo: "S2-C1", tipo: "colmena", desde: "2026-12-21" },
        { id: "rec_prueba-t1", codigo: "s2-t1", desde: "2026-12-21" },
        { id: "rec_prueba-p1", codigo: "S2-P1" },
        { codigo: "S2-C2" }, { id: "rec_malo", codigo: "colmena 2" }] }, sect("p1", 3)] },
      { id: "pred_prueba-2", nombre: "Predio Prueba Dos", org_id: "emp_prueba", prefijo: "QX2", sectores: [sect("p2", 1), sect("p2", 2)] },
      { id: "pred_prueba-3", nombre: "Predio Prueba Tres", org_id: "emp_prueba", prefijo: "PD", sectores: [sect("p3", 1)] }] };
  const fFicha = path.join(OUT, "ficha_prueba.json"); fs.writeFileSync(fFicha, JSON.stringify(ficha, null, 1));
  fs.rmSync(path.join(OUT, "perfil"), { recursive: true, force: true }); // siempre un teléfono «nuevo»
  const ctx = await chromium.launchPersistentContext(path.join(OUT, "perfil"), { viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, locale: "es-CL",
    permissions: ["geolocation"], geolocation: { latitude: -33.1111, longitude: -71.2222, accuracy: 6 } });
  const page = ctx.pages()[0] || await ctx.newPage(); const errores = [];
  page.on("pageerror", (e) => errores.push(e.message));
  const regs = () => page.evaluate(() => window.__fp.allRegs());
  const abrir = async (h) => { await page.goto(URL_APP + "#e=" + h); await page.waitForFunction(() => window.__fp && !document.getElementById("etiqueta").hidden, null, { timeout: 15000 }); };
  try {
    await servir(APP);
    await page.goto(URL_APP); await page.waitForFunction(() => navigator.serviceWorker.ready.then(() => true));
    await page.reload(); await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    check(await page.isHidden("#etiqueta"), "sin etiqueta, la app se abre como siempre (panel oculto)");
    // 2. ficha con prefijos y recursos
    await page.evaluate(() => { const d = document.getElementById("diag"); d.open = true; d.querySelector("details.more").open = true; }); await page.setInputFiles("#fFicha", fFicha);
    await page.waitForFunction(() => /Ficha cargada/.test(document.getElementById("fichaMsg").textContent));
    const f = await page.evaluate(() => window.__fp.ficha());
    const recs = f.predios[0].sectores[1].recursos || [];
    check(f.predios[0].prefijo === "QX1" && f.predios[1].prefijo === "QX2" && !f.predios[2].prefijo, "la ficha guarda el prefijo de cada predio (PD reservado no se acepta)");
    check(recs.length === 3 && recs.map((r) => r.codigo + ":" + r.tipo).join(",") === "S2-C1:colmena,S2-T1:trampa,S2-P1:punto" && !f.predios[0].sectores[0].recursos,
      "la ficha guarda los recursos de cada sector (los mal formados se ignoran)", recs.map((r) => r.codigo).join(","));
    // 3. predio del día = otro; la etiqueta lo corrige
    await page.selectOption("#predio", "pred_prueba-2"); await page.waitForTimeout(300);
    await abrir("qx1.s2-c1");
    check(await page.textContent("#etqCod") === "S2-C1" && /Colmena/.test(await page.textContent("#etqIn")) && /Predio Prueba Uno · S2/.test(await page.textContent("#etqLugar")),
      "acercar el teléfono muestra la colmena S2-C1 con su predio y sector");
    check(await page.inputValue("#predio") === "pred_prueba-1" && await page.getAttribute('[data-s="sec_p1-2"]', "aria-pressed") === "true" && /Predio Prueba Uno/.test(await page.textContent("#franjaTxt")),
      "la etiqueta fija el predio y el sector (franja arriba incluida)");
    check(/Cambié el predio de .*Predio Prueba Dos.* a .*Predio Prueba Uno/.test(await page.innerHTML("#etqAviso")), "si el predio del día era otro, lo cambia y lo avisa");
    check(await page.evaluate(() => location.hash) === "", "la dirección queda limpia (recargar no repite la lectura)");
    check(/ninguno todavía/.test(await page.textContent("#etqUlt")), "sin registros previos lo dice");
    // 4. registrar desde la etiqueta
    const n0 = (await regs()).length;
    await page.click('[data-etq="revise-colmena"]'); await page.waitForFunction(() => /Registrado/.test(document.getElementById("etqMsg").textContent));
    let rs = await regs(); const t1 = rs.find((r) => r.recurso && r.recurso.id === "rec_prueba-c1");
    const ev = t1 && t1.original.evento;
    check(rs.length === n0 + 1 && ev && ev.accion === "Revisé colmena" && ev.recurso.id === "rec_prueba-c1" && ev.recurso.codigo === "S2-C1" && ev.recurso.por === "etiqueta",
      "«Revisé colmena» queda como toque con el id canónico del recurso");
    check(ev && ev.contexto.predio.id === "pred_prueba-1" && ev.contexto.sector.id === "sec_p1-2" && t1.predio.canonico && ev.gps && ev.gps.precision_m === 6,
      "el toque lleva predio y sector canónicos de la etiqueta y el GPS del momento");
    check(t1 && t1.original.sha256_evento === sha(JSON.stringify(ev)), "el toque queda con su huella SHA-256 (original inmutable)");
    check(/Revisé colmena/.test(await page.textContent("#etqUlt")), "la ficha del recurso muestra el último registro");
    await page.screenshot({ path: path.join(OUT, "etiqueta.png") });
    // 5. sin conexión: otra etiqueta (trampa)
    await ctx.setOffline(true);
    await abrir("QX1.S2-T1");
    check(await page.textContent("#etqCod") === "S2-T1" && /Trampa/.test(await page.textContent("#etqIn")), "sin conexión la etiqueta abre igual la trampa S2-T1");
    await page.click('[data-etq="cambie-feromona"]'); await page.waitForFunction(() => /Registrado/.test(document.getElementById("etqMsg").textContent));
    rs = await regs(); const t2 = rs.find((r) => r.recurso && r.recurso.id === "rec_prueba-t1");
    check(t2 && t2.original.evento.accion === "Cambié feromona o lámina", "sin conexión se registra «Cambié feromona o lámina» en la trampa");
    // anular sin borrar
    await page.click("#deshacerEtq"); await page.waitForFunction(() => /anulado/.test(document.getElementById("etqMsg").textContent));
    const t2b = (await regs()).find((r) => r.id === t2.id);
    check(t2b.anulaciones.length === 1 && JSON.stringify(t2b.original) === JSON.stringify(t2.original) && /ninguno todavía/.test(await page.textContent("#etqUlt")),
      "«Anular» agrega la anulación sin borrar el original y la ficha deja de contarlo");
    // 6. código no registrado y predio desconocido
    await abrir("QX1.S2-C9");
    check(/no está registrada/.test(await page.textContent("#etqIn")) && await page.inputValue("#predio") === "pred_prueba-1" && await page.getAttribute('[data-s="sec_p1-2"]', "aria-pressed") === "true",
      "un código que no está en la ficha no se inventa: avisa y deja elegido el predio y el sector S2");
    const n1 = (await regs()).length;
    await page.selectOption("#predio", "pred_prueba-2"); await page.waitForTimeout(200);
    await abrir("ZZ9.S1-C1");
    check(/no está en la ficha de este teléfono/.test(await page.textContent("#etqIn")) && await page.inputValue("#predio") === "pred_prueba-2" && (await regs()).length === n1,
      "una etiqueta de un predio que no está en el teléfono no cambia nada");
    // 7. demostración (PD): se ve y se toca, pero no se guarda
    await abrir("PD.S1-T1");
    check(await page.isVisible("#etqDemo") && /31 polillas/.test(await page.textContent("#etqUlt")) && await page.inputValue("#predio") === "pred_prueba-2",
      "PD abre la demostración marcada como prueba, con historia de ejemplo, sin tocar el predio del día");
    await page.click('[data-etq="revise-trampa"]'); await page.waitForFunction(() => /demostración/.test(document.getElementById("etqMsg").textContent));
    check((await regs()).length === n1 && /demostración/.test(await page.textContent("#etqUlt")), "un toque en la demostración no se guarda en el teléfono");
    // 8. otra lectura con la app ya abierta (cambio de dirección)
    await ctx.setOffline(false);
    await page.evaluate(() => { location.hash = "#e=QX1.S2-P1"; });
    await page.waitForFunction(() => /S2-P1/.test(document.getElementById("etqIn").textContent));
    check(/Punto de medición/.test(await page.textContent("#etqIn")) && await page.inputValue("#predio") === "pred_prueba-1", "con la app abierta, una nueva lectura cambia al punto S2-P1");
    // 9. dictar sobre el recurso
    await page.click("#etqDictar");
    check((await page.inputValue("#texto")).startsWith("S2-P1 · "), "«Dictar sobre S2-P1» deja el código al inicio de la nota");
    await page.click("#etqCerrar"); check(await page.isHidden("#etiqueta"), "el panel se cierra");
    await page.screenshot({ path: path.join(OUT, "fin.png") });
    check(errores.length === 0, "sin errores de JavaScript", errores.join(" | "));
  } catch (e) { check(false, "la prueba no terminó", e.message); await page.screenshot({ path: path.join(OUT, "falla.png") }).catch(() => {}); }
  finally { await ctx.close(); if (srv) srv.kill(); }
  console.log(`\n${ok}/${ok + mal} pruebas de etiquetas · evidencias en ${OUT}`); process.exit(mal ? 1 : 0);
})();
