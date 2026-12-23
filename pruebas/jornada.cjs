// Jornada (15-12-2026): sin predio por defecto, aviso si el GPS no coincide con el predio elegido,
// y pantalla que muestra solo la jornada en curso con lo anterior en un historial aparte. Solo datos sintéticos.
// Origen: el 14-12 se guardaron capturas de un predio lejano en el predio que la app traía elegido por defecto,
// y la lista mezclaba todas las jornadas pasadas.
// Uso: node pruebas/jornada.cjs [carpeta-salida]
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), os = require("os");
const { spawn } = require("child_process");

const APP = path.resolve(__dirname, ".."), OUT = path.resolve(process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), "fp-jornada-")));
fs.mkdirSync(OUT, { recursive: true });
const PUERTO = 8093, URL_APP = `http://localhost:${PUERTO}/`;
let ok = 0, mal = 0;
const check = (c, n, det = "") => { if (c) ok++; else mal++; console.log(`${c ? "PASA" : "FALLA"} · ${n}${det !== "" ? " · " + det : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Dos lugares sintéticos a ~1.500 km uno del otro (centro y norte, coordenadas inventadas)
const LUGAR_A = { latitude: -33.0500, longitude: -71.2000, accuracy: 8 };
const LUGAR_B = { latitude: -18.4300, longitude: -70.1000, accuracy: 8 };

(async () => {
  const srv = spawn("python3", ["-m", "http.server", String(PUERTO), "--bind", "127.0.0.1"], { cwd: APP, stdio: "ignore" }); await sleep(900);
  const ficha = { formato: "fitopulso-ficha-v1", generada: "2026-12-15T10:00:00Z", origen: "sintético de prueba",
    predios: [{ id: "pred_sur", nombre: "Predio Sur", org_id: "emp_a", sectores: [1, 2, 3].map((n) => ({ id: "sec_sur-" + n, n: "S" + n, d: "" })) },
              { id: "pred_norte", nombre: "Predio Norte", org_id: "emp_b", sectores: [1, 2].map((n) => ({ id: "sec_norte-" + n, n: "L" + n, d: "" })) }] };
  const fFicha = path.join(OUT, "ficha.json"); fs.writeFileSync(fFicha, JSON.stringify(ficha));
  const ctx = await chromium.launchPersistentContext(path.join(OUT, "perfil"), { viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, locale: "es-CL",
    permissions: ["geolocation"], geolocation: LUGAR_A });
  const page = ctx.pages()[0] || await ctx.newPage(); const errores = [];
  page.on("pageerror", (e) => errores.push(e.message));
  const nRegs = () => page.evaluate(async () => (await window.__fp.allRegs()).length);
  const ultimo = () => page.evaluate(async () => (await window.__fp.allRegs()).sort((a, b) => b.creado.localeCompare(a.creado))[0]);
  // borra el mensaje anterior antes de esperar el nuevo (si no, un «Guardado» viejo daría por terminado el siguiente)
  const limpiarMsg = () => page.evaluate(() => { document.getElementById("msg").textContent = ""; });
  const guardado = () => page.waitForFunction(() => /Guardado y verificado/.test(document.getElementById("msg").textContent), null, { timeout: 15000 });
  try {
    await page.goto(URL_APP); await page.waitForFunction(() => window.__fp && document.getElementById("predio").options.length > 0 && document.getElementById("resumen").textContent); // «resumen» se escribe cuando la app terminó de abrir
    await page.setInputFiles("#fFicha", fFicha); await page.waitForFunction(() => /Ficha cargada/.test(document.getElementById("fichaMsg").textContent));

    // ---------- 1. sin predio por defecto ----------
    check(await page.inputValue("#predio") === "", "al cargar la ficha no queda ningún predio elegido", await page.inputValue("#predio"));
    check(/Elige el predio/.test(await page.textContent("#predio")), "la lista de predios muestra «— Elige el predio —»");
    check(await page.isVisible("#sinPredio"), "la pantalla pide elegir el predio (sin sectores de ningún predio)");
    await page.fill("#texto", "Nota sintética sin predio elegido."); await page.click("#guardar");
    await page.waitForFunction(() => /Elige el predio antes de guardar/.test(document.getElementById("msg").textContent));
    check(await nRegs() === 0, "no se puede guardar sin elegir predio (no se creó ningún registro)");
    check(await page.inputValue("#texto") === "Nota sintética sin predio elegido.", "lo escrito sigue en pantalla después del rechazo");
    await page.click("[data-toque]"); await page.waitForFunction(() => /Elige el predio antes de guardar/.test(document.getElementById("toqueMsg").textContent));
    check(await nRegs() === 0, "un toque tampoco se registra sin predio elegido");

    // ---------- 2. con predio elegido se guarda normal ----------
    await sleep(600); // primera posición GPS
    await page.selectOption("#predio", "pred_sur"); await page.click('[data-s="sec_sur-2"]');
    check(!(await page.$eval("#predio", (e) => e.classList.contains("falta"))), "al elegir el predio desaparece la marca de «falta elegir»");
    await limpiarMsg(); await page.click("#guardar"); await guardado();
    let r = await ultimo();
    check(r && r.predio.id === "pred_sur" && r.sector.id === "sec_sur-2", "con el predio elegido el registro queda en ese predio y sector", r && r.predio.id);
    // historia del predio Sur: 3 registros más con GPS en el lugar A
    for (let i = 0; i < 3; i++) { await page.fill("#texto", "Sur sintético " + i); await limpiarMsg(); await page.click("#guardar"); await guardado(); }
    // historia del predio Norte en el lugar B (se elige el predio y se confirma el aviso la primera vez no aplica: Norte aún no tiene historia)
    await ctx.setGeolocation(LUGAR_B); await sleep(1500);
    await page.selectOption("#predio", "pred_norte");
    for (let i = 0; i < 3; i++) { await page.fill("#texto", "Norte sintético " + i); await limpiarMsg(); await page.click("#guardar"); await guardado(); }
    check(await nRegs() === 7, "7 registros guardados (4 Sur + 3 Norte)", await nRegs());

    // ---------- 3. aviso si el GPS no coincide con el predio elegido ----------
    await page.selectOption("#predio", "pred_sur"); // estoy en el norte pero elijo Sur
    await page.fill("#texto", "Dictado del norte guardado por error en Sur (sintético)."); await page.click("#guardar");
    await page.waitForSelector("#avisoLugar");
    const aviso = await page.textContent("#avisoLugar");
    check(/Seguro que estás en Predio Sur/.test(aviso) && /km/.test(aviso), "aviso antes de guardar: el GPS está lejos del predio elegido", aviso.replace(/\s+/g, " ").slice(0, 120));
    check(/Parece que estás en .*Predio Norte/.test(aviso), "el aviso sugiere el predio que sí coincide con el GPS");
    check(await nRegs() === 7, "mientras el aviso está abierto no se guarda nada");
    await page.click("#lugarCambiar"); await guardado();
    r = await ultimo();
    check(r.predio.id === "pred_norte", "«Guardar en Predio Norte» lo guarda en el predio correcto", r.predio.id);
    check(await page.inputValue("#predio") === "pred_norte", "y deja elegido el predio correcto en pantalla");
    // guardar igual en el predio lejano: queda anotado
    await page.selectOption("#predio", "pred_sur");
    await page.fill("#texto", "Lo guardo igual en Sur (sintético)."); await page.click("#guardar"); await page.waitForSelector("#avisoLugar");
    await page.click("#lugarIgual"); await guardado();
    r = await ultimo();
    check(r.predio.id === "pred_sur" && r.captura.aviso_lugar && r.captura.aviso_lugar.distancia_km > 1000, "«Sí, guardar» guarda en el predio elegido y anota el aviso en el registro", JSON.stringify(r.captura.aviso_lugar));
    await page.fill("#texto", "Segundo en Sur, ya confirmado (sintético)."); await limpiarMsg(); await page.click("#guardar"); await guardado();
    check(!(await page.$("#avisoLugar")), "confirmado una vez, no vuelve a preguntar por el mismo predio en la jornada");
    // el toque también avisa
    await page.selectOption("#predio", "pred_sur"); // al cambiar de predio se pierde la confirmación
    await page.click("[data-toque]"); await page.waitForSelector("#toqueMsg #avisoLugar");
    check(true, "un toque con GPS lejos del predio también muestra el aviso");
    await page.click("#lugarOtro");
    check(await nRegs() === 10, "«Elegir otro predio» no guarda nada", await nRegs());
    // en el lugar correcto no hay aviso
    await ctx.setGeolocation(LUGAR_A); await sleep(1500);
    await page.fill("#texto", "En Sur estando en Sur (sintético)."); await limpiarMsg(); await page.click("#guardar"); await guardado();
    check(true, "con el GPS dentro del predio elegido se guarda sin aviso");
    // «Otro predio» nunca avisa
    await ctx.setGeolocation(LUGAR_B); await sleep(1500);
    await page.selectOption("#predio", "otro"); await page.fill("#texto", "Otro predio (sintético)."); await limpiarMsg(); await page.click("#guardar"); await guardado();
    check(true, "«Otro predio (lo digo al dictar)» se guarda sin aviso");

    await page.selectOption("#predio", "pred_norte"); await page.reload(); await page.waitForFunction(() => window.__fp && window.__fp.ficha());
    await page.waitForFunction(() => document.getElementById("predio").value === "pred_norte", null, { timeout: 5000 }).catch(() => {});
    check(await page.inputValue("#predio") === "pred_norte", "dentro de la misma jornada, al reabrir la app el predio elegido se mantiene", await page.inputValue("#predio"));

    // ---------- 4. solo la jornada en curso; lo anterior en historial aparte ----------
    // se simulan 3 registros de días anteriores (copias sintéticas con otra fecha) y una selección guardada ayer
    await page.evaluate(async () => {
      const regs = await window.__fp.allRegs(); const base = regs[0];
      const db = await new Promise((res, rej) => { const q = indexedDB.open("fitopulso-captura", 1); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
      const d = (n) => new Date(Date.now() - n * 86400e3).toISOString();
      await new Promise((res, rej) => { const t = db.transaction("registros", "readwrite"); const os = t.objectStore("registros");
        [[1, "a"], [1, "b"], [3, "c"]].forEach(([n, k]) => os.put({ ...base, id: "antiguo-" + k, creado: d(n), modificado: d(n), original: { ...base.original, texto: "Registro antiguo " + k } }));
        t.oncomplete = res; t.onerror = () => rej(t.error); });
      localStorage.setItem("fp-sel", JSON.stringify({ predio: "pred_sur", sector: "sec_sur-1", dia: window.__fp.diaLocal(Date.now() - 86400e3) }));
    });
    await page.reload(); await page.waitForFunction(() => /Jornada de hoy/.test(document.getElementById("resumen").textContent));
    check(await page.inputValue("#predio") === "", "al empezar un día nuevo el predio de ayer NO queda elegido", await page.inputValue("#predio"));
    const enLista = await page.$$eval("#lista article", (a) => a.length), total = await nRegs();
    check(enLista === total - 3, "la pantalla muestra solo los registros de hoy", `${enLista} de ${total}`);
    check(/Jornada de hoy: \d+ registro/.test(await page.textContent("#resumen")), "el resumen habla de la jornada de hoy", await page.textContent("#resumen"));
    check(await page.isVisible("#historial") && !(await page.$eval("#historial", (d) => d.open)), "el historial aparece cerrado, aparte");
    check(/3 registro\(s\) en 2 día\(s\)/.test(await page.textContent("#histSum")), "el historial dice cuántos registros y días tiene", await page.textContent("#histSum"));
    check(await page.$$eval("#listaHist article", (a) => a.length) === 0, "cerrado, el historial no dibuja nada (pantalla liviana)");
    await page.click("#histSum"); await page.waitForSelector("#listaHist article");
    check(await page.$$eval("#listaHist article", (a) => a.length) === 3, "al abrirlo muestra los 3 registros anteriores");
    check(await page.$$eval("#listaHist h3.dia", (a) => a.length) === 2, "agrupados por día (2 encabezados)");
    await page.click('#listaHist [data-open="antiguo-c"]'); await page.waitForSelector("#dlg[open]");
    check(/Registro antiguo c/.test(await page.textContent("#dlgIn")), "un registro del historial se abre igual que antes");
    await page.click("#cerrar");
    check(errores.length === 0, "sin errores de JavaScript en la página", errores.join(" | "));
  } catch (e) { check(false, "la prueba terminó por un error", e.message.split("\n")[0] + " · msg=" + (await page.textContent("#msg").catch(() => "")) + " · toque=" + (await page.textContent("#toqueMsg").catch(() => ""))); }
  finally { await ctx.close(); srv.kill(); console.log(`\n${ok} pasan, ${mal} fallan · salida: ${OUT}`); process.exit(mal ? 1 : 0); }
})();
