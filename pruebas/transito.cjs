// Respaldo automático cifrado (NG-RES-2): vincular por enlace, paquete incremental cifrado en el teléfono, cola sin señal,
// reintento, descifrado con openssl (como en el PC) y aviso de llegada al PC. Clave y tránsito de PRUEBA; solo datos sintéticos.
// Uso: node pruebas/transito.cjs [carpeta-salida]
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), crypto = require("crypto"), os = require("os"), http = require("http");
const { spawn, execFileSync } = require("child_process");
const APP = path.resolve(__dirname, ".."), OUT = path.resolve(process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), "fp-transito-")));
fs.mkdirSync(OUT, { recursive: true });
let ok = 0, mal = 0;
const check = (c, n, det = "") => { if (c) ok++; else mal++; console.log(`${c ? "PASA" : "FALLA"} · ${n}${det !== "" ? " · " + det : ""}`); };
const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LLAVE = "llave-de-prueba-" + crypto.randomBytes(16).toString("hex");
// clave de PRUEBA (la real nunca sale del PC del Director)
const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 4096 });
const spki = publicKey.export({ type: "spki", format: "der" }).toString("base64");
fs.writeFileSync(path.join(OUT, "clave_prueba.pem"), privateKey.export({ type: "pkcs8", format: "pem" }));
// tránsito simulado (mismo contrato que la función «transito»)
const meta = new Map(), objetos = new Map(), confirmados = new Map(); let llamadas = 0, rechazadas = 0;
const tr = http.createServer((req, res) => {
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type, x-fp-llave", "access-control-allow-methods": "POST, PUT, OPTIONS" };
  if (req.method === "OPTIONS") { res.writeHead(204, cors); return res.end(); }
  const partes = []; req.on("data", (c) => partes.push(c)); req.on("end", () => {
    const cuerpo = Buffer.concat(partes);
    if (req.url.startsWith("/put/")) { objetos.set(decodeURIComponent(req.url.slice(5)), cuerpo); res.writeHead(200, cors); return res.end("{}"); }
    llamadas++;
    const j = (o, s = 200) => { res.writeHead(s, { ...cors, "content-type": "application/json" }); res.end(JSON.stringify(o)); };
    if (req.headers["x-fp-llave"] !== LLAVE) { rechazadas++; return j({ error: "no autorizado" }, 401); }
    const b = JSON.parse(cuerpo.toString() || "{}");
    if (b.accion === "subir") {
      if (b.parte === 1) meta.set(b.grupo, { ...b });
      const ruta = `telefono/${b.grupo}.p${String(b.parte).padStart(2, "0")}-${b.sha256}.fpc`;
      if (objetos.has(ruta)) return j({ ya_estaba: true, ruta });
      return j({ ruta, url: "http://localhost:8092/put/" + encodeURIComponent(ruta) });
    }
    if (b.accion === "estado") return j(confirmados.has(b.grupo) ? { estado: "en_pc", confirmado: confirmados.get(b.grupo) } : { estado: "en_transito" });
    j({ error: "acción no permitida" }, 403);
  });
}).listen(8092);
function descifrarNode(buf) { // igual que el PC, pero en Node
  if (buf.slice(0, 4).toString() !== "FPC2") throw new Error("no es FPC2");
  const wk = buf.slice(4, 516), iv = buf.slice(516, 532), ct = buf.slice(532, buf.length - 32), tag = buf.slice(buf.length - 32);
  const k = crypto.privateDecrypt({ key: privateKey, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" }, wk);
  const calc = crypto.createHmac("sha256", k.slice(32)).update(Buffer.concat([Buffer.from("FPC2"), iv, ct])).digest();
  if (!crypto.timingSafeEqual(calc, tag)) throw new Error("HMAC no coincide");
  const d = crypto.createDecipheriv("aes-256-cbc", k.slice(0, 32), iv); return Buffer.concat([d.update(ct), d.final()]);
}
const envio = (g) => Buffer.concat([...objetos.entries()].filter(([r]) => r.startsWith(`telefono/${g}.p`)).sort(([a], [b]) => a.localeCompare(b)).map(([, v]) => v));
(async () => {
  const srv = spawn("python3", ["-m", "http.server", "8091", "--bind", "127.0.0.1"], { cwd: APP, stdio: "ignore" }); await sleep(900);
  const ctx = await chromium.launchPersistentContext(path.join(OUT, "perfil"), { viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, locale: "es-CL" });
  await ctx.addInitScript((c) => { window.FP_TRANSITO_PRUEBA = c; }, { spki, funcion: "http://localhost:8092/transito" });
  const page = ctx.pages()[0] || await ctx.newPage(); const errores = []; page.on("pageerror", (e) => errores.push(e.message));
  const guardar = async (t) => { if (!(await page.inputValue("#predio"))) await page.selectOption("#predio", { index: 1 }); await page.fill("#texto", t); await page.click("#guardar"); await page.waitForFunction(() => /Guardado y verificado/.test(document.getElementById("msg").textContent)); };
  try {
    await page.goto("http://localhost:8091/");
    await page.waitForFunction(() => window.__fp && document.getElementById("transitoEstado").textContent.length > 0);
    check(/no vinculado/.test(await page.textContent("#transitoEstado")), "sin vincular: no envía nada y lo dice", await page.textContent("#transitoEstado"));
    await guardar("Sintético: trampa sector 1 con 4 polillas.");
    await page.evaluate(() => window.__fp.autoRespaldo()); check(objetos.size === 0 && llamadas === 0, "sin vincular no hay llamadas al tránsito");
    check(await page.isVisible("#vincularBtn"), "sin vincular aparece el botón «Vincular este teléfono (pegar enlace)»");
    page.once("dialog", (d) => d.accept("hola, esto no es un enlace")); await page.click("#vincularBtn"); await sleep(300);
    check(/no es un enlace/.test(await page.textContent("#respMsg")) && /no vinculado/.test(await page.textContent("#transitoEstado")), "pegar un texto cualquiera no vincula y lo dice");
    // vincular por enlace
    await page.goto("about:blank"); await page.goto("http://localhost:8091/#vincular=" + LLAVE); await page.waitForFunction(() => /vinculado/.test(document.getElementById("respMsg").textContent));
    check(!page.url().includes("vincular"), "el enlace de vinculación se borra de la barra de direcciones", page.url());
    check(!(await page.isVisible("#vincularBtn")), "ya vinculado, el botón se oculta");
    await guardar("Sintético: sector 2 desbrote pendiente.");
    await page.evaluate(() => window.__fp.autoRespaldo());
    const g1 = [...meta.keys()][0]; const b1 = envio(g1);
    check(!!g1 && b1.length > 0 && b1.slice(0, 4).toString() === "FPC2", "subió un envío cifrado (FPC2)", g1 ? g1.slice(0, 12) : "nada");
    check(!b1.includes(Buffer.from("desbrote")) && !b1.includes(Buffer.from("registros/")), "en el tránsito no hay texto legible");
    check(sha(b1) === g1, "la huella del cifrado completo coincide con el grupo");
    const z1 = descifrarNode(b1); check(sha(z1) === meta.get(g1).sha256_original, "descifrado con la clave privada = paquete original (SHA-256)");
    fs.writeFileSync(path.join(OUT, "envio1.fpc"), b1);
    execFileSync("bash", [path.join(APP, "herramientas/descifrar_fpc2.sh"), path.join(OUT, "clave_prueba.pem"), path.join(OUT, "envio1.fpc"), path.join(OUT, "envio1.zip")]);
    check(sha(fs.readFileSync(path.join(OUT, "envio1.zip"))) === meta.get(g1).sha256_original, "openssl (como en el PC) descifra el mismo paquete");
    const lista1 = execFileSync("unzip", ["-Z1", path.join(OUT, "envio1.zip")]).toString();
    check((lista1.match(/^registros\//gm) || []).length === 2, "el primer envío lleva los 2 registros pendientes");
    execFileSync("bash", ["-c", `cd ${OUT} && rm -rf z1 && mkdir z1 && cd z1 && unzip -q ../envio1.zip && sha256sum -c SHA256SUMS >/dev/null`]); check(true, "el paquete descifrado pasa sha256sum -c");
    // sin señal: queda en cola
    await ctx.setOffline(true); await guardar("Sintético: sector 3 sin señal, riego revisado.");
    await page.evaluate(() => window.__fp.autoRespaldo());
    check(meta.size === 1 && (await page.evaluate(() => window.__fp.transitoCola())).length === 1, "sin señal: el envío queda cifrado en cola en el teléfono");
    await ctx.setOffline(false); await page.evaluate(() => window.__fp.autoRespaldo());
    const g2 = [...meta.keys()][1];
    check(!!g2 && (await page.evaluate(() => window.__fp.transitoCola())).length === 0, "con señal: la cola se envía sola");
    fs.writeFileSync(path.join(OUT, "envio2.zip"), descifrarNode(envio(g2))); const l2 = execFileSync("unzip", ["-Z1", path.join(OUT, "envio2.zip")]).toString();
    check((l2.match(/^registros\//gm) || []).length === 1, "el segundo envío es incremental (solo el registro nuevo)");
    // repetir no duplica
    const antesN = objetos.size; await page.evaluate(() => window.__fp.autoRespaldo()); check(objetos.size === antesN, "sin cambios no se vuelve a enviar nada");
    // llegada al PC
    check(/en camino al PC/.test(await page.textContent("#lista")), "la lista muestra «cifrado, en camino al PC»");
    confirmados.set(g1, new Date().toISOString()); confirmados.set(g2, new Date().toISOString());
    await page.evaluate(() => window.__fp.transitoRevisar()); await sleep(300);
    const rs = await page.evaluate(() => window.__fp.allRegs());
    check(rs.filter((r) => r.sync?.transito?.estado === "en_pc").length === 3, "tras la confirmación del PC los 3 registros figuran verificados en el PC");
    check(/3 registro\(s\) ya verificados en el PC/.test(await page.textContent("#transitoEstado")), "el teléfono lo informa", await page.textContent("#transitoEstado"));
    check(!/sin respaldo/.test(await page.textContent("#lista")), "ningún registro queda «sin respaldo»");
    // llave equivocada
    await page.evaluate(() => { const r = indexedDB.open("fitopulso-captura"); return new Promise((ok) => { r.onsuccess = () => { const t = r.result.transaction("ajustes", "readwrite"); t.objectStore("ajustes").put({ k: "transito-llave", v: "llave-revocada-xxxxxxxxxxxxxxxx" }); t.oncomplete = ok; }; }); });
    await guardar("Sintético: con llave revocada.");
    await page.evaluate(() => window.__fp.autoRespaldo());
    check(rechazadas > 0 && (await page.evaluate(() => window.__fp.transitoCola())).length === 1, "llave revocada: el tránsito rechaza y el envío queda en el teléfono");
    await page.waitForFunction(() => /no autorizado/.test(document.getElementById("transitoEstado").textContent), null, { timeout: 5000 }).catch(() => {}); // la pantalla se redibuja después del intento
    check(/no autorizado/.test(await page.textContent("#transitoEstado")), "el error se muestra al usuario", await page.textContent("#transitoEstado"));
    // app instalada (sin barra de direcciones): vincular pegando el enlace completo en el botón
    await page.evaluate(() => { const r = indexedDB.open("fitopulso-captura"); return new Promise((ok) => { r.onsuccess = () => { const t = r.result.transaction("ajustes", "readwrite"); t.objectStore("ajustes").delete("transito-llave"); t.oncomplete = ok; }; }); });
    await page.reload(); await page.waitForFunction(() => window.__fp && /no vinculado/.test(document.getElementById("transitoEstado").textContent));
    page.once("dialog", (d) => d.accept("https://homerocristi-bot.github.io/fitopulso-captura/#vincular=" + LLAVE)); await page.click("#vincularBtn");
    await page.waitForFunction(() => /activo/.test(document.getElementById("transitoEstado").textContent), null, { timeout: 15000 });
    await page.evaluate(() => window.__fp.autoRespaldo());
    check((await page.evaluate(() => window.__fp.transitoCola())).length === 0 && !(await page.isVisible("#vincularBtn")), "pegando el enlace en el botón queda vinculado y la cola pendiente se envía");
    check(errores.length === 0, "sin errores de JavaScript", errores.join(" | "));
  } catch (e) { check(false, "la prueba terminó", e.stack); }
  await ctx.close(); srv.kill(); tr.close();
  console.log(`\n${ok} de ${ok + mal} comprobaciones pasan`); process.exit(mal ? 1 : 0);
})();
