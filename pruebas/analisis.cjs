// NG-ENT-1 etapa 1 · Ficha del predio como entorno de trabajo: paneles, selector de sector y panel «Análisis»
// contra el núcleo simulado (public.app_analisis REAL en Postgres local con RLS, datos sintéticos de datos_analisis.sql).
// Correr con: NUCLEO_DB=ngla sh pruebas/correr-ficha.sh <puerto_pg> pruebas/analisis.cjs
const { chromium } = require("playwright"); let n = 0, f = 0; const ok = (c, m) => { n++; if (!c) f++; console.log((c ? "✓ " : "✗ ") + m); };
const URL = "http://localhost:8090/"; const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function ready(p) { for (let i = 0; i < 100; i++) { if (await p.evaluate(async () => { try { await window.__fp.allRegs(); return !!window.__central; } catch (e) { return false; } })) return; await sleep(100); } }
async function equipo(b) {
  const c = await b.newContext({ viewport: { width: 400, height: 850 }, locale: "es-CL", timezoneId: "America/Santiago" });
  await c.addInitScript(() => { window.FP_MOSTRAR_PRUEBA = true; addEventListener("DOMContentLoaded", () => { const d = document.getElementById("fichaBox"); if (d) d.open = true; }); }); // el núcleo local de prueba usa organizaciones sintéticas (org-…)
  const p = await c.newPage(); const errores = []; p.on("pageerror", (e) => errores.push(e.message)); await p.goto(URL); await ready(p); return { c, p, errores };
}
const elegirPredio = async (p, id = "pd-t") => { await p.waitForFunction((i) => [...document.querySelectorAll("#predio option")].some((o) => o.value === i), id, { timeout: 8000 }).catch(() => {}); if (await p.$(`#predio option[value="${id}"]`)) { await p.selectOption("#predio", id); await sleep(900); } };
async function entrar(p, u) { await p.fill("#psCorreo", u + ".prueba@fitopulso.test"); await p.fill("#psClave", "x"); await p.click("#psEntrar"); await sleep(1800); await elegirPredio(p); } // en la app única el predio se elige arriba, una sola vez
const rpc = async (fn, args, uid = "u-ana-0001") => (await fetch("http://localhost:8092/rest/v1/rpc/" + fn, { method: "POST", headers: { authorization: "Bearer " + uid, "content-type": "application/json" }, body: JSON.stringify(args) })).json();
const esperar = (p, re, sel = "#cePanel") => p.waitForFunction(([r, s]) => new RegExp(r).test((document.querySelector(s) || {}).textContent || ""), [re, sel], { timeout: 6000 }).catch(() => {});
const filas = (p) => p.$$eval(".tabla-an tbody tr", (t) => t.map((r) => [...r.cells].map((c) => c.textContent)));
const cab = (p) => p.$$eval(".tabla-an thead th", (t) => t.map((c) => c.childNodes[0].textContent));
(async () => {
  const b = await chromium.launch(); const A = await equipo(b); const p = A.p;
  await entrar(p, "ana"); await p.click('#ceTabs [data-t="ficha"]'); await esperar(p, "Pendientes", "#ceFicha");
  const pan = await p.$$eval("#cePaneles [data-panel]", (x) => x.map((b) => b.textContent));
  ok(pan.join("|") === "Pendientes|Visitas|Análisis|Suelo|Clima|Informes", "1 la ficha trae sus seis botones: Pendientes, Visitas, Análisis, Suelo, Clima e Informes");
  ok(/Consultas sin responder/.test(await p.textContent("#cePanel")), "2 abre en Pendientes");
  // Análisis de todo el predio
  const t0 = Date.now(); await p.click('#cePaneles [data-panel="analisis"]'); await esperar(p, "análisis, del más reciente"); const ms = Date.now() - t0;
  const base = await rpc("app_analisis", { p_predio: "pd-t" });
  const clases = await p.$$eval("#anClases .chip", (x) => x.map((b) => b.textContent));
  ok(clases.join("|") === "Suelo · 3|Savia (pecíolo) · 1|Savia (lámina) · 1|Agua · 1" && base.resumen.analisis === 6, "3 tipos de análisis con su cantidad, iguales a la base (" + clases.join(", ") + ")");
  ok(ms < 3000, `4 el panel Análisis abre en menos de 3 s (${ms} ms)`);
  let F = await filas(p), C = await cab(p);
  ok(C.join() === "Fecha,Sector,pH,CE,NO3" && F.length === 3 && F.map((r) => r[1]).join() === "S1,S1,S1", "5 tabla de suelo: fecha, sector y parámetros en orden, del más reciente al más antiguo");
  // mismos números que la base (valores vigentes, ya corregidos)
  const suelo = base.analisis.filter((a) => a.datos.clase === "suelo").sort((a, b) => b.fecha.localeCompare(a.fecha));
  const igual = suelo.length === F.length && suelo.every((a, i) => ["pH", "CE", "NO3"].every((k, j) => parseFloat(F[i][2 + j].replace(",", ".")) === a.datos.parametros[k].valor));
  ok(igual, "6 cada valor de la tabla es el mismo de la base");
  const tituloCorr = await p.$eval('.tabla-an tbody tr:first-child abbr[title^="corregido"]', (x) => x.title).catch(() => "");
  ok(/^24-nov-2026/.test(F[0][0]) && F[0][2].startsWith("7,1") && tituloCorr === "corregido; antes 71", "7 corrección confirmada: muestra el valor vigente con ✎ y el original al pasar el dedo");
  ok(/^15-abr-2026\?/.test(F[1][0]) && /1 con año deducido/.test(await p.textContent("#cePanel")), "8 año deducido marcado con «?» y contado");
  ok((await p.$$("#anSectores [data-s]")).length >= 1 && (await p.$$('#anSectores [aria-pressed="true"]')).length === 1 && (await p.$$(".graf-an")).length === 1, "9 con todo el predio, la evolución muestra un sector y deja agregar otros");
  await p.click('#anClases [data-c="agua"]'); await esperar(p, "1 análisis");
  F = await filas(p); if (process.env.VER) console.log(F, await cab(p)); ok(F.length === 1 && F[0][1] === "Predio" && (await cab(p)).join() === "Fecha,Sector,CE,Cl", "10 análisis de todo el predio (agua) aparece como «Predio»");
  // Sector S1: el panel sigue en Análisis y se filtra sin volver a consultar
  let pedidos = 0; p.on("request", (r) => { if (r.url().includes("app_analisis")) pedidos++; });
  await p.click('#anClases [data-c="suelo"]'); await p.click('#ceLugares [data-l="s1"]'); await esperar(p, "Evolución");
  F = await filas(p); C = await cab(p);
  ok(C.join() === "Fecha,pH,CE,NO3" && F.length === 3 && pedidos === 0, "11 al elegir S1 el panel se queda en Análisis, filtra el sector y no vuelve a consultar");
  ok(await p.$$eval(".graf-an circle", (c) => c.length) === 3 && await p.$$eval(".graf-an .pt-ded", (c) => c.length) === 1 && /pH/.test(await p.$eval(".graf-an", (s) => s.getAttribute("aria-label"))), "12 evolución de pH en S1: 3 puntos, el de año deducido hueco");
  await p.click('#anParams [data-p="no3"]'); await sleep(100);
  if (process.env.FOTO) { await p.setViewportSize({ width: 400, height: 1100 }); await (await p.$("#ce-ficha")).screenshot({ path: process.env.FOTO }); }
  const etiquetas = await p.$$eval(".graf-an", (x) => x.map((s) => s.getAttribute("aria-label")).join(" | "));
  const ejes = await p.$$eval(".graf-an .eje-tit", (x) => x.map((t) => t.textContent));
  ok((await p.$$(".graf-an")).length === 1 && /pH, NO3/.test(etiquetas) && ejes.join("|") === "pH|ppm" && /NO3 ppm \(eje derecho\)/.test(await p.textContent(".an-ley")), "13 varios parámetros en UN gráfico, con un eje por escala: pH a la izquierda, ppm a la derecha (" + ejes.join(", ") + ")");
  await p.fill("#anDesde", "2026-01-01"); await p.dispatchEvent("#anDesde", "change"); await sleep(150);
  ok(await p.$$eval(".graf-an circle", (c) => c.length) === 2 && await p.inputValue("#anDesde") === "2026-01-01", "13b se eligen las fechas: desde 2026 quedan 2 puntos de pH (y no el de oct-2025)");
  await p.click('#anFechas [data-r="todo"]'); await sleep(150); ok(await p.$$eval(".graf-an circle", (c) => c.length) === 3 && await p.inputValue("#anDesde") === "", "13d «Todo» vuelve a mostrar todas las fechas");
  // varios sectores a la vez: se prueba en ficha-botones.cjs (estos datos tienen suelo solo en S1)
  await p.click('#anParams [data-p="no3"]'); await sleep(100); ok(await p.$$eval(".graf-an .eje-tit", (x) => x.length) === 1, "13c tocar de nuevo un parámetro lo quita del gráfico (y su eje)");
  // S2: valor dudoso
  await p.click('#ceLugares [data-l="s2"]'); await esperar(p, "Savia");
  const dud = await p.$eval(".tabla-an td.dud", (c) => c.textContent).catch(() => "");
  ok(/13,11⚠/.test(dud) && /1 con valor dudoso/.test(await p.textContent("#cePanel")), "14 valor dudoso resaltado con ⚠ y su motivo");
  ok(/un solo análisis/.test(await p.textContent("#cePanel")), "15 con un solo análisis no dibuja una línea engañosa");
  await p.click('#ceLugares [data-l="s7"]'); await esperar(p, "Savia");
  ok(/m2/.test(((await filas(p))[0] || [""])[0]) && (await cab(p)).join() === "Fecha,NO3,K,Brix", "16 submuestra (m2) y Brix en su columna");
  await p.click('#ceLugares [data-l="s10"]'); await esperar(p, "Sin análisis");
  ok(/Sin análisis registrados en este sector/.test(await p.textContent("#cePanel")), "17 sector sin análisis lo dice en simple");
  // Contexto común para las herramientas futuras
  const ctx = await p.evaluate(() => window.__central.contexto());
  ok(ctx.predio === "pd-t" && ctx.lugar === "s10" && ctx.sector && ctx.sector.codigo === "S10", "18 un solo contexto (predio + sector) disponible para los demás paneles");
  // Informes y Chat (previstos) salieron de la ficha hasta que funcionen (director 23-12)
  ok(!(await p.$('#cePaneles [data-panel="informes"]')) && !(await p.$('#cePaneles [data-panel="chat"]')), "19 Informes y Chat ya no aparecen como botones sin función");
  await p.click('#cePaneles [data-panel="visitas"]'); await sleep(400);
  ok(/visita|informe/i.test(await p.textContent("#cePanel")), "20 Visitas del sector disponible");
  await p.click('#cePaneles [data-panel="pendientes"]'); await sleep(300);
  ok(/Recomendado que no consta como aplicado/.test(await p.textContent("#cePanel")), "21 Pendientes del sector disponible");
  // Permisos: otra organización y usuario sin acceso
  ok((await rpc("app_analisis", { p_predio: "pd-x" })) === null, "22 el asesor no recibe análisis de un predio de otra organización");
  ok((await rpc("app_analisis", { p_predio: "pd-t" }, "u-beto-001")) === null, "23 usuario sin acceso no recibe análisis");
  // Recuerda el panel y, sin señal, muestra lo último consultado
  const B = await equipo(b); await entrar(B.p, "ana"); await B.p.click('#ceTabs [data-t="ficha"]'); await esperar(B.p, "Pendientes", "#ceFicha");
  await B.p.click('#cePaneles [data-panel="analisis"]'); await esperar(B.p, "análisis, del más reciente");
  await B.p.reload(); await ready(B.p); await sleep(1500); await B.p.click('#ceTabs [data-t="ficha"]'); await esperar(B.p, "análisis, del más reciente");
  ok(/análisis, del más reciente/.test(await B.p.textContent("#cePanel").catch(() => "")), "24 recuerda el último panel abierto (Análisis)");
  await B.c.route("http://localhost:8092/**", (r) => r.abort()); await B.p.reload(); await ready(B.p); await sleep(1500);
  await B.p.click('#ceTabs [data-t="ficha"]').catch(() => {}); await esperar(B.p, "Sin conexión");
  ok(/Sin conexión/.test(await B.p.textContent("#cePanel").catch(() => "")) && (await filas(B.p)).length > 0, "25 sin señal muestra los análisis de la última consulta, con su hora");
  ok(A.errores.length === 0 && B.errores.length === 0, "26 sin errores de la página" + (A.errores.concat(B.errores).length ? ": " + A.errores.concat(B.errores).join(" | ") : ""));
  await b.close(); console.log(`\n${n - f}/${n} comprobaciones`); process.exit(f ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
