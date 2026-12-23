// D2 (10-12-2026): ficha de predios canónicos, contexto y GPS por archivo, fotos importadas sin GPS de incorporación,
// y actualización desde la versión anterior SIN perder lo que ya está en el teléfono. Solo datos sintéticos.
// Uso: node pruebas/d2.cjs <dir-version-anterior> <carpeta-salida>
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), crypto = require("crypto"), os = require("os");
const { spawn, execFileSync } = require("child_process");

const NUEVA = path.resolve(__dirname, ".."), ANTERIOR = path.resolve(process.argv[2]), OUT = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), "fp-d2-")));
fs.mkdirSync(OUT, { recursive: true });
const URL_APP = "http://localhost:8090/";
let ok = 0, mal = 0;
const check = (c, n, det = "") => { if (c) ok++; else mal++; console.log(`${c ? "PASA" : "FALLA"} · ${n}${det !== "" ? " · " + det : ""}`); };
const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function wav(file) {
  const sr = 16000, n = sr * 4, b = Buffer.alloc(44 + n * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + n * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / sr * 2 * Math.PI * 440) * 12000), 44 + i * 2);
  fs.writeFileSync(file, b);
}
function jpeg(file, color, exif) {
  const py = `from PIL import Image
im=Image.new('RGB',(1200,900),tuple(${JSON.stringify(color)}))
ex=Image.Exif()
${exif ? `ex[0x010F]='HUAWEI'; ex[0x0110]='VOG-L29'; ex.get_ifd(0x8769)[0x9003]='2026:12:08 11:05:00'
g=ex.get_ifd(0x8825); g[1]='S'; g[2]=(33.0,10.0,0.0); g[3]='W'; g[4]=(71.0,20.0,0.0)` : ""}
im.save(${JSON.stringify(file)},quality=88,exif=ex)`;
  execFileSync("python3", ["-c", py]);
}
let srv = null;
function servir(dir) { if (srv) srv.kill(); srv = spawn("python3", ["-m", "http.server", "8090", "--bind", "127.0.0.1"], { cwd: dir, stdio: "ignore" }); return sleep(900); }

(async () => {
  const tono = path.join(OUT, "tono.wav"); wav(tono);
  const fCam = path.join(OUT, "camara.jpg"); jpeg(fCam, [30, 120, 60], false);
  const fGal = path.join(OUT, "galeria_con_gps.jpg"); jpeg(fGal, [120, 60, 30], true);
  const fWa = path.join(OUT, "IMG-20261209-WA0007.jpg"); jpeg(fWa, [60, 60, 140], false);
  const hace2d = new Date(Date.now() - 2 * 86400e3); fs.utimesSync(fGal, hace2d, hace2d); fs.utimesSync(fWa, hace2d, hace2d);
  const ficha = { formato: "fitopulso-ficha-v1", generada: "2026-12-10T17:00:00Z", origen: "ng.lugares (sintético de prueba)",
    predios: [{ id: "pred_prueba-1", nombre: "Predio Prueba Uno", org_id: "emp_prueba", sectores: [1, 2, 3, 6, 7, 10].map((n) => ({ id: "sec_prueba-" + n, n: "Sector " + n, d: "" })) },
              { id: "pred_prueba-2", nombre: "Predio Prueba Dos", org_id: "emp_prueba", sectores: [1, 2].map((n) => ({ id: "sec_prueba2-" + n, n: "Sector " + n })) }] };
  const fFicha = path.join(OUT, "ficha_prueba.json"); fs.writeFileSync(fFicha, JSON.stringify(ficha, null, 1));
  const opts = { viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, locale: "es-CL", acceptDownloads: true,
    permissions: ["microphone", "camera", "geolocation"], geolocation: { latitude: -33.1111, longitude: -71.2222, accuracy: 7 },
    args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--use-file-for-fake-audio-capture=" + tono] };
  const ctx = await chromium.launchPersistentContext(path.join(OUT, "perfil"), opts);
  const page = ctx.pages()[0] || await ctx.newPage(); const errores = [];
  page.on("pageerror", (e) => errores.push(e.message));
  const guardado = () => page.waitForFunction(() => /Guardado y verificado/.test(document.getElementById("msg").textContent), null, { timeout: 15000 });
  try {
    // ---------- 1. versión ANTERIOR: el teléfono ya tiene registros ----------
    await servir(ANTERIOR);
    await page.goto(URL_APP); await page.waitForFunction(() => navigator.serviceWorker.ready.then(() => true));
    await page.reload(); await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    const vAnt = await page.textContent("#ver");
    if (!(await page.inputValue("#predio"))) await page.selectOption("#predio", { index: 1 }); // desde 2026.12.15-1 no hay predio por defecto
    await page.click('[data-s="s2"]'); await page.fill("#texto", "Registro antiguo sintético: polilla en sector 2."); await page.setInputFiles("#fFoto", fCam);
    await page.waitForSelector("#adjuntos img"); await page.click("#guardar"); await guardado();
    await page.click("#dictar"); await sleep(2200); await page.click("#dictar"); await page.waitForSelector("#adjuntos audio"); await page.click("#guardar"); await guardado();
    await page.fill("#texto", "Captura en curso sin guardar al momento de actualizar (sintética).");
    await page.evaluate(() => window.__fp.esperar());
    const antes = await page.evaluate(() => window.__fp.allRegs());
    const huellaAntes = sha(JSON.stringify(antes.map((r) => ({ id: r.id, original: r.original, predio: r.predio, sector: r.sector })).sort((a, b) => a.id.localeCompare(b.id))));
    check(antes.length === 2, `versión anterior ${vAnt}: 2 registros y una captura en curso en el teléfono`);

    // ---------- 2. se publica la versión NUEVA en el mismo sitio ----------
    await servir(NUEVA);
    await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update()));
    await page.waitForSelector("#actualizar", { timeout: 20000 }); await page.click("#actualizar");
    await page.waitForFunction((v) => document.getElementById("ver").textContent !== v, vAnt, { timeout: 20000 });
    const vNueva = await page.textContent("#ver");
    check(vNueva === require("fs").readFileSync(require("path").join(__dirname, "..", "app.js"), "utf8").match(/VERSION = "([^"]+)"/)[1], "el teléfono pasa a la versión nueva con el botón «Actualizar»", `${vAnt} → ${vNueva}`);
    const desp = await page.evaluate(() => window.__fp.allRegs());
    const huellaDesp = sha(JSON.stringify(desp.map((r) => ({ id: r.id, original: r.original, predio: r.predio, sector: r.sector })).sort((a, b) => a.id.localeCompare(b.id))));
    check(huellaAntes === huellaDesp, "los registros anteriores quedan idénticos después de actualizar (originales, predio y sector)");
    const v1 = await page.evaluate(() => window.__fp.verificarLocal());
    check(v1.bad.length === 0 && v1.ok === v1.n && v1.n === 2, "los archivos anteriores siguen con su huella SHA-256", JSON.stringify(v1));
    check(/Captura en curso sin guardar/.test(await page.inputValue("#texto")), "la captura en curso (sin guardar) sobrevive a la actualización");
    await page.fill("#texto", ""); await page.evaluate(() => window.__fp.esperar());

    // ---------- 3. ficha de predios canónicos ----------
    await page.evaluate(() => { const d = document.getElementById("diag"); d.open = true; d.querySelector("details.more").open = true; }); await page.setInputFiles("#fFicha", fFicha);
    await page.waitForFunction(() => /Ficha cargada/.test(document.getElementById("fichaMsg").textContent));
    const opciones = await page.$$eval("#predio option", (o) => o.map((x) => x.value).filter(Boolean)); // "" = «— Elige el predio —» (sin predio por defecto desde 2026.12.15-1)
    await page.selectOption("#predio", "pred_prueba-1");
    check(JSON.stringify(opciones) === JSON.stringify(["pred_prueba-1", "pred_prueba-2", "varios", "otro"]), "con la ficha se eligen los predios canónicos (más «Varios, general o sin asignar» y «Otro predio, lo digo al dictar»)", opciones.join(","));
    const chips = await page.$$eval("#sectores [data-s]", (o) => o.map((x) => x.dataset.s));
    check(chips[0] === "predio" && chips.includes("sec_prueba-10"), "sectores canónicos y la opción «Todo el predio»", chips.join(","));
    await page.setInputFiles("#fFicha", { name: "mala.json", mimeType: "application/json", buffer: Buffer.from('{"formato":"otra"}') });
    await page.waitForFunction(() => /No se cargó/.test(document.getElementById("fichaMsg").textContent));
    check((await page.evaluate(() => window.__fp.ficha().predios.length)) === 2, "una ficha mal hecha se rechaza y se conserva la anterior");
    const abreAntiguo = await page.evaluate(async () => { const r = (await window.__fp.allRegs())[0]; document.querySelector(`[data-open="${r.id}"]`).click(); await new Promise((x) => setTimeout(x, 400)); const okd = document.getElementById("dlg").open; document.getElementById("dlg").close(); return okd; });
    check(abreAntiguo, "un registro antiguo (predio de demostración) se abre igual con la ficha nueva");

    // ---------- 4. captura con contexto por archivo ----------
    await page.waitForTimeout(1500);   // deja que el GPS tenga una lectura
    await page.click('[data-s="sec_prueba-3"]');
    await page.click("#dictar"); await sleep(2200); await page.click("#dictar"); await page.waitForSelector("#adjuntos audio");
    await page.setInputFiles("#fFoto", { name: "1765400000000.jpg", mimeType: "image/jpeg", buffer: fs.readFileSync(fCam) });   // foto recién tomada
    await page.click('[data-s="sec_prueba-10"]');
    await page.click("text=Más formas de agregar");
    await page.setInputFiles("#fFoto2", fGal);       // de la galería, de hace 2 días, con GPS en el EXIF
    await page.setInputFiles("#fRecibido", fWa);     // recibida por WhatsApp
    await page.waitForFunction(() => document.querySelectorAll("#adjuntos img").length === 3);
    await page.fill("#texto", "Nota sintética escrita en el sector 10.");
    await page.click("#guardar"); await guardado();
    const regs = await page.evaluate(() => window.__fp.allRegs());
    const r = regs.filter((x) => x.extension === "contexto-por-archivo-v2").sort((a, b) => b.creado.localeCompare(a.creado))[0]; // el más reciente (la versión anterior también puede crear v2)
    const A = r.original.archivos; const aud = A.find((a) => a.tipo === "audio"), cam = A.find((a) => a.captura.origen === "camara"),
      gal = A.find((a) => a.captura.origen === "galeria"), wa = A.find((a) => a.captura.origen === "recibido");
    check(r.ubicacion === null && r.predio.id === "pred_prueba-1" && r.predio.canonico, "registro nuevo: predio canónico, sin GPS único del registro");
    check(aud.captura.gps && aud.captura.gps.precision_m === 7 && aud.captura.capturado_en && aud.captura.contexto.sector.id === "sec_prueba-3",
      "dictado: GPS, precisión, hora y sector elegido EN ESE MOMENTO (S3)", JSON.stringify(aud.captura.gps));
    check(cam.captura.gps && cam.captura.original_de_camara && cam.captura.contexto.sector.id === "sec_prueba-3", "foto recién tomada con la cámara: GPS del momento y original de cámara");
    check(!gal.captura.gps && gal.captura.importado && gal.captura.exif?.gps?.lat === -33.166667 && gal.captura.exif.creado_en_archivo === "2026-12-08T11:05:00" && gal.captura.contexto.sector.id === "sec_prueba-10",
      "foto de galería: SIN GPS de incorporación; conserva fecha y GPS de su EXIF aparte; predio/sector elegido (S10)", JSON.stringify(gal.captura.exif));
    check(!wa.captura.gps && wa.captura.canal === "whatsapp" && wa.captura.fecha_archivo && !wa.captura.exif, "foto de WhatsApp: canal whatsapp, sin GPS, sin inventar EXIF");
    check(r.original.texto_captura?.gps && r.original.texto_captura.contexto.sector.id === "sec_prueba-10", "nota escrita: GPS y sector del momento de guardar");
    const verOrig = await page.evaluate(async (h) => { const b = await window.__fp.getOrig(h); return window.__fp.sha(b.blob); }, gal.sha256);
    check(verOrig === sha(fs.readFileSync(fGal)), "la foto importada se guarda intacta (misma huella que el archivo)");

    // ---------- 5. sin GPS y sin señal: se registra igual ----------
    await ctx.setOffline(true); await ctx.clearPermissions(); await ctx.grantPermissions(["microphone", "camera"]);
    await ctx.setGeolocation(null).catch(() => {});
    await page.reload(); await page.waitForSelector("#guardar");
    await page.selectOption("#predio", "otro");
    await page.click("#dictar"); await sleep(2000); await page.click("#dictar"); await page.waitForSelector("#adjuntos audio");
    await page.click("#guardar"); await guardado();
    const r2 = (await page.evaluate(() => window.__fp.allRegs())).find((x) => x.predio.id === "otro");
    check(r2 && !r2.original.archivos[0].captura.gps && r2.original.archivos[0].captura.gps_estado, "sin permiso de GPS y sin señal: el dictado se guarda igual, rotulado «sin GPS»", r2?.original.archivos[0].captura.gps_estado);
    await ctx.setOffline(false);

    // ---------- 6. respaldo y recuperación ----------
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#exportar")]);
    const zip = path.join(OUT, "respaldo_d2.zip"); await dl.saveAs(zip);
    const sumas = execFileSync("bash", ["-c", `cd ${OUT} && rm -rf z && mkdir z && cd z && unzip -q ../respaldo_d2.zip && sha256sum -c --quiet SHA256SUMS && echo OK`]).toString().trim();
    check(sumas === "OK", "el paquete se verifica con sha256sum -c");
    const man = JSON.parse(fs.readFileSync(path.join(OUT, "z/manifiesto.json")));
    check(man.ficha?.sha256 && man.registros.length === 4, "el paquete lleva la huella de la ficha y los 4 registros (2 anteriores + 2 nuevos)");
    const regsAntes = await page.evaluate(() => window.__fp.allRegs());
    await page.evaluate(() => { document.getElementById("diag").open = true; }); // sin clic: en Actions el <details> intercepta el clic de su <summary>
    await page.click("#borrarTodo"); await page.fill("#confBorrar", "BORRAR"); await page.click("#okBorrar");
    await page.waitForFunction(() => window.__fp.allRegs().then((r) => r.length === 0));
    await page.setInputFiles("#fImport", zip); await page.waitForFunction(() => /Recuperación verificada/.test(document.getElementById("respMsg").textContent), null, { timeout: 20000 });
    const regsDesp = await page.evaluate(() => window.__fp.allRegs());
    const norm = (rs) => JSON.stringify(rs.map((x) => ({ id: x.id, original: x.original })).sort((a, b) => a.id.localeCompare(b.id)));
    check(norm(regsAntes) === norm(regsDesp), "recuperado desde el paquete: los 4 registros con su contexto por archivo, idénticos");
    check(errores.length === 0, "sin errores de JavaScript", errores.join(" | "));
  } catch (e) { check(false, "la prueba no terminó", e.message); }
  finally { await ctx.close(); if (srv) srv.kill(); }
  console.log(`\n${ok}/${ok + mal} pruebas D2 · evidencias en ${OUT}`); process.exit(mal ? 1 : 0);
})();
