// Prueba de extremo a extremo de FitoPulso Captura en Chromium (Playwright), con micrófono y cámara simulados.
// Uso: node pruebas/e2e.cjs [url-app]   (por defecto levanta servidores locales)
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), crypto = require("crypto"), os = require("os");
const { spawn, execFileSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const URL_APP = process.argv[2] || "http://localhost:8080/";
const SRV = "http://localhost:8787";
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "fp-e2e-"));
const res = []; let fallos = 0;
const check = (ok, nombre, det = "") => { res.push(`${ok ? "PASA" : "FALLA"} · ${nombre}${det !== "" ? " · " + det : ""}`); if (!ok) fallos++; console.log(res[res.length - 1]); };
const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// audio simulado: tono de 440 Hz con pausas, WAV 16 kHz
function wav(file) {
  const sr = 16000, n = sr * 6, b = Buffer.alloc(44 + n * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + n * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / sr * 2 * Math.PI * 440) * 12000 * ((i / sr) % 1 < 0.7 ? 1 : 0)), 44 + i * 2);
  fs.writeFileSync(file, b);
}
// JPEG sintético (generado con Python/PIL para tener EXIF-less real JPEG)
function jpeg(file, color) { execFileSync("python3", ["-c", `from PIL import Image,ImageDraw;im=Image.new('RGB',(1600,1200),tuple(${JSON.stringify(color)}));d=ImageDraw.Draw(im);d.text((50,50),'foto sintetica',fill=(255,255,255));im.save('${file}',quality=90)`]); }

(async () => {
  const procs = [];
  if (!process.argv[2]) {
    procs.push(spawn("python3", ["-m", "http.server", "8080", "--bind", "127.0.0.1"], { cwd: ROOT, stdio: "ignore" }));
  }
  const datosSrv = path.join(TMP, "servidor");
  procs.push(spawn("node", [path.join(ROOT, "servidor/servidor-prueba.mjs"), "8787", datosSrv], { stdio: "ignore" }));
  await sleep(1200);
  const tono = path.join(TMP, "tono.wav"); wav(tono);
  const foto1 = path.join(TMP, "foto1.jpg"); jpeg(foto1, [40, 110, 60]);
  const perfil = path.join(TMP, "perfil");
  const opts = { ...(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}), // en Actions: Chromium completo (el «headless shell» dibuja distinto)
    viewport: { width: 360, height: 780 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: "es-CL",
    permissions: ["microphone", "camera", "geolocation", "clipboard-read", "clipboard-write"], geolocation: { latitude: -34.3812, longitude: -71.1745, accuracy: 8 },
    acceptDownloads: true,
    args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--use-file-for-fake-audio-capture=" + tono]
  };
  let ctx = await chromium.launchPersistentContext(perfil, opts);
  let page = ctx.pages()[0] || await ctx.newPage();
  const errores = [];
  const vigilar = (p) => { p.on("pageerror", (e) => errores.push(e.message)); p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|net::ERR/.test(m.text())) errores.push(m.text()); }); };
  vigilar(page);

  try {
    // ---------- instalación y sin conexión ----------
    await page.goto(URL_APP);
    await page.waitForFunction(() => navigator.serviceWorker.ready.then(() => true));
    await page.reload(); await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15000 });
    check(true, "Service worker controla la página");
    const cdp = await ctx.newCDPSession(page);
    const inst = await cdp.send("Page.getInstallabilityErrors");
    check(inst.installabilityErrors.length === 0, "Chrome la considera instalable (sin errores de instalabilidad)", JSON.stringify(inst.installabilityErrors));
    const man = await cdp.send("Page.getAppManifest");
    check(!man.errors?.length && /standalone/.test(man.data), "Manifiesto válido con display standalone", man.errors?.map((e) => e.message).join(";") || "");

    await ctx.setOffline(true);
    await page.reload();
    await page.waitForFunction(() => document.getElementById("net").textContent === "Sin conexión", null, { timeout: 5000 }).catch(() => {});
    const offDet = await page.evaluate(async () => ({ onLine: navigator.onLine, net: document.getElementById("net").textContent, red: await fetch("http://127.0.0.1:8787/salud").then(() => "responde", () => "bloqueada") }));
    check(offDet.red === "bloqueada" && !!(await page.$("#guardar")), "Sin red, la app abre desde lo guardado en el teléfono", JSON.stringify(offDet));
    check(offDet.net === "Sin conexión", "Indicador «Sin conexión»", JSON.stringify(offDet));

    check(!(await page.isHidden("#proteger")) && /Protege los originales/.test(await page.textContent("#proteger")), "Aviso visible: sin almacenamiento protegido, con pasos para instalar");

    // ---------- registro 1: dictado con audio + nota + foto del sistema + foto de cámara en app ----------
    await page.selectOption("#predio", "p-tilos"); // desde 2026.12.15-1 no hay predio por defecto
    await page.click('[data-s="s2"]');
    check(await page.getAttribute('[data-s="s2"]', "aria-pressed") === "true", "Sector 2 seleccionado");
    await page.click("#dictar"); await sleep(3500);
    check(!(await page.isHidden("#grabando")), "Grabando con el micrófono dentro de la app");
    await page.click("#dictar"); await page.waitForFunction(() => /listo para guardar|silencio|vacía/.test(document.getElementById("msg").textContent));
    const msg1 = await page.textContent("#msg");
    check(/Audio de 0:0[2-4] listo/.test(msg1) && !/silencio/.test(msg1), "Audio grabado con duración y sonido (no silencio)", msg1.trim());
    await page.fill("#texto", "En el sector 3 se ve polilla del tomate en hojas, no hay daño en fruta. Brix 5,2. Recomiendo monitorear con trampas la próxima semana.");
    await page.setInputFiles("#fFoto", foto1);
    await page.click("text=Más formas de agregar");
    await page.click("#camApp"); await page.waitForFunction(() => document.getElementById("camVideo").videoWidth > 0);
    await page.click("#camTomar"); await page.waitForFunction(() => /Foto agregada/.test(document.getElementById("camMsg").textContent));
    await page.click("#camCerrar");
    check((await page.$$("#adjuntos img")).length === 2, "2 fotos adjuntas (cámara del sistema y cámara en la app)");
    await page.click("#guardar"); await page.waitForFunction(() => /Guardado y verificado/.test(document.getElementById("msg").textContent), null, { timeout: 10000 });
    check(/con GPS/.test(await page.textContent("#msg")), "Registro 1 guardado y releído, con GPS");

    // ---------- registro 2: solo audio ----------
    await page.click('[data-s="s1"]');
    await page.click("#dictar"); await sleep(2500); await page.click("#dictar"); await page.waitForSelector("#adjuntos audio");
    await page.click("#guardar"); await page.waitForFunction(() => /Guardado y verificado/.test(document.getElementById("msg").textContent));
    // ---------- registro 3: solo nota ----------
    await page.selectOption("#predio", "p-sanramon"); await page.click('[data-s="s2"]');
    await page.fill("#texto", "Ayer aplicaron calcio en el sector 2. Puede ser pudrición apical en frutos del tercer racimo. Hay que mejorar los brotes. Mañana eliminar brotes y bajar plantas.");
    await page.click("#guardar"); await page.waitForFunction(() => /Guardado y verificado/.test(document.getElementById("msg").textContent));

    let regs = await page.evaluate(() => window.__fp.allRegs());
    check(regs.length === 3, "3 registros guardados sin conexión", regs.length);
    const r1 = regs.find((r) => r.original.texto.includes("polilla")), r2 = regs.find((r) => !r.original.texto), r3 = regs.find((r) => r.original.texto.includes("calcio"));
    check(r1.original.archivos.length === 3 && r1.original.archivos.filter((a) => a.tipo === "audio" && a.grabado_en_app).length === 1, "Registro 1: 1 audio grabado en la app + 2 fotos");
    check(/audio\/(webm|ogg|mp4)/.test(r1.original.archivos[0].mime), "Formato de audio original", r1.original.archivos[0].mime);
    check(r1.lecturas.length === 1 && r1.lecturas[0].sector_distinto && r1.lecturas[0].sector_mencionado === "Sector 3", "Borrador sin conexión detecta sector dictado (3) distinto al elegido (2)");
    check(r1.lecturas[0].items.some((i) => i.categoria === "problema sanitario") && r1.lecturas[0].items.some((i) => i.categoria === "medición") && r1.lecturas[0].items.some((i) => i.categoria === "recomendación"), "Borrador clasifica problema sanitario, medición y recomendación");
    check(r1.lecturas[0].items.some((i) => i.duda && /negación/.test(i.motivo_duda)), "Negación marcada como duda");
    check(r2.lecturas.length === 0, "Registro solo-audio: no inventa borrador");
    check(r3.lecturas[0].items.some((i) => i.categoria === "ejecución declarada") && r3.lecturas[0].items.some((i) => i.categoria === "hipótesis"), "Ejecución declarada e hipótesis reconocidas");
    const itM = r3.lecturas[0].items.find((i) => /mejorar los brotes/.test(i.texto)), itE = r3.lecturas[0].items.find((i) => /eliminar brotes/.test(i.texto));
    check(itM && itM.labor === "desbrote" && itM.duda && /«mejorar»/.test(itM.motivo_duda), "«mejorar los brotes» → propone desbrote y marca la duda del verbo", itM && itM.motivo_duda);
    check(itE && itE.labor === "desbrote" && !itE.duda, "«eliminar brotes» → desbrote sin duda");
    { const cs = [...r1.original.archivos.map((x) => x.captura), r1.original.texto_captura].filter(Boolean);
      check(r1.ubicacion === null && cs.length > 0 && cs.every((c) => c.gps && Math.abs(c.gps.lat + 34.3812) < 1e-4 && c.gps.precision_m === 8 && c.capturado_en),
        "GPS, hora y precisión guardados por archivo y por nota (ya no un GPS único del registro)", JSON.stringify(cs.map((c) => c.gps))); }

    // ---------- integridad: bytes sacados del navegador y hasheados fuera ----------
    const dump = async () => page.evaluate(async () => {
      const out = {}; for (const r of await window.__fp.allRegs()) for (const a of r.original.archivos) { const b = await window.__fp.getOrig(a.sha256); const u8 = new Uint8Array(await b.blob.arrayBuffer()); let s = ""; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode(...u8.subarray(i, i + 32768)); out[a.sha256] = btoa(s); } return out;
    });
    let d = await dump(); let okH = Object.entries(d).every(([h, b64]) => sha(Buffer.from(b64, "base64")) === h);
    check(okH && Object.keys(d).length === 4, "Huellas SHA-256 recalculadas fuera del navegador = guardadas", Object.keys(d).length + " archivos");
    const fotoSha = sha(fs.readFileSync(foto1));
    check(!!d[fotoSha], "La foto guardada es idéntica byte a byte al archivo original");

    // ---------- persistencia tras cerrar ----------
    await ctx.close();
    ctx = await chromium.launchPersistentContext(perfil, opts); page = ctx.pages()[0] || await ctx.newPage(); vigilar(page);
    await ctx.setOffline(true);
    await page.goto(URL_APP); await page.waitForSelector("#lista .rec");
    check((await page.$$("#lista .rec")).length === 3, "Tras cerrar el navegador y reabrir sin conexión, los 3 registros siguen");

    // ---------- transcripción manual del audio y revisión ----------
    regs = await page.evaluate(() => window.__fp.allRegs());
    const id2 = regs.find((r) => !r.original.texto).id;
    await page.click(`[data-open="${id2}"]`); await page.fill("[data-transc]", "Sector 1 con riego desparejo, hay que revisar goteros. Calibre 22 mm.");
    await page.click("[data-gtransc]"); await page.waitForSelector("#gRev");
    let x2 = (await page.evaluate(() => window.__fp.allRegs())).find((r) => r.id === id2);
    check(x2.transcripciones.length === 1 && x2.lecturas.length === 1 && x2.original.archivos[0].sha256 === regs.find((r) => r.id === id2).original.archivos[0].sha256, "Audio + transcripción manual → borrador; audio original intacto");
    await page.fill("[data-f=texto] >> nth=0", "Riego desparejo en sector 1 (corregido por el asesor)");
    await page.click("#gRev"); await page.waitForFunction(() => /Revisión 1 guardada/.test(document.getElementById("dmsg").textContent));
    await page.click("#cerrar");
    x2 = (await page.evaluate(() => window.__fp.allRegs())).find((r) => r.id === id2);
    check(x2.revisiones.length === 1 && x2.lecturas.length === 1 && x2.rev === 4, "Revisión guardada como capa nueva; lectura y original conservados", "rev " + x2.rev);

    // ---------- respaldo: paquete sin conexión ----------
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#exportar")]);
    const zipPath = path.join(TMP, "respaldo.zip"); await dl.saveAs(zipPath);
    await page.waitForFunction(() => /creado y verificado/.test(document.getElementById("respMsg").textContent));
    check(fs.statSync(zipPath).size > 1000, "Paquete de respaldo creado sin conexión", dl.suggestedFilename());
    const unz = path.join(TMP, "unz"); fs.mkdirSync(unz);
    execFileSync("python3", ["-c", `import zipfile;zipfile.ZipFile('${zipPath}').extractall('${unz}')`]);
    let sumOk = true; try { execFileSync("sha256sum", ["-c", "--quiet", "SHA256SUMS"], { cwd: unz }); } catch (e) { sumOk = false; }
    check(sumOk, "sha256sum -c SHA256SUMS pasa sobre el paquete extraído con herramientas estándar");
    const diagTxt = fs.existsSync(path.join(unz, "diagnostico.txt")) ? fs.readFileSync(path.join(unz, "diagnostico.txt"), "utf8") : "";
    check(/FitoPulso Captura/.test(diagTxt) && /Almacenamiento persistente/.test(diagTxt), "El paquete incluye diagnostico.txt del teléfono (cubierto por SHA256SUMS)");
    const origs = fs.readdirSync(path.join(unz, "originales"));
    check(origs.length === 4 && origs.every((f) => sha(fs.readFileSync(path.join(unz, "originales", f))) === f.split(".")[0]), "Cada original del paquete se llama como su huella y coincide", origs.map((f) => f.split(".")[1]).join(","));
    check(/sin respaldo/.test(await page.textContent("#lista")) === false, "Todos los registros quedan marcados como respaldados");

    // ---------- recuperación: borrar todo e importar ----------
    const abiertos = await page.evaluate(() => { const d = [...document.querySelectorAll("dialog[open]")].map((x) => x.id + ":" + x.textContent.trim().slice(0, 80)); document.querySelectorAll("dialog[open]").forEach((x) => x.close()); return d; });
    if (abiertos.length) console.log("(aviso) diálogo abierto antes de borrar:", abiertos.join(" | "));
    // abrir «Diagnóstico» sin clic: en el Chromium de Actions el propio <details> intercepta el clic en su <summary>
    await page.evaluate(() => { document.getElementById("diag").open = true; }); await page.click("#borrarTodo"); await page.fill("#confBorrar", "BORRAR"); await page.click("#okBorrar");
    await page.waitForFunction(async () => (await window.__fp.allRegs()).length === 0);
    check(true, "Datos del teléfono borrados (simula pérdida)");
    await page.setInputFiles("#fImport", zipPath);
    await page.waitForFunction(() => /Recuperación verificada|No se pudo/.test(document.getElementById("respMsg").textContent));
    const rm = await page.textContent("#respMsg");
    check(/Recuperación verificada/.test(rm) && /3 nuevo/.test(rm) && /4\/4 archivos/.test(rm), "Recuperación desde paquete: 3 registros y 4/4 originales verificados", rm.trim());
    d = await dump(); okH = Object.entries(d).every(([h, b64]) => sha(Buffer.from(b64, "base64")) === h);
    check(okH && Object.keys(d).length === 4, "Tras recuperar, los bytes son idénticos (hash calculado fuera del navegador)");
    x2 = (await page.evaluate(() => window.__fp.allRegs())).find((r) => r.id === id2);
    check(x2 && x2.revisiones.length === 1 && x2.transcripciones.length === 1, "Recuperación conserva transcripción y revisión del asesor");
    const tiposOk = await page.evaluate(async () => { for (const r of await window.__fp.allRegs()) for (const a of r.original.archivos) { const b = await window.__fp.getOrig(a.sha256); if (b.blob.type !== a.mime) return false; } return true; });
    check(tiposOk, "Tipos de archivo restaurados (las fotos y audios se pueden ver y oír)");

    // paquete adulterado: se cambia un byte de una foto → debe rechazarse
    const bad = path.join(TMP, "adulterado.zip");
    execFileSync("python3", ["-c", `
import zipfile
src=zipfile.ZipFile('${zipPath}');dst=zipfile.ZipFile('${bad}','w',zipfile.ZIP_STORED)
done=False
for i in src.infolist():
    b=src.read(i.filename)
    if i.filename.endswith('.jpg') and not done:
        b=bytearray(b);b[len(b)//2]^=1;b=bytes(b);done=True
    dst.writestr(i.filename,b)
dst.close()`]);
    const antes = (await page.evaluate(() => window.__fp.allRegs())).length;
    await page.setInputFiles("#fImport", bad);
    await page.waitForFunction(() => /rechazado|No se pudo/.test(document.getElementById("respMsg").textContent));
    check(/rechazado/.test(await page.textContent("#respMsg")) && (await page.evaluate(() => window.__fp.allRegs())).length === antes, "Paquete con una foto alterada se rechaza sin importar nada", (await page.textContent("#respMsg")).trim().slice(0, 90));

    // ---------- transcripción con Whisper en el PC (motor de prueba) y vuelta a la app ----------
    const trans = path.join(TMP, "respaldo-transcrito.zip");
    const outT = execFileSync("python3", [path.join(ROOT, "herramientas/transcribir_paquete.py"), zipPath, "--motor", "prueba", "--salida", trans]).toString();
    check(/1 audio\(s\) transcritos/.test(outT), "Herramienta de PC transcribe el audio pendiente del paquete", outT.trim().split("\n").pop());
    await page.setInputFiles("#fImport", trans);
    await page.waitForFunction(() => /Recuperación verificada|No se pudo|rechazado/.test(document.getElementById("respMsg").textContent) && /borrador/.test(document.getElementById("respMsg").textContent), null, { timeout: 10000 }).catch(() => {});
    const tm = await page.textContent("#respMsg");
    x2 = (await page.evaluate(() => window.__fp.allRegs())).find((r) => r.original.archivos.length === 1 && !r.original.texto);
    const rr1 = (await page.evaluate(() => window.__fp.allRegs())).find((r) => r.original.texto.includes("polilla"));
    check(/Recuperación verificada/.test(tm) && rr1.transcripciones.some((t) => t.motor === "prueba") && rr1.lecturas.length === 2, "Paquete transcrito se importa: transcripción como capa y borrador nuevo", tm.trim().slice(0, 100));
    check(x2.revisiones.length === 1 && x2.transcripciones.length === 1, "La fusión conserva la revisión y transcripción previas del asesor");

    // ---------- casos reales de la prueba en el teléfono (NG-PFM-5): textos reales, audio sintético ----------
    const fix = path.join(TMP, "casos-reales.zip");
    execFileSync("python3", [path.join(ROOT, "pruebas/fixtures/crear_paquete_casos_reales.py"), fix]);
    await page.setInputFiles("#fImport", fix);
    await page.waitForFunction(() => /Recuperación verificada|No se pudo|rechazado/.test(document.getElementById("respMsg").textContent) && /borrador/.test(document.getElementById("respMsg").textContent), null, { timeout: 10000 }).catch(() => {});
    const todos = await page.evaluate(() => window.__fp.allRegs());
    const c4 = todos.find((r) => r.id === "caso-s4"), c1 = todos.find((r) => r.id === "caso-s1");
    const l4 = c4 && c4.lecturas[c4.lecturas.length - 1], l1 = c1 && c1.lecturas[c1.lecturas.length - 1];
    check(l4 && new Set(l4.items.map((i) => i.fuente)).size === 5, "Caso real sector 4: el borrador combina los 5 audios", l4 && l4.items.length + " ítems");
    const t4 = l4 ? l4.items.flatMap((i) => i.temas) : [];
    check(["polilla del tomate (Tuta absoluta) en ápices", "maleza", "racimos simples", "aborto floral", "injerto franqueado (raíces sobre el injerto)", "racimos ocultos en el follaje"].every((t) => t4.includes(t)), "Caso real sector 4: Tuta en ápices, maleza, racimos simples, aborto floral, injerto franqueado, racimos ocultos");
    check(l1 && l1.discrepancia_nota_audio && l1.items.some((i) => i.temas.includes("polinización (abejorros)") && i.alertas.length), "Caso real sector 1: polinización deficiente y duda por nota distinta del audio");
    if (!(await page.isVisible('[data-open="caso-s4"]'))) await page.click("#histSum"); // registros de otros días: en «Jornadas anteriores»
    await page.click('[data-open="caso-s4"]'); await sleep(300);
    const fichaTxt = await page.textContent("#dlgIn");
    check((fichaTxt.match(/Audio \d de 5/g) || []).length === 5 && /Tuta absoluta/.test(fichaTxt) && /Alerta/.test(fichaTxt), "La ficha muestra los 5 audios con su transcripción, temas y alertas");
    await page.screenshot({ path: path.join(TMP, "ficha-caso-real.png"), fullPage: false });
    await page.click("#cerrar");

    // ---------- con conexión: servidor de sincronización ----------
    await ctx.setOffline(false); await sleep(300);
    await page.click("#srvBox summary"); await page.fill("#srvUrl", SRV); await page.click("#srvGuardar");
    await page.waitForFunction(() => /Sincronizado|No se pudo/.test(document.getElementById("srvMsg").textContent), null, { timeout: 15000 });
    const sm = await page.textContent("#srvMsg");
    check(/Sincronizado · 5 registro/.test(sm) && /10 original/.test(sm), "Sincronización: 5 registros y 10 originales subidos", sm.trim());
    const so = fs.readdirSync(path.join(datosSrv, "originales"));
    check(so.length === 10 && so.every((h) => sha(fs.readFileSync(path.join(datosSrv, "originales", h))) === h), "En el servidor cada original tiene su huella exacta");
    await page.evaluate(() => (document.getElementById("srvMsg").textContent = ""));
    await page.click("#srvSync"); await page.waitForFunction(() => /Sincronizado/.test(document.getElementById("srvMsg").textContent));
    check(/0 registro/.test(await page.textContent("#srvMsg")), "Re-sincronizar no duplica (idempotente)", (await page.textContent("#srvMsg")).trim());

    // registro creado sin conexión se sincroniza solo al volver la señal
    await ctx.setOffline(true);
    await page.fill("#texto", "Sector 1 sin señal: trips en brotes."); await page.click("#guardar");
    await page.waitForFunction(() => /Guardado y verificado/.test(document.getElementById("msg").textContent));
    await ctx.setOffline(false);
    let auto = false; for (let i = 0; i < 30 && !auto; i++) { await sleep(300); auto = fs.readdirSync(path.join(datosSrv, "registros")).length === 6; }
    check(auto, "Al volver la señal se sincroniza solo el registro hecho sin conexión");

    // pérdida total del teléfono → recuperar del servidor
    await page.click("#borrarTodo"); await page.fill("#confBorrar", "BORRAR"); await page.click("#okBorrar");
    await page.waitForFunction(async () => (await window.__fp.allRegs()).length === 0);
    await page.click("#srvBajar"); await page.waitForFunction(() => /Recuperado del servidor|huella/.test(document.getElementById("srvMsg").textContent));
    check(/6 registro/.test(await page.textContent("#srvMsg")), "Recuperación desde el servidor: 6 registros", (await page.textContent("#srvMsg")).trim());
    d = await dump(); okH = Object.entries(d).every(([h, b64]) => sha(Buffer.from(b64, "base64")) === h);
    check(okH && Object.keys(d).length === 10, "Originales bajados del servidor idénticos");
    const v = await page.evaluate(() => window.__fp.verificarLocal());
    check(v.bad.length === 0 && v.ok === 10, "Verificación local tras recuperar del servidor", `${v.ok}/${v.n}`);

    // servidor rechaza alterar un original ya sincronizado
    const one = (await page.evaluate(() => window.__fp.allRegs()))[0]; const t = JSON.parse(JSON.stringify(one)); t.original.texto += " (alterado)"; t.rev += 10; delete t.sync;
    const resp = await fetch(SRV + "/registros/" + t.id, { method: "PUT", body: JSON.stringify(t) });
    check(resp.status === 409, "El servidor rechaza cambiar un original ya guardado", resp.status);
    const bad2 = await fetch(SRV + "/originales/" + "0".repeat(64), { method: "PUT", body: "hola" });
    check(bad2.status === 422, "El servidor rechaza un archivo cuya huella no coincide", bad2.status);

    // ---------- captura en curso: no se pierde sin tocar «Guardar» ----------
    await ctx.setOffline(true);
    const nAntes = (await page.evaluate(() => window.__fp.allRegs())).length;
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.selectOption("#predio", "p-tilos"); await page.click('[data-s="s3"]');
    await page.click("#dictar"); await sleep(2500); await page.click("#dictar"); await page.waitForSelector("#adjuntos audio");
    await page.setInputFiles("#fFoto", foto1);
    await page.fill("#texto", "Captura sin guardar: polilla en ápices del sector 3");
    for (let i = 0; i < 40; i++) { const c = await page.evaluate(async () => { await window.__fp.esperar(); return window.__fp.captura(); }); if (c && c.items.length === 2 && /sin guardar/.test(c.texto)) break; await sleep(200); }
    const cap1 = await page.evaluate(() => window.__fp.captura());
    check(!(await page.isHidden("#enCurso")), "Aviso «captura en curso guardada en el teléfono» visible");
    await page.reload(); await page.waitForFunction(() => /Se recuperó una captura/.test(document.getElementById("msg").textContent), null, { timeout: 8000 }).catch(() => {});
    check(/Se recuperó una captura/.test(await page.textContent("#msg")) && (await page.$$("#adjuntos audio")).length === 1 && (await page.$$("#adjuntos img")).length === 1 && /sin guardar/.test(await page.inputValue("#texto")), "Tras recargar sin guardar: audio, foto y nota recuperados", (await page.textContent("#msg")).trim().slice(0, 80));
    check(await page.getAttribute('[data-s="s3"]', "aria-pressed") === "true", "Se recupera también el sector elegido");
    const shasCap = cap1.items.map((i) => i.sha256);
    const bytesOk = await page.evaluate(async (hs) => { for (const h of hs) { const b = await window.__fp.getOrig(h); if (!b || await window.__fp.sha(b.blob) !== h) return false; } return true; }, shasCap);
    check(bytesOk && shasCap.includes(sha(fs.readFileSync(foto1))), "Los archivos de la captura en curso están en el teléfono con su huella (la foto, idéntica al original)");

    // grabación cortada: se cierra el navegador mientras graba
    await page.click("#dictar"); await sleep(4500);
    await ctx.close();
    ctx = await chromium.launchPersistentContext(perfil, opts); page = ctx.pages()[0] || await ctx.newPage(); vigilar(page); await ctx.setOffline(true);
    await page.goto(URL_APP); await page.waitForFunction(() => /Se recuperó una captura/.test(document.getElementById("msg").textContent), null, { timeout: 10000 }).catch(() => {});
    const m2 = await page.textContent("#msg");
    check(/grabación interrumpida/.test(m2) && (await page.$$("#adjuntos audio")).length === 2 && (await page.$$("#adjuntos img")).length === 1, "Navegador cerrado mientras grababa: se rescata la grabación interrumpida y lo anterior", m2.trim().slice(0, 100));
    const capInt = await page.evaluate(async () => { await window.__fp.esperar(); return window.__fp.captura(); });
    const audInt = capInt && capInt.items.find((i) => /interrumpido/.test(i.nombre));
    check(audInt && audInt.bytes > 2000, "La grabación interrumpida tiene contenido", audInt && audInt.bytes + " bytes");

    // respaldar con captura pendiente: avisa y ofrece guardarla
    const [dl2] = await Promise.all([page.waitForEvent("download", { timeout: 20000 }), (async () => { await page.click("#exportar"); await page.waitForSelector("#cpGuardar"); check(/captura sin guardar/.test(await page.textContent("#dlgIn")), "Al respaldar con una captura sin guardar, la app avisa"); await page.click("#cpGuardar"); })()]);
    const zip2 = path.join(TMP, "respaldo-2.zip"); await dl2.saveAs(zip2);
    const regs2 = await page.evaluate(() => window.__fp.allRegs());
    const nuevo = regs2.find((r) => /sin guardar/.test(r.original.texto));
    check(regs2.length === nAntes + 1 && nuevo && nuevo.original.archivos.length === 3, "«Guardar y respaldar» crea el registro con los 3 archivos", regs2.length + " registros");
    const unz2 = path.join(TMP, "unz2"); fs.mkdirSync(unz2);
    execFileSync("python3", ["-c", `import zipfile;zipfile.ZipFile('${zip2}').extractall('${unz2}')`]);
    check(fs.existsSync(path.join(unz2, "registros", nuevo.id + ".json")) && nuevo.original.archivos.every((a) => fs.readdirSync(path.join(unz2, "originales")).some((f) => f.startsWith(a.sha256))), "El paquete incluye el registro recién guardado y sus originales");
    check(!(await page.evaluate(() => window.__fp.captura())) && await page.isHidden("#enCurso"), "Tras guardar, ya no queda captura en curso");
    await ctx.setOffline(false);

    // ---------- diagnóstico del teléfono ----------
    await page.evaluate(() => { document.getElementById("diag").open = true; });
    await page.click("#autoprueba"); await page.waitForFunction(() => /Huellas locales/.test(document.getElementById("verRes").textContent), null, { timeout: 20000 });
    const diag = await page.textContent("#verRes");
    fs.writeFileSync(path.join(TMP, "diagnostico.txt"), diag);
    check(/✓ Micrófono/.test(diag) && /✓ Cámara/.test(diag) && /✓ Guardar y releer/.test(diag) && /✓ Funciona sin conexión/.test(diag), "Diagnóstico: micrófono, cámara, base local y modo sin conexión OK");
    console.log(diag.split("\n").map((l) => "   " + l).join("\n"));

    // ---------- presentación ----------
    const sw = await page.evaluate(() => document.documentElement.scrollWidth);
    // lo que importa al usuario: que la página no se pueda correr hacia el lado (en Actions scrollWidth da 368 sin ningún elemento visible fuera)
    const corre = await page.evaluate(() => { window.scrollTo(500, window.scrollY); const x = window.scrollX; window.scrollTo(0, window.scrollY); return x; });
    const anchos = await page.evaluate(() => [...document.querySelectorAll("body *")].filter((e) => e.getBoundingClientRect().right > 360.5 && e.getClientRects().length).slice(0, 6).map((e) => e.tagName.toLowerCase() + (e.id ? "#" + e.id : "") + (e.className && typeof e.className === "string" ? "." + e.className.split(" ")[0] : "") + "→" + Math.round(e.getBoundingClientRect().right)).join(", "));
    check(sw <= 360 || (corre === 0 && !anchos), "Sin desplazamiento lateral a 360 px", sw + " · se corre " + corre + " px" + (anchos ? " · se salen: " + anchos : ""));
    await page.screenshot({ path: path.join(TMP, "pantalla.png"), fullPage: true });
    await page.evaluate(() => window.scrollTo(0, 0)); await page.click(`[data-open="${regs.find((r) => r.original.texto.includes("polilla")).id}"]`); await sleep(400);
    await page.screenshot({ path: path.join(TMP, "ficha.png") });
    check(errores.length === 0, "Sin errores de JavaScript", errores.slice(0, 3).join(" | "));
  } catch (e) { check(false, "Excepción en la prueba", e.message.split("\n").slice(0, 12).join(" ¦ ") + " · url=" + (() => { try { return page.url(); } catch (_) { return "?"; } })() + " · páginas=" + ctx.pages().length); try { await page.screenshot({ path: path.join(TMP, "error.png"), fullPage: true }); } catch (_) {} }
  await ctx.close(); procs.forEach((p) => p.kill());
  const resumen = `\n${res.length - fallos}/${res.length} pruebas pasaron · ${new Date().toISOString()} · ${URL_APP}\nEvidencias: ${TMP}`;
  console.log(resumen);
  fs.writeFileSync(path.join(TMP, "resultados.txt"), res.join("\n") + resumen + "\n");
  process.exit(fallos ? 1 : 0);
})();
