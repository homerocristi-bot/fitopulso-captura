// Visor de fotos (17-12-2026): tocar una miniatura abre la foto a pantalla completa, con + / − para acercar,
// y se cierra con ✕ o con «atrás» del teléfono. Origen: el director veía recuadros pequeños que no podía ampliar.
// Uso: node pruebas/visor.cjs [carpeta-salida]
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), os = require("os");
const { spawn, execFileSync } = require("child_process");
const APP = path.resolve(__dirname, ".."), OUT = path.resolve(process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), "fp-visor-")));
fs.mkdirSync(OUT, { recursive: true }); fs.rmSync(path.join(OUT, "perfil"), { recursive: true, force: true }); // perfil limpio: sin la app de una corrida anterior
const PUERTO = 8097, URL_APP = `http://localhost:${PUERTO}/`;
let ok = 0, mal = 0;
const check = (c, n, det = "") => { if (c) ok++; else mal++; console.log(`${c ? "PASA" : "FALLA"} · ${n}${det !== "" ? " · " + det : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const srv = spawn("python3", ["-m", "http.server", String(PUERTO), "--bind", "127.0.0.1"], { cwd: APP, stdio: "ignore" }); await sleep(900);
  const foto = path.join(OUT, "foto.jpg"); // foto sintética grande (1600×1200) con un detalle chico
  execFileSync("python3", ["-c", `from PIL import Image, ImageDraw\nim=Image.new('RGB',(1600,1200),(40,120,60));d=ImageDraw.Draw(im);d.rectangle((780,580,820,620),fill=(220,30,30));im.save(${JSON.stringify(foto)},quality=85)`]);
  const ctx = await chromium.launchPersistentContext(path.join(OUT, "perfil"), { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, locale: "es-CL" });
  const page = ctx.pages()[0] || await ctx.newPage(); const errores = []; page.on("pageerror", (e) => errores.push(e.message));
  try {
    await page.goto(URL_APP); await page.waitForFunction(() => window.__fp && document.getElementById("transitoEstado").textContent.length > 0, null, { timeout: 20000 }); // base local lista (una función async aquí no espera: su promesa ya cuenta como verdadera)
    await page.setInputFiles("#fFoto", foto); await page.waitForSelector(".att img", { timeout: 8000 });
    const mini = await page.$eval(".att img", (i) => i.getBoundingClientRect().width);
    check(mini <= 100, "la foto aparece como miniatura", Math.round(mini) + " px");
    await page.tap(".att img"); await page.waitForSelector("#visor[open]", { timeout: 3000 }).catch(() => {});
    await sleep(300);
    const g1 = await page.$eval("#vImg", (i) => i.getBoundingClientRect().width);
    check(await page.isVisible("#visor") && g1 >= 340, "al tocar la miniatura se abre grande, a lo ancho de la pantalla", Math.round(g1) + " px");
    await page.tap("#vMas"); await page.tap("#vMas"); await sleep(150);
    const g2 = await page.$eval("#vImg", (i) => i.getBoundingClientRect().width);
    check(g2 > g1 * 2, "con + se acerca (para ver un detalle)", Math.round(g2) + " px");
    const desplaza = await page.$eval("#vCaja", (c) => c.scrollWidth > c.clientWidth + 10);
    check(desplaza, "acercada, la foto se puede recorrer con el dedo");
    await page.tap("#vMenos"); await page.tap("#vMenos"); await page.tap("#vMenos"); await sleep(150);
    check(Math.abs((await page.$eval("#vImg", (i) => i.getBoundingClientRect().width)) - g1) < 2, "con − vuelve a la foto completa (no se achica más)");
    await page.tap("#vCerrar"); await sleep(300);
    check(!(await page.isVisible("#visor")), "✕ cierra la foto");
    await page.tap(".att img"); await sleep(300); await page.goBack().catch(() => {}); await sleep(400);
    check(!(await page.isVisible("#visor")) && (await page.url()).startsWith(URL_APP), "«atrás» del teléfono cierra la foto y deja la app abierta");
    check((await page.$$(".att img")).length === 1, "la foto sigue en la captura (el visor no la cambia)");
    // 30-12-2026: en un registro YA GUARDADO la foto ampliada se abría detrás de la ficha del registro y no se veía
    const fFicha = path.join(OUT, "ficha.json"); fs.writeFileSync(fFicha, JSON.stringify({ formato: "fitopulso-ficha-v1", predios: [{ id: "p1", nombre: "Predio Uno", org_id: "e1", sectores: [{ id: "s1", n: "S1", d: "" }] }] }));
    await page.setInputFiles("#fFicha", fFicha); await page.waitForFunction(() => /Ficha cargada/.test(document.getElementById("fichaMsg").textContent));
    await page.selectOption("#predio", "p1"); await page.click('[data-s="s1"]'); await page.click("#guardar");
    await page.waitForFunction(() => /Guardado y verificado/.test(document.getElementById("msg").textContent), null, { timeout: 15000 });
    const foto0 = () => page.evaluate(async () => { const r = (await window.__fp.allRegs())[0]; return JSON.stringify(r); }), antes = await foto0();
    await page.click("#lista [data-open]"); await page.waitForSelector("#dlg[open] .att img");
    const arriba = () => page.evaluate(() => { const e = document.elementFromPoint(innerWidth / 2, innerHeight / 2); return !!(e && e.closest("#visor")); });
    await page.tap("#dlg .att img"); await sleep(400);
    check(await arriba(), "foto de un registro guardado: se abre ENCIMA de la ficha del registro");
    await page.tap("#vMas"); await sleep(150);
    check((await page.$eval("#vImg", (i) => i.getBoundingClientRect().width)) > 500, "foto guardada: + acerca");
    await page.screenshot({ path: path.join(OUT, "guardada.png") });
    await page.tap("#vCerrar"); await sleep(400);
    check(!(await page.isVisible("#visor")) && await page.isVisible("#dlg"), "✕ cierra la foto y vuelve a la ficha del registro");
    await page.tap("#dlg .att img"); await sleep(300); await page.goBack().catch(() => {}); await sleep(400);
    check(!(await page.isVisible("#visor")) && await page.isVisible("#dlg"), "«atrás» cierra solo la foto: la ficha del registro sigue abierta");
    await page.tap("#dlg .att img"); await sleep(300); await page.keyboard.press("Escape"); await sleep(400);
    check(!(await page.isVisible("#visor")) && await page.isVisible("#dlg") && !(await page.evaluate(() => history.state && history.state.visor)), "si el navegador cierra la foto por su cuenta, no queda un «atrás» de más");
    check(await foto0() === antes, "el registro guardado no cambió por ver la foto");
    await page.screenshot({ path: path.join(OUT, "fin.png") });
  } catch (e) { check(false, "la prueba llegó al final", e.message.split("\n")[0]); }
  check(errores.length === 0, "sin errores en la página", errores.join(" | "));
  await ctx.close(); srv.kill();
  console.log(`\n${ok}/${ok + mal} pruebas del visor · evidencias en ${OUT}`); process.exit(mal ? 1 : 0);
})();
