// Dos equipos del mismo asesor (teléfono y computador) con la MISMA vinculación: cada uno respalda lo suyo, el paquete de uno se
// recupera en el otro con el botón que ya existe, se responde allí y vuelve sin duplicar ni cambiar el original. Solo datos sintéticos.
// Uso: node pruebas/dos-equipos.cjs [carpeta-salida]
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), crypto = require("crypto"), os = require("os"), http = require("http"), { spawn } = require("child_process");
const APP = path.resolve(__dirname, ".."), OUT = path.resolve(process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), "fp-dos-"))); fs.mkdirSync(OUT, { recursive: true });
let ok = 0, mal = 0; const check = (c, n, d = "") => { c ? ok++ : mal++; console.log(`${c ? "PASA" : "FALLA"} · ${n}${d !== "" ? " · " + d : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), P1 = 8112, P2 = 8113, LLAVE = "llave-de-prueba-" + crypto.randomBytes(16).toString("hex");
const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 4096 }), spki = publicKey.export({ type: "spki", format: "der" }).toString("base64");
const meta = new Map(), obj = new Map(), conf = new Map();
const tr = http.createServer((q, s) => { // mismo contrato que la función «transito»
  const h = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type, x-fp-llave", "access-control-allow-methods": "POST, PUT, OPTIONS" }, b = [];
  if (q.method === "OPTIONS") { s.writeHead(204, h); return s.end(); }
  q.on("data", (c) => b.push(c)); q.on("end", () => {
    const c = Buffer.concat(b), j = (o, n = 200) => { s.writeHead(n, h); s.end(JSON.stringify(o)); };
    if (q.url.startsWith("/put/")) { obj.set(q.url.slice(5), c); return j({}); }
    if (q.headers["x-fp-llave"] !== LLAVE) return j({ error: "no autorizado" }, 401);
    const x = JSON.parse(c); if (x.accion === "subir") { meta.set(x.grupo, x); return j({ url: `http://localhost:${P2}/put/${x.grupo}.${x.parte}` }); }
    j({ estado: conf.has(x.grupo) ? "en_pc" : "en_transito", confirmado: conf.get(x.grupo) });
  });
}).listen(P2);
function descifrar(b) { const k = crypto.privateDecrypt({ key: privateKey, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" }, b.slice(4, 516)); const d = crypto.createDecipheriv("aes-256-cbc", k.slice(0, 32), b.slice(516, 532)); return Buffer.concat([d.update(b.slice(532, -32)), d.final()]); }
const carpeta = []; // lo que el PC deja en OneDrive: un archivo por envío, con el nombre que manda la app (el PC reemplaza si el nombre se repite)
function recogerPC() { for (const [g, m] of meta) if (!conf.has(g)) { const z = descifrar(obj.get(g + ".1")); if (crypto.createHash("sha256").update(z).digest("hex") !== m.sha256_original) throw new Error("huella"); fs.writeFileSync(path.join(OUT, m.nombre), z); carpeta.push(m.nombre); conf.set(g, new Date().toISOString()); } return carpeta[carpeta.length - 1]; }
const ficha = { formato: "fitopulso-ficha-v1", generada: "2026-12-22T12:00:00Z", origen: "sintético", predios: [["pred_a1", "Alerce 1", [1, 2, 7]], ["pred_a2", "Alerce 2", [9, 10]], ["pred_a3", "Alerce 3", [15]]].map(([id, nombre, ns]) => ({ id, nombre, org_id: "emp_a", sectores: ns.map((n) => ({ id: `sec_${id.slice(5)}-${n}`, n: "S" + n, d: "" })) })) };
const fF = path.join(OUT, "ficha.json"); fs.writeFileSync(fF, JSON.stringify(ficha));
(async () => {
  const srv = spawn("python3", ["-m", "http.server", String(P1), "--bind", "127.0.0.1"], { cwd: APP, stdio: "ignore" }); await sleep(900); const ctxs = [], errores = [];
  const abrir = async (n, opc) => {
    const c = await chromium.launchPersistentContext(path.join(OUT, n), { locale: "es-CL", ...opc }); ctxs.push(c); await c.addInitScript((x) => { window.FP_TRANSITO_PRUEBA = x; }, { spki, funcion: `http://localhost:${P2}/transito` });
    const p = c.pages()[0] || await c.newPage(); p.on("pageerror", (e) => errores.push(e.message)); await p.goto(`http://localhost:${P1}/#vincular=${LLAVE}`); await p.waitForFunction(() => window.__fp && /vinculado/.test(document.getElementById("respMsg").textContent));
    await p.setInputFiles("#fFicha", fF); await p.waitForFunction(() => /Ficha cargada/.test(document.getElementById("fichaMsg").textContent)); return p;
  };
  const regs = (p) => p.evaluate(async () => (await window.__fp.allRegs()).sort((a, b) => a.creado.localeCompare(b.creado)));
  const guardar = async (p) => { const n = (await regs(p)).length; await p.click("#guardarBar"); for (let i = 0; i < 100 && (await regs(p)).length === n; i++) await sleep(50); return (await regs(p)).pop(); };
  const respaldar = async (p) => { const n = conf.size; await p.evaluate(() => window.__fp.autoRespaldo()); const f = recogerPC(); await p.evaluate(() => window.__fp.transitoRevisar()); if (conf.size === n) throw new Error("no envió nada"); return path.join(OUT, f); };
  const recuperar = async (p, z) => { await p.evaluate(() => { document.getElementById("respMsg").textContent = ""; }); await p.setInputFiles("#fImport", z); await p.waitForFunction(() => /Recuperación verificada|No se pudo|rechazado/.test(document.getElementById("respMsg").textContent)); return p.textContent("#respMsg"); };
  try {
    const T = await abrir("telefono", { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true }), C = await abrir("computador", { viewport: { width: 1366, height: 768 } });
    await T.selectOption("#predio", "pred_a1"); await T.click("#consulta"); await T.fill("#texto", "Consulta sintética: ¿cuándo reviso el riego?"); const r1 = await guardar(T); const z1 = await respaldar(T);
    await C.selectOption("#predio", "varios"); await C.fill("#texto", "Reunión sintética anotada en el computador."); const r2 = await guardar(C); const z2 = await respaldar(C);
    check(r1.dispositivo !== r2.dispositivo && conf.size === 2, "la misma vinculación sirve para los dos equipos y cada envío dice de cuál viene", `${r1.dispositivo} / ${r2.dispositivo}`);
    check(new Set(carpeta).size === carpeta.length && fs.existsSync(z1) && fs.existsSync(z2), "los envíos de los dos equipos en el mismo minuto no se pisan en la carpeta del PC", carpeta.join(" · "));
    await T.fill("#texto", "Nota sintética A."); if (!(await T.inputValue("#predio"))) await T.selectOption("#predio", "pred_a1"); await guardar(T); await respaldar(T); await T.fill("#texto", "Nota sintética B."); await guardar(T); await respaldar(T);
    check(new Set(carpeta).size === 4, "dos envíos seguidos del mismo equipo en el mismo minuto tampoco se pisan");
    check((await regs(C)).length === 1 && (await regs(T)).length === 3, "sin recuperar nada, cada equipo muestra solo lo suyo");
    check(/1 nuevo/.test(await recuperar(C, z1)) && (await regs(C)).length === 2, "el computador recupera la consulta del teléfono desde el paquete de OneDrive");
    await C.click(`[data-open="${r1.id}"]`); await C.waitForSelector("#dlg[open]"); await C.evaluate(() => { const d = document.getElementById("segBox"); if (d) d.open = true; }); await C.selectOption("#segTipo", "respuesta"); await C.fill("#segTxt", "Respuesta sintética desde el computador."); await C.click("#gSeg"); await C.waitForFunction(() => document.querySelectorAll("#segBox .capa").length === 1); await C.click("#cerrar");
    const z3 = await respaldar(C);
    check(/actualizado/.test(await recuperar(T, z3)), "el teléfono recibe la respuesta escrita en el computador");
    const t = (await regs(T)).find((r) => r.id === r1.id), k = (await regs(C)).find((r) => r.id === r1.id);
    check(t.seguimientos.length === 1 && JSON.stringify(t.original) === JSON.stringify(r1.original) && JSON.stringify(k.original) === JSON.stringify(r1.original), "queda en el mismo registro; el original es idéntico en los dos");
    await recuperar(T, z3); await recuperar(T, z2); await recuperar(C, z1); const a = await regs(T), b = await regs(C);
    check(a.length === 4 && new Set(a.map((r) => r.id)).size === 4 && a.find((r) => r.id === r1.id).seguimientos.length === 1 && b.length === 2, "repetir la recuperación no duplica registros ni respuestas");
    fs.writeFileSync(path.join(OUT, "envios.json"), JSON.stringify({ orden: [z1, z2, z3], consulta: r1.id, reunion: r2.id }));
    check(errores.length === 0, "sin errores de JavaScript", errores.join(" | "));
  } catch (e) { check(false, "la prueba terminó", e.stack); }
  for (const c of ctxs) await c.close(); srv.kill(); tr.close(); console.log(`\n${ok} pasan, ${mal} fallan · salida: ${OUT}`); process.exit(mal ? 1 : 0);
})();
