// Franja y botón fijos (16-12-2026): arriba, siempre a la vista, el predio y sector en que se trabaja;
// abajo, el botón fijo es «Guardar en el teléfono» (Respaldar pasa a la sección 4). Solo datos sintéticos.
// Origen: en terreno el director no veía en qué predio estaba al bajar por la pantalla, y el botón fijo era «Respaldar».
// Uso: node pruebas/franja.cjs [carpeta-salida]
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), os = require("os");
const { spawn } = require("child_process");

const APP = path.resolve(__dirname, ".."), OUT = path.resolve(process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), "fp-franja-")));
fs.mkdirSync(OUT, { recursive: true });
const PUERTO = 8094, URL_APP = `http://localhost:${PUERTO}/`;
let ok = 0, mal = 0;
const check = (c, n, det = "") => { if (c) ok++; else mal++; console.log(`${c ? "PASA" : "FALLA"} · ${n}${det !== "" ? " · " + det : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LUGAR = { latitude: -33.0500, longitude: -71.2000, accuracy: 8 };

(async () => {
  const srv = spawn("python3", ["-m", "http.server", String(PUERTO), "--bind", "127.0.0.1"], { cwd: APP, stdio: "ignore" }); await sleep(900);
  const ficha = { formato: "fitopulso-ficha-v1", generada: "2026-12-16T10:00:00Z", origen: "sintético de prueba",
    predios: [{ id: "pred_sur", nombre: "Predio Sur", org_id: "emp_a", sectores: [1, 2, 3].map((n) => ({ id: "sec_sur-" + n, n: "S" + n, d: "" })) },
              { id: "pred_largo", nombre: "Predio con un nombre bastante largo para la franja", org_id: "emp_b", sectores: [{ id: "sec_l-1", n: "L1", d: "" }] }] };
  const fFicha = path.join(OUT, "ficha.json"); fs.writeFileSync(fFicha, JSON.stringify(ficha));
  const ctx = await chromium.launchPersistentContext(path.join(OUT, "perfil"), { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, locale: "es-CL",
    permissions: ["geolocation"], geolocation: LUGAR });
  const page = ctx.pages()[0] || await ctx.newPage(); const errores = []; let paso = "inicio";
  page.on("pageerror", (e) => errores.push(e.message));
  const nRegs = () => page.evaluate(async () => (await window.__fp.allRegs()).length);
  const franja = () => page.textContent("#franjaTxt");
  // la franja se ve dentro de la pantalla (arriba) y el botón Guardar dentro de la pantalla (abajo)
  const aLaVista = (sel) => page.$eval(sel, (e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.height > 0; });
  const pos = (sel) => page.$eval(sel, (e) => JSON.stringify({ top: Math.round(e.getBoundingClientRect().top), bottom: Math.round(e.getBoundingClientRect().bottom), h: innerHeight }));
  try {
    paso = "abrir la app"; await page.goto(URL_APP); await page.waitForFunction(() => window.__fp && document.getElementById("predio").options.length > 0);
    paso = "cargar la ficha"; await page.setInputFiles("#fFicha", fFicha); await page.waitForFunction(() => /Ficha cargada/.test(document.getElementById("fichaMsg").textContent));

    // ---------- 1. franja arriba ----------
    check(/sin predio elegido/.test(await franja()), "sin predio elegido, la franja lo dice", await franja());
    check(await page.$eval("#franja", (e) => e.classList.contains("falta")), "sin predio, la franja va en color de aviso");
    await page.selectOption("#predio", "pred_sur");
    check(await franja() === "Predio Sur · todo el predio", "al elegir predio, la franja lo muestra", await franja());
    check(!(await page.$eval("#franja", (e) => e.classList.contains("falta"))), "con predio elegido, la franja deja el color de aviso");
    await page.click('[data-s="sec_sur-2"]');
    check(await franja() === "Predio Sur · S2", "al elegir sector, la franja lo muestra", await franja());
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight)); await sleep(300);
    check(await aLaVista("#franja"), "al bajar hasta el final, la franja sigue arriba a la vista");
    check(await page.$eval("#franja", (e) => e.getBoundingClientRect().top) <= 1, "la franja queda pegada al borde superior");
    await page.click("#franja"); await sleep(900);
    check(await aLaVista("#predio"), "al tocar la franja vuelve a «1. Predio y sector»");
    await page.selectOption("#predio", "pred_largo");
    const anchoF = await page.$eval("#franja", (e) => ({ sw: e.scrollWidth > e.clientWidth, w: e.getBoundingClientRect().width, doc: document.documentElement.scrollWidth }));
    check(anchoF.w <= 360 && anchoF.doc <= 360, "un nombre largo no ensancha la pantalla (se corta con «…»)", JSON.stringify(anchoF));
    const sec = await page.$eval("#franja .fs", (e) => { const r = e.getBoundingClientRect(); return r.right <= innerWidth && r.width > 0 && e.textContent; });
    check(sec && /todo el predio/.test(sec), "con nombre largo, el sector se sigue viendo entero", String(sec));
    await page.selectOption("#predio", "pred_sur"); await page.click('[data-s="sec_sur-2"]');

    // ---------- 2. botón fijo de abajo = Guardar ----------
    paso = "botón fijo";
    check(await page.textContent("#bar #guardarBar") === "Guardar en el teléfono", "el botón fijo de abajo es «Guardar en el teléfono»");
    check(!(await page.$("#bar #respaldarAhora")) && await page.$("#h-resp ~ #respaldarAhora") !== null, "«Respaldar» ya no está fijo: quedó en «4. Respaldo y recuperación»");
    await page.evaluate(() => scrollTo(0, 0)); await sleep(200);
    check(await aLaVista("#guardarBar"), "arriba de la pantalla, el botón Guardar está a la vista");
    paso = "guardar sin nada"; await page.click("#guardarBar"); await page.waitForFunction(() => /Dicta, toma una foto o escribe algo/.test(document.getElementById("msg").textContent));
    check(await nRegs() === 0, "sin nada capturado, el botón fijo avisa y no crea registros");
    await page.fill("#texto", "Nota sintética guardada con el botón fijo."); await page.dispatchEvent("#texto", "input"); await sleep(500);
    await page.evaluate(() => scrollTo(0, 0)); await sleep(200);
    paso = "guardar con nota"; await page.click("#guardarBar"); await page.waitForFunction(() => /Guardado y verificado/.test(document.getElementById("msg").textContent), null, { timeout: 15000 });
    check(await nRegs() === 1, "con una nota, el botón fijo guarda el registro (sin tener que bajar)");
    await sleep(900);
    check(await page.$eval("#msg", (e) => { const r = e.getBoundingClientRect(), b = document.getElementById("bar").getBoundingClientRect(), f = document.getElementById("franja").getBoundingClientRect(); return r.top >= f.bottom && r.bottom <= b.top; }), "tras tocarlo, la pantalla muestra el mensaje del guardado (entre la franja y el botón)", await pos("#msg"));
    const r = await page.evaluate(async () => (await window.__fp.allRegs())[0]);
    check(r.predio.id === "pred_sur" && r.sector.id === "sec_sur-2", "el registro queda en el predio y sector que mostraba la franja", r.predio.id + " " + r.sector.id);
    // sin predio: el botón fijo también exige elegirlo
    await page.evaluate(() => { localStorage.removeItem("fp-sel"); }); await page.setInputFiles("#fFicha", fFicha); await sleep(500);
    paso = "guardar sin predio"; await page.fill("#texto", "Nota sintética sin predio."); await page.click("#guardarBar");
    await page.waitForFunction(() => /Elige el predio antes de guardar/.test(document.getElementById("msg").textContent));
    check(await nRegs() === 1 && /sin predio elegido/.test(await franja()), "sin predio, el botón fijo no guarda y la franja lo marca");
    check(errores.length === 0, "sin errores de JavaScript en la página", errores.join(" | "));
  } catch (e) { check(false, "la prueba terminó por un error", "paso: " + paso + " · " + e.message.split("\n")[0] + " · ficha=" + (await page.textContent("#fichaMsg").catch(() => "")) + " · msg=" + (await page.textContent("#msg").catch(() => ""))); }
  finally { await ctx.close(); srv.kill(); console.log(`\n${ok} pasan, ${mal} fallan · salida: ${OUT}`); process.exit(mal ? 1 : 0); }
})();
