// Panel «Suelo» (instrucción 0012): respaldo de Medir, terreno y bolsa separados, perfiles, antes y después de un riego, textura, sales,
// sin señal y regreso a la captura sin perder nada. Solo datos sintéticos.
// Uso: node pruebas/suelo.cjs <carpeta con la versión anterior> [carpeta-salida]
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), os = require("os"), crypto = require("crypto"); const { spawn } = require("child_process");
const APP = path.resolve(__dirname, ".."), ANT = path.resolve(process.argv[2]), OUT = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), "fp-suelo-")));
fs.mkdirSync(OUT, { recursive: true });
const PUERTO = 8112, URL_APP = `http://localhost:${PUERTO}/`, AHORA = "2026-12-30T18:00:00Z"; // 15:00 en Chile
let ok = 0, mal = 0; const check = (c, n, det = "") => { if (c) ok++; else mal++; console.log(`${c ? "PASA" : "FALLA"} · ${n}${det !== "" ? " · " + det : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let srv; const servir = async (dir) => { if (srv) { srv.kill(); await sleep(400); } srv = spawn("python3", ["-m", "http.server", String(PUERTO), "--bind", "127.0.0.1"], { cwd: dir, stdio: "ignore" }); await sleep(900); };
const archivo = (n, d) => { const r = path.join(OUT, n); fs.writeFileSync(r, typeof d === "string" ? d : JSON.stringify(d)); return r; };
const ficha = archivo("ficha.json", { formato: "fitopulso-ficha-v1", generada: "2026-12-22T10:00:00Z", origen: "sintético de prueba", predios: ["Boldo", "Canelo"].map((nombre, i) => ({ id: "pred_" + "bc"[i], nombre, org_id: "emp_x", sectores: [1, 2, 3].map((n) => ({ id: `sec_${"bc"[i]}-${n}`, n: "S" + n, d: "" })) })) });

/* Respaldo con la forma exacta de Medir (fp-local.js): cada registro lleva la huella de su JSON canónico. */
const canon = (v) => (Array.isArray(v) ? "[" + v.map(canon).join(",") + "]" : v && typeof v === "object" ? "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + canon(v[k])).join(",") + "}" : JSON.stringify(v));
const sella = (r) => ({ ...r, sha256: crypto.createHash("sha256").update(canon(r)).digest("hex") });
function respaldo(p, puntos, hechos, vinculos = []) {
  const lugares = [{ id: "emp_x", padre: null, nivel: "org", codigo: "X", nombre: "X" }, { id: p, padre: "emp_x", nivel: "predio", codigo: p, nombre: p === "pred_b" ? "Boldo" : "Canelo" }, ...[1, 2, 3].map((n) => ({ id: `sec_${p.slice(-1)}-${n}`, padre: p, nivel: "sector", codigo: "S" + n, nombre: "Sector " + n })), ...puntos.map(([id, s, codigo]) => ({ id, padre: s, nivel: "punto", codigo, nombre: null }))];
  return { formato: "fitopulso_ng_paquete_v1", creado_en: "2026-12-30T17:00:00Z", lugares: lugares.map(sella), recursos: [], hechos: hechos.map(sella), vinculos: vinculos.map(sella) };
}
const med = (id, lugar_id, en, prof, hum, ce, temp) => ({ id, lugar_id, tipo: "medicion_suelo", hecho_en: `2026-12-30T${en}:00.000Z`, autor: "Prueba", origen: "instrumento", texto: "Medición", datos: { prof, hum_raw: hum, ce_raw: ce, temp_raw: temp, n_lecturas: 6, instrumento: "FP-SINT", calibracion: "de fábrica" } });
const bolsa = (id, s, rep, hum, ce) => ({ id, lugar_id: s, tipo: "medicion", hecho_en: `2026-12-27T22:4${rep}:00.000Z`, autor: "Prueba", origen: "instrumento", texto: "Lectura en bolsa", datos: { clase: "lectura_en_bolsa", hum_raw: hum, ce_raw: ce, temp_raw: 248, n_lecturas: 6, repeticion: rep, instrumento: "FP-SINT", muestra: { desde_cm: 0, hasta_cm: 20 }, origen_registro: { valor_prof_en_medir: rep * 10 } } });
const hechos = [med("m1", "pt_1", "13:00", 10, 180, 700, 220), med("m2", "pt_1", "13:02", 20, 250, 800, 215), med("m3", "pt_1", "13:04", 30, 300, 900, 210),
  { id: "r1", lugar_id: "sec_b-1", tipo: "riego", hecho_en: "2026-12-30T13:30:00.000Z", texto: "Riego", datos: { informado_por: "Regador <uno>" } },
  med("m4", "pt_1d", "14:30", 10, 290, 760, 225), med("m5", "pt_1d", "14:32", 20, 265, 820, 218), med("m6", "pt_1d", "14:34", 30, 302, 905, 211),
  med("m7", "pt_1", "17:00", 10, 230, 740, 230), med("m8", "pt_1", "17:02", 10, 240, 750, 230), med("m9", "pt_1", "17:04", 10, 999, 999, 230),
  { id: "a1", lugar_id: "pt_1", tipo: "anulacion", hecho_en: "2026-12-30T17:05:00.000Z", texto: "Corrección", datos: { anula: "m9", motivo: "error" } }, { id: "n1", lugar_id: "pt_1d", tipo: "nota", hecho_en: "2026-12-30T14:40:00.000Z", texto: "después del riego de P1", datos: { sobre: "m4" } },
  ...[1, 2, 3].map((r) => bolsa("b1" + r, "sec_b-1", r, 240 + r * 10, 100 + r * 10)), ...[1, 2, 3].map((r) => bolsa("b2" + r, "sec_b-2", r, 300 + r * 10, 190))];
const P = respaldo("pred_b", [["pt_1", "sec_b-1", "P1"], ["pt_1d", "sec_b-1", "P1D"]], hechos, [{ de: "a1", relacion: "anula", a_hecho: "m9" }]);
const bueno = archivo("respaldo.json", P), otro = archivo("otro.json", respaldo("pred_c", [["pt_9", "sec_c-1", "P9"]], [med("c1", "pt_9", "12:00", 10, 111, 100, 200)]));
const alterado = JSON.parse(JSON.stringify(P)); alterado.hechos[0].datos.hum_raw = 500;

(async () => {
  const errores = []; const c = await chromium.launchPersistentContext(path.join(OUT, "perfil-" + Date.now()), { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, locale: "es-CL", timezoneId: "America/Santiago" });
  const p = c.pages()[0]; p.on("pageerror", (e) => errores.push(e.message)); await p.clock.setFixedTime(new Date(AHORA));
  const listo = () => p.waitForFunction(() => window.__fp && document.getElementById("predio").options.length > 0 && document.getElementById("resumen").textContent);
  const S = "#sueloIn ", txt = (q = "") => p.textContent(S + q), abrir = () => p.click("#suelo"), cerrar = () => p.click("#sueloCerrar"), cargar = async (a, re) => { await p.setInputFiles(S + '[data-c="archivo"]', a); await p.waitForFunction((x) => new RegExp(x).test((document.querySelector('#sueloIn [data-c="msg"]') || {}).textContent), re); };
  const fila = (cap) => txt(`[data-c="medido"] tr[data-capa="${cap}"]`), opciones = (s) => p.$$eval(S + `[data-c="${s}"] option`, (o) => o.map((x) => x.textContent)), elegir = async (s, re) => { const o = await p.$$eval(S + `[data-c="${s}"] option`, (o) => o.map((x) => [x.value, x.textContent])); await p.selectOption(S + `[data-c="${s}"]`, o.find((x) => re.test(x[1]))[0]); };
  const estado = () => p.evaluate(async () => JSON.stringify({ regs: (await window.__fp.allRegs()).sort((a, b) => a.id.localeCompare(b.id)), cap: ((await window.__fp.captura()) || {}).texto })), guardado = () => p.evaluate(() => JSON.stringify(Object.keys(localStorage).filter((k) => k.includes(":suelo:")).sort().map((k) => [k, localStorage.getItem(k)])));
  const cabe = () => p.evaluate(() => { const d = document.querySelector("#dlgSuelo"); return d.scrollWidth <= d.clientWidth; }), abre = (d) => p.evaluate((d) => { document.querySelector(`#sueloIn details[data-d="${d}"]`).open = true; }, d);
  try {
    await servir(ANT); await p.goto(URL_APP); await listo(); await p.setInputFiles("#fFicha", ficha); await p.waitForFunction(() => /Ficha cargada/.test(document.getElementById("fichaMsg").textContent));
    await p.evaluate(() => navigator.serviceWorker.ready.then(() => true)); await p.reload(); await listo(); await p.waitForFunction(() => !!navigator.serviceWorker.controller); await p.selectOption("#predio", "pred_b"); await p.click('[data-s="sec_b-1"]');
    await p.fill("#texto", "Guardado antes (sintético)."); await p.click("#guardarBar"); await p.waitForFunction(() => /Guardado y verificado/.test(document.getElementById("msg").textContent)); await p.fill("#texto", "Pendiente (sintético)."); await sleep(1500); await p.evaluate(() => window.__fp.esperar());
    const antes = await estado(); await servir(APP); await p.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update())); await p.waitForSelector("#actualizar", { timeout: 25000 }); await Promise.all([p.waitForEvent("load"), p.click("#actualizar")]); await listo(); await sleep(800);
    check(await estado() === antes && await p.inputValue("#texto") === "Pendiente (sintético).", "actualizar conserva el registro y la captura a medias");

    // carga
    await abrir(); check(/no tiene mediciones de FitoPocket/.test(await txt()), "sin mediciones lo dice");
    await cargar(archivo("malo.json", { formato: "otro" }), "No es un respaldo"); await cargar(archivo("alterado.json", alterado), "alterado o dañado"); check(await guardado() === "[]", "rechaza un archivo ajeno o alterado, y no guarda nada");
    await cargar(otro, "es de Canelo, no de Boldo"); check(/no tiene mediciones/.test(await txt()) && !/11,1/.test(await txt()), "el respaldo de otro predio no se muestra aquí");
    await cargar(bueno, "Cargadas 14 mediciones nuevas; hay 14 en total"); await cargar(bueno, "Sin mediciones nuevas"); check(true, "cargar dos veces no duplica"); check(/1 medición anulada/.test(await txt()) && !/99,9/.test(await txt()), "la medición anulada en Medir no se usa, y se dice");
    const datos = await guardado();

    // perfil, dudas y contexto
    const ms = await opciones("a"); check(ms.length === 5 && /^S1 · P1, 30-12|^S1 · P1, 30/.test(ms[0]), "separa visitas y muestras, la más nueva primero", ms.join(" / "));
    check(await p.$(S + '[data-c="dudosa"]') !== null && /promedio de 2/.test(await fila(10)), "dos lecturas a 10 cm sin 20 ni 30 quedan advertidas");
    await elegir("a", /P1D/); let t = await txt(); check(/29,0/.test(await fila(10)) && /0,760/.test(await fila(10)) && /22,5/.test(await fila(10)) && /30,2/.test(await fila(30)), "muestra los valores originales por profundidad", await fila(10));
    check(/medido en terreno/.test(t) && /1 h 0 min antes \(informado por Regador <uno>\)/.test(t) && /FP-SINT/.test(t) && /después del riego de P1/.test(t), "muestra riego previo, sonda, calibración y nota");

    // antes y después en dos puntos
    await p.click(S + '[data-c="antes"]'); t = await txt('[data-c="medido"]'); check(/A S1 · P1,/.test(t) && /B S1 · P1D/.test(t), "compara el antes (P1) con el después (P1D), en orden de tiempo");
    check(/18,0.*29,0.*\+11,0posible alza/.test(await fila(10)) && /\+0,2sin cambio distinguible/.test(await fila(30)), "da el cambio por profundidad y no exagera el menor de 3 puntos", await fila(10) + " / " + await fila(30));
    check(/dos puntos distintos/.test(t) && /un riego anotado/.test(t), "avisa que son dos puntos y que hubo un riego entre ambas"); check(await p.$$eval(S + '[data-c="medido"] svg circle', (x) => x.length) === 6, "dibuja los dos perfiles 10/20/30"); check(await cabe(), "cabe en 360 px"); await p.screenshot({ path: path.join(OUT, "1_antes_despues.png") });
    await p.click(S + '[data-v="ce"]'); check(/no comparable/.test(await fila(10)) && /comparable/.test(await fila(30)) && !/no comparable/.test(await fila(30)), "la CE solo se dice comparable con humedad y temperatura parecidas"); await p.click(S + '[data-v="hum"]');
    check(!(await opciones("b")).some((x) => /bolsa/.test(x)), "no ofrece comparar terreno con bolsa");

    // textura
    await abre("tex"); check(/Sin textura no se puede decir/.test(await txt('[data-c="textura"]')) && await p.$(S + '[data-c="ad"]') === null, "sin textura no calcula agua disponible");
    await elegir("tex", /^Franco$/); t = await txt('[data-c="agua"]'); check(/100|11\d/.test(t) && /excedente/.test(t), "sobre CC muestra el excedente, sin cortar en 100 %"); await elegir("tex", /^Arcilloso$/); t = await txt('[data-c="agua"]'); check(/Bajo PMP/.test(t) && /−\d+ %/.test(t), "bajo PMP muestra el déficit, sin cortar en 0 %");
    t = await txt('[data-c="textura"]'); check(/0 % es marchitez y 100 % es capacidad de campo/.test(t) && /umbral de riego, donde 0 % es el momento de regar/.test(t) && /supuesta para probar/.test(t) && /no medidos/.test(t), "dice la fórmula, la procedencia, el error y la diferencia con la escala de Medir");
    await elegir("proc", /medida/); check(/Escribe la arena/.test(await txt('[data-c="textura"]')), "una textura medida pide sus datos"); await p.fill(S + '[name="arena"]', "40"); await p.fill(S + '[name="arcilla"]', "20"); await p.click(S + '[data-c="granulo"] button'); check(/40 % arena, 20 % arcilla \(medida en laboratorio\): PMP 13,4 %, CC 27,4 %/.test(await txt('[data-c="textura"]')), "con arena y arcilla medidas usa esos valores");
    await elegir("tex", /^Franco$/); await p.evaluate(() => document.querySelector('#sueloIn [data-c="textura"]').scrollIntoView()); await p.screenshot({ path: path.join(OUT, "2_textura.png") });

    // sales
    await abre("sal"); await p.click(S + '[data-c="capas"] [data-capa="20"]'); const mueve = (v) => p.evaluate((v) => { const r = document.querySelector('#sueloIn [data-c="sim"]'); r.value = v; r.dispatchEvent(new Event("input", { bubbles: true })); }, v); await mueve(13.5); t = await txt('[data-c="sales"]');
    check(/1,96 veces más concentrada/.test(t) && /repartido en 4: llega a ×1,14/.test(t), "secar de 26,5 a 13,5 % concentra 1,96 veces; repartido en cuatro, 1,14"); check(/No incluye lavado, absorción por la planta, precipitación, sal que aporta el riego/.test(t) && /Redistribución/.test(t), "dice lo que la regla no incluye");
    check(/pendientes de corregir/.test(t) && /referencia es el extracto de laboratorio/.test(t) && !/ECw|Rhoades|Hilhorst/.test(await txt()), "la CE del agua y la normalizada quedan como pendientes de corregir, sin ninguna cifra"); check(await cabe(), "cabe en 360 px con todo abierto"); await p.evaluate(() => document.querySelector('#sueloIn [data-c="sales"]').scrollIntoView()); await p.screenshot({ path: path.join(OUT, "3_sales.png") });
    await mueve(40); check(/68 %|66 %/.test(await txt('[data-c="factor"]')) && /sin contar la sal que traiga el riego/.test(await txt('[data-c="factor"]')), "humedecer diluye y advierte la sal del riego"); await p.click(S + '[data-c="volver-sim"]'); check(/Mueve la humedad/.test(await txt('[data-c="factor"]')), "se puede volver a lo medido");
    check(await guardado() === datos && await estado() === antes, "mover controles no cambia mediciones, registros ni captura");

    // evolución, bolsa y sector
    await elegir("a", /P1, 30.*10:00/); await abre("evo"); check(/riego/.test(await txt('details[data-d="evo"] svg')) && await p.$$eval(S + 'details[data-d="evo"] circle', (x) => x.length) === 4, "la evolución usa solo ese punto y marca el riego"); 
    await elegir("a", /S1 · bolsa/); t = await txt(); check(/suelo en bolsa/.test(t) && /no representa la humedad/.test(t) && /promedio de 3/.test(t) && /25,0 a 27,0/.test(t) && !/10 cm|30 cm(?! se mide)/.test(await txt('[data-c="medido"]')), "la bolsa junta sus repeticiones y no las muestra como profundidades");
    await abre("orig"); check((await p.$$eval(S + 'details[data-d="orig"] tr[data-id]', (x) => x.map((r) => r.textContent))).join("|").match(/25,0.*26,0.*27,0/) !== null, "se llega a cada lectura original"); check((await opciones("b")).slice(1).every((x) => /bolsa/.test(x)), "una bolsa solo se compara con otra bolsa");
    await elegir("b", /S2/); check(/sectores distintos/.test(await txt('[data-c="medido"]')), "comparar dos sectores lo advierte"); await p.screenshot({ path: path.join(OUT, "4_bolsas.png") }); await p.click(S + '[data-c="sectores"] [data-s="sec_b-2"]'); check((await opciones("a")).length === 1, "el filtro de sector deja solo lo suyo");

    // un respaldo de otra versión de Medir, sin huellas, sin riego y con profundidad desconocida
    const raro = respaldo("pred_b", [["pt_r", "sec_b-3", "R1"]], [med("x1", "pt_r", "16:00", null, 210, 300, 200)]); raro.hechos.forEach((h) => delete h.sha256); await cargar(archivo("raro.json", raro), "Cargada 1 medic"); await p.click(S + '[data-c="sectores"] [data-s="sec_b-3"]'); t = await txt('[data-c="medido"]'); check(/sin dato21,0/.test(t) && /Riego previo: sin dato/.test(t), "sin profundidad ni riego anotado, dice «sin dato»");

    // sin señal, cambio de predio y regreso
    await cerrar(); check(await estado() === antes && await p.inputValue("#texto") === "Pendiente (sintético)." && await p.evaluate(() => window.__fp.sel().sector) === "sec_b-1", "al volver a la captura siguen la nota, el registro y el sector");
    srv.kill(); srv = null; await c.setOffline(true); await p.reload(); await listo(); await abrir(); await elegir("a", /P1D/); check(/29,0/.test(await fila(10)), "sin señal y tras reabrir, las mediciones siguen"); await cerrar();
    await p.selectOption("#predio", "pred_c"); await abrir(); t = await txt(); check(/Suelo · Canelo/.test(t) && /11,1/.test(t) && !/P1D/.test(t), "al cambiar de predio se ven solo las suyas"); await cerrar(); check(!errores.length, "sin errores de la página", errores.join(" | "));
  } catch (e) { mal++; console.log("FALLA · " + e.message.split("\n").slice(0, 3).join(" ")); await p.screenshot({ path: path.join(OUT, "falla.png") }); }
  await c.close(); if (srv) srv.kill(); console.log(`\n${ok} de ${ok + mal} pruebas pasan · ${OUT}`); process.exit(mal ? 1 : 0);
})();
