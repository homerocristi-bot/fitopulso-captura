// Consultas recibidas (22-12-2026): un mensaje de WhatsApp, una llamada o un correo entran a la misma bitácora, desde el teléfono o el
// computador, con su original intacto; la respuesta, la recomendación y el seguimiento se anotan después sobre ese registro. Datos sintéticos.
// Uso: node pruebas/consultas.cjs [carpeta-salida]
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), os = require("os"), crypto = require("crypto");
const { spawn } = require("child_process");
const APP = path.resolve(__dirname, ".."), OUT = path.resolve(process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), "fp-consultas-")));
fs.mkdirSync(OUT, { recursive: true });
const PUERTO = 8099, URL_APP = `http://localhost:${PUERTO}/`;
let ok = 0, mal = 0;
const check = (c, n, det = "") => { if (c) ok++; else mal++; console.log(`${c ? "PASA" : "FALLA"} · ${n}${det !== "" ? " · " + det : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ficha = { formato: "fitopulso-ficha-v1", generada: "2026-12-22T10:00:00Z", origen: "sintético de prueba", predios: [
  { id: "pred_a1", nombre: "Alerce 1", org_id: "emp_a", ubicacion: { lat: -33.05, lon: -71.2 }, sectores: [{ id: "sec_a1-1", n: "S1", d: "" }] }, { id: "pred_b", nombre: "Boldo", org_id: "emp_b", sectores: [] }] };
const fFicha = path.join(OUT, "ficha.json"); fs.writeFileSync(fFicha, JSON.stringify(ficha));
const MENSAJE = "Hola 👋, en el sector 1 hay manchas en las hojas.\n¿Hay que aplicar azufre o eliminar brotes?  ";
(async () => {
  const srv = spawn("python3", ["-m", "http.server", String(PUERTO), "--bind", "127.0.0.1"], { cwd: APP, stdio: "ignore" }); await sleep(900);
  const errores = [], abiertos = [];
  const abrir = async (perfil, opc) => {
    const c = await chromium.launchPersistentContext(path.join(OUT, perfil), { locale: "es-CL", geolocation: { latitude: -18.47, longitude: -70.3, accuracy: 8 }, ...opc }); abiertos.push(c);
    const p = c.pages()[0] || await c.newPage(); p.on("pageerror", (e) => errores.push(e.message));
    await p.goto(URL_APP); await p.waitForFunction(() => window.__fp && document.getElementById("resumen").textContent);
    await p.setInputFiles("#fFicha", fFicha); await p.waitForFunction(() => /Ficha cargada/.test(document.getElementById("fichaMsg").textContent)); return { c, p };
  };
  const regs = (p) => p.evaluate(async () => (await window.__fp.allRegs()).sort((a, b) => a.creado.localeCompare(b.creado)));
  const guardar = async (p) => { const n = (await regs(p)).length; await p.click("#guardarBar"); for (let i = 0; i < 100 && (await regs(p)).length === n; i++) await sleep(50); await p.waitForFunction(() => /Guardado y verificado/.test(document.getElementById("msg").textContent)); return (await regs(p)).pop(); };
  const anotar = async (p, tipo, t) => { const n = (await p.$$("#segBox .capa")).length; await p.evaluate(() => { const d = document.getElementById("segBox"); if (d) d.open = true; }); await p.selectOption("#segTipo", tipo); await p.fill("#segTxt", t); await p.click("#gSeg"); await p.waitForFunction((n) => document.querySelectorAll("#segBox .capa").length === n + 1 && /Agregado/.test(document.getElementById("dmsg").textContent), n); };
  try {
    // ---------- teléfono ----------
    const T = await abrir("tel", { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, permissions: ["geolocation", "clipboard-read", "clipboard-write"] }); let p = T.p;
    await p.selectOption("#predio", "pred_a1"); await sleep(400);
    await p.evaluate((t) => navigator.clipboard.writeText(t), MENSAJE); await p.click("#consulta");
    await p.waitForFunction(() => document.getElementById("texto").value.length > 10);
    check(await p.inputValue("#texto") === MENSAJE, "teléfono: un toque pega el mensaje copiado, tal cual (emoji, saltos de línea y espacios)");
    await p.fill("#recDe", "Encargado sintético"); await p.locator("#h-obs").scrollIntoViewIfNeeded(); await p.screenshot({ path: path.join(OUT, "1_telefono_consulta.png") });
    check((await p.evaluate(() => document.documentElement.scrollWidth)) <= 360, "no ensancha la pantalla de 360 px");
    const r1 = await guardar(p), t1 = r1.original;
    check(t1.texto === MENSAJE && t1.sha256_texto === crypto.createHash("sha256").update(MENSAJE).digest("hex"), "el original queda idéntico y con su huella SHA-256");
    check(t1.recibido.canal === "whatsapp" && t1.recibido.de === "Encargado sintético" && r1.predio.id === "pred_a1", "con canal, quién consulta y predio");
    check(t1.texto_captura.gps === null && t1.texto_captura.importado === true && !r1.captura.aviso_lugar, "a 1.600 km del predio se guarda sin aviso y sin GPS: no depende de una visita");
    check(r1.lecturas.length === 0, "«¿hay que aplicar azufre o eliminar brotes?» NO se convierte en labor ni recomendación");
    check(await p.isHidden("#recibidoBox") && (await p.textContent("#textoLbl")) === "Nota escrita (opcional)", "después de guardar, la siguiente nota vuelve a ser propia");
    check(/1 consulta\(s\) sin responder/.test(await p.textContent("#resumen")), "la lista avisa que hay una consulta sin responder");
    await p.click("#consulta"); await sleep(400);
    check(await p.inputValue("#texto") === "" && /No pegué lo copiado/.test(await p.textContent("#msg")), "el mismo mensaje copiado, ya guardado, no se vuelve a pegar solo (se puede pegar a mano)");
    await p.click("#recQuitar"); await p.evaluate((t) => navigator.clipboard.writeText(t), "Otro mensaje sintético para descartar"); await p.click("#consulta"); await sleep(400);
    check(await p.inputValue("#texto") === "Otro mensaje sintético para descartar", "un mensaje nuevo copiado sí se pega solo");
    await p.click("#limpiar"); await p.click("#okDesc"); await sleep(300); await p.click("#consulta"); await sleep(400);
    check(await p.inputValue("#texto") === "", "un mensaje descartado no reaparece al tocar de nuevo «Consulta recibida»");
    await p.selectOption("#recCanal", "telefono"); await p.selectOption("#predio", "varios"); await p.fill("#texto", "Llamada: pregunta por riego."); await sleep(700); await p.evaluate(() => window.__fp.esperar());
    await p.reload(); await p.waitForFunction(() => /recuperó/.test(document.getElementById("msg").textContent));
    check(await p.inputValue("#recCanal") === "telefono" && await p.isVisible("#recibidoBox"), "si la app se cierra a medias, se recupera como consulta telefónica");
    const r2 = await guardar(p); check(r2.original.recibido.canal === "telefono" && r2.alcances[0].tipo === "sin_asignar", "una llamada puede quedar sin asignar y clasificarse después");
    // respuesta, recomendación y seguimiento sobre el mismo registro
    await T.c.setOffline(true); await p.click(`[data-open="${r1.id}"]`); await p.waitForSelector("#dlg[open]");
    await anotar(p, "respuesta", "Mándame una foto del envés de la hoja."); await anotar(p, "recomendacion", "Posible oídio: evaluar en la próxima visita."); await anotar(p, "seguimiento", "Llegó la foto; se revisa el jueves.");
    await p.locator("#segBox").screenshot({ path: path.join(OUT, "2_respuesta_y_seguimiento.png") }); await p.click("#cerrar"); await T.c.setOffline(false);
    const f1 = (await regs(p)).find((r) => r.id === r1.id);
    check(f1.seguimientos.map((x) => x.tipo).join() === "respuesta,recomendacion,seguimiento" && JSON.stringify(f1.original) === JSON.stringify(t1) && (await regs(p)).length === 2, "respuesta, recomendación y seguimiento quedan en el mismo registro, también sin señal, sin tocar el original");
    check(f1.lecturas.length === 0 && f1.revisiones.length === 0, "la recomendación anotada queda «sin aprobar»");
    check(/Consulta respondida/.test(await p.textContent("#lista")) && /1 consulta\(s\) sin responder/.test(await p.textContent("#resumen")), "la lista distingue respondida de sin responder");
    const b64 = await p.evaluate(async () => { const { zip } = await window.__fp.crearPaquete(); let s = ""; for (const b of new Uint8Array(await zip.arrayBuffer())) s += String.fromCharCode(b); return btoa(s); });
    const zip = path.join(OUT, "consultas_sintetico.zip"); fs.writeFileSync(zip, Buffer.from(b64, "base64"));

    // ---------- computador ----------
    const C = await abrir("pc", { viewport: { width: 1366, height: 768 }, permissions: ["clipboard-read", "clipboard-write"] }); p = C.p;
    await p.selectOption("#predio", "pred_b"); await p.evaluate((t) => navigator.clipboard.writeText(t), "[11:42, 22/12/2026] Contacto sintético: ¿cuándo cosecho?"); await p.click("#consulta");
    await p.waitForFunction(() => document.getElementById("texto").value.length > 10); await p.screenshot({ path: path.join(OUT, "3_computador.png") });
    const r3 = await guardar(p); check(r3.original.recibido.canal === "whatsapp" && r3.predio.id === "pred_b", "computador: la misma app pega y guarda un mensaje de WhatsApp Web, sin GPS");
    await p.setInputFiles("#fImport", zip); await p.waitForFunction(() => /Recuperación verificada|No se pudo/.test(document.getElementById("respMsg").textContent));
    const f3 = (await regs(p)).find((r) => r.id === r1.id);
    check((await regs(p)).length === 3 && f3 && f3.seguimientos.length === 3 && f3.original.texto === MENSAJE, "el respaldo del teléfono se abre en el computador con consulta, respuesta y seguimiento");
    await C.c.clearPermissions(); await p.click("#consulta"); await sleep(300);
    check(await p.isVisible("#recibidoBox") && await p.evaluate(() => document.activeElement.id) === "texto", "si el navegador no deja leer lo copiado, deja el cursor listo para pegar a mano");
    await p.click("#recQuitar"); check(await p.isHidden("#recibidoBox"), "la marca de consulta se puede quitar");
    check(errores.length === 0, "sin errores de JavaScript en la página", errores.join(" | "));
  } catch (e) { check(false, "la prueba terminó por un error", e.stack.split("\n").slice(0, 4).join(" | ")); }
  finally { for (const c of abiertos) await c.close(); srv.kill(); console.log(`\n${ok} pasan, ${mal} fallan · salida: ${OUT}`); process.exit(mal ? 1 : 0); }
})();
