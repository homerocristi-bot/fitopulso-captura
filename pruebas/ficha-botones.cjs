// Ficha del predio con cuatro botones (pedido del director 23-12): Pendientes, Visitas, Análisis, Documentos.
// Datos: un predio con dos informes y una corrección (calcado de un caso real, con nombres cambiados) servido por el
// núcleo simulado en el navegador (page.route), así la prueba no depende de Postgres.
// Correr con: sh pruebas/correr-ficha.sh <puerto_pg> pruebas/ficha-botones.cjs   (FIXTURE=<json> para otros datos; FOTO=<carpeta> para capturas)
const { chromium } = require("playwright"); const fs = require("fs"); const path = require("path");
let n = 0, f = 0; const ok = (c, m) => { n++; if (!c) f++; console.log((c ? "✓ " : "✗ ") + m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const FX = JSON.parse(fs.readFileSync(process.env.FIXTURE || path.join(__dirname, "fixtures", "ficha-botones.json"), "utf8"));
const PRED = FX.predio || { id: "pd-lluta", org_id: "o-prueba", nombre: "PRUEBA", codigo: "PRUEBA", nivel: "predio", sectores: ["L1", "L2", "L3", "L4", "L5"].map((c) => ({ id: "s-" + c, codigo: c, nombre: c })) };
async function servir(c) {
  await c.route("http://localhost:8092/**", async (r) => {
    const u = r.request().url();
    if (/\/auth\/v1\/user/.test(u)) return r.fulfill({ json: { id: "u-ana-0001", user_metadata: {} } });
    const m = u.match(/\/rest\/v1\/rpc\/(\w+)/); if (!m) return r.fulfill({ status: 404, json: {} });
    const fn = m[1], body = JSON.parse(r.request().postData() || "{}");
    const datos = fn === "app_predios" ? [PRED] : fn === "app_inicio" ? { tareas: [], novedades: [] } : fn === "app_fuentes" || fn === "app_copias_consulta" ? [] : fn === "app_analisis" ? (FX.app_analisis || null)
      : fn === "app_linea" ? FX.app_linea.filter((x) => body.p_lugar === PRED.id || x.lugar === (PRED.sectores.find((s) => s.id === body.p_lugar) || {}).codigo)
      : FX[fn] !== undefined ? FX[fn] : [];
    return r.fulfill({ json: datos });
  });
}
(async () => {
  const b = await chromium.launch({ args: ["--lang=es-CL"] }); const c = await b.newContext({ viewport: { width: 400, height: 850 }, deviceScaleFactor: process.env.FOTO ? 2 : 1, locale: "es-CL", timezoneId: "America/Santiago" });
  await c.addInitScript(() => { addEventListener("DOMContentLoaded", () => { const d = document.getElementById("fichaBox"); if (d) d.open = true; }); });
  await servir(c); const p = await c.newPage(); const errores = []; p.on("pageerror", (e) => errores.push(e.message));
  await p.goto("http://localhost:8090/"); await p.waitForFunction(() => window.__fp && window.__central, null, { timeout: 10000 });
  await p.fill("#psCorreo", "ana.prueba@fitopulso.test"); await p.fill("#psClave", "x"); await p.click("#psEntrar"); await sleep(1500);
  await p.waitForFunction((id) => [...document.querySelectorAll("#predio option")].some((o) => o.value === id), PRED.id, { timeout: 8000 }).catch(() => {});
  await p.selectOption("#predio", PRED.id); await sleep(600);
  await p.click('#ceTabs [data-t="ficha"]'); await p.waitForSelector("#cePaneles", { timeout: 8000 });
  const foto = async (nombre) => { if (!process.env.FOTO) return;
    await p.evaluate(() => { for (const e of document.querySelectorAll("body *")) { const s = getComputedStyle(e).position; if (s === "fixed" || s === "sticky") e.style.display = "none"; } });
    await p.locator("#ceFicha").screenshot({ path: path.join(process.env.FOTO, nombre) }); };
  const panelTxt = () => p.textContent("#cePanel");
  const abrir = async (id) => { await p.click(`#cePaneles [data-panel="${id}"]`); await sleep(400); };

  const vc = await p.textContent("#verCorta"); const V = (fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8").match(/-u(\d+)";/) || [])[1];
  ok(vc === "Versión " + V && await p.isVisible("#verCorta"), "0 el número de versión se ve arriba sin buscarlo (" + vc + ")");
  const botones = await p.$$eval("#cePaneles [data-panel]", (x) => x.map((e) => e.textContent.trim()));
  ok(botones.join("|") === "Pendientes|Visitas|Análisis|Suelo|Clima|Informes", "1 la ficha tiene seis botones: Pendientes, Visitas, Análisis, Suelo, Clima e Informes (" + botones.join(", ") + ")");
  ok(!/Resumen|Línea de tiempo|previsto/.test(await p.textContent("#cePaneles")), "2 ya no están Resumen, Línea de tiempo, Informes ni Chat");
  ok(await p.getAttribute('#cePaneles [data-panel="pendientes"]', "aria-selected") === "true", "3 abre en Pendientes");

  // Pendientes
  let t = await panelTxt();
  const nCons = FX.app_consultas.filter((x) => x.abierta !== false).length;
  ok(new RegExp(`Consultas sin responder \\(${nCons}\\)`).test(t), `4 Pendientes: consultas sin responder (${nCons})`);
  ok(/Recomendado que no consta como aplicado \(9\)/.test(t), "5 recomendado sin aplicar: las 9 vigentes (6 de la corrección + 3 de la visita anterior)");
  ok(/2 pulsos diarios de 7 min/.test(t) && !/día por medio, 14 min/.test(t), "6 sale la versión corregida, no la reemplazada");
  ok(/pulso 2 solo agua, 1 hora después de terminar L3/.test(t), "7 el texto va completo (no cortado)");
  ok(/Desde la última visita \(14 dic/.test(t), "8 «Desde la última visita» toma la última visita de terreno (14-12)");
  ok(/pH 7\.8, CE 1\.206 dS\/m, NO3 87 ppm/.test(t), "9 lo nuevo incluye el análisis con sus valores");
  ok(/menos de la mitad del fertilizante/.test(t) && /informe emitido/.test(t), "10 lo nuevo incluye lo declarado y los informes emitidos después");
  const nuevo = await p.textContent("#peNuevo");
  ok(!/plantas delgadas\)/.test(nuevo), "11 el informe reemplazado no aparece como novedad");
  ok(/PRUEBA N\.º 2 · Versión 2/.test(nuevo), "12 el informe con número muestra su código");
  await foto("pendientes.png");

  // Suelo: el mismo panel de suelo.js, con el predio de la ficha
  await abrir("suelo"); t = await panelTxt(); ok(/Suelo · PRUEBA/.test(t) && /no tiene mediciones de FitoPocket/.test(t), "12a Suelo abre en la ficha con el predio elegido y dice que no hay mediciones cargadas");

  // Clima: el mismo panel de clima.js, con el predio de la ficha (sin punto conocido no consulta a nadie)
  await abrir("clima"); t = await panelTxt();
  ok(/Clima exterior · PRUEBA/.test(t) && /Falta saber dónde está este predio/.test(t) && /Adentro: sin medición/.test(t), "12b Clima abre en la ficha con el predio elegido y sin inventar ubicación");
  await p.click('#ceLugares [data-l="s-L2"]'); await p.waitForSelector("#cePanel .clima"); ok(/PRUEBA/.test(await panelTxt()) && await p.evaluate(() => window.__fp.sel().sector) === "s-L2", "12c al elegir un sector el clima sigue siendo el del predio");
  await p.click(`#ceLugares [data-l="${PRED.id}"]`); await p.waitForSelector("#cePanel .clima");

  // Visitas
  await abrir("visitas"); t = await panelTxt();
  const dias = await p.$$eval("#cePanel article.visita", (x) => x.map((e) => e.dataset.visita));
  ok(dias[0] === "2026-12-23" && /2 visita\(s\) o informe\(s\)/.test(t), "13 Visitas: una entrada por visita o informe, la más reciente arriba (" + dias.join(", ") + ")");
  const v23 = await p.textContent('article.visita[data-visita="2026-12-23"]');
  ok(/vigente/.test(v23) && /PRUEBA N\.º 2 · Versión 2/.test(v23), "14 23-12: el informe vigente con su código");
  const det = await p.$('article.visita[data-visita="2026-12-23"] details.reemplazos');
  ok(!!det && /Reemplazado por una versión posterior \(5\)/.test(await det.textContent()) && !(await det.evaluate((d) => d.open)), "15 la versión reemplazada queda accesible, plegada y rotulada (5: informe + 4 recomendaciones)");
  ok((await det.textContent()).match(/reemplazado/g).length >= 5 && /día por medio, 14 min/.test(await det.textContent()), "16 cada parte reemplazada lleva la etiqueta «reemplazado»");
  ok(/Lo declarado sobre lo aplicado/.test(v23) && /no se aplicó ningún otro producto/.test(v23), "17 lo declarado va aparte de lo recomendado");
  await foto("visitas.png");
  await p.click("details.visita-ant > summary"); await sleep(200);
  const v14 = await p.textContent('article.visita[data-visita="2026-12-14"]');
  ok(/Lo que dictó en terreno/.test(v14) && /Transcripción automática de sus audios, sin validar/.test(v14), "18 14-12: lo dictado en terreno, rotulado como transcripción sin validar");
  ok(/Lo recomendado \(informe aprobado\)/.test(v14) && /amarrar todas las plantas/i.test(v14), "19 14-12: lo recomendado va en otra sección");
  ok(v14.indexOf("Lo que dictó") < v14.indexOf("Lo recomendado"), "20 primero lo observado, después lo recomendado");
  const l5 = await p.$$eval('article.visita[data-visita="2026-12-14"] .sector > b', (x) => x.map((e) => e.textContent));
  ok(l5.includes("L5") && l5[0] === "Todo el predio", "21 lo dictado se agrupa por sector (" + l5.join(", ") + ")");
  ok(/Muestras de ese día: L1, L2, L3/.test(v14), "22 avisa las muestras del día y remite a «Análisis»");
  ok(/Reemplazado por una versión posterior \(5\)/.test(v14), "23 14-12: lo que la corrección reemplazó queda rotulado");
  await p.evaluate(() => { const d = document.querySelector('article.visita[data-visita="2026-12-14"] details.reemplazos'); if (d) d.open = true; });
  await foto("visitas_14dic.png");

  // Sector: solo lo de ese sector
  await p.click('#ceLugares [data-l="s-L5"]'); await sleep(700); await abrir("visitas"); t = await panelTxt();
  ok(/preparación de suelo/.test(t) && !/amarrar/i.test(t), "24 en un sector, Visitas muestra solo lo de ese sector");
  await p.click(`#ceLugares [data-l="${PRED.id}"]`); await sleep(700);

  // Análisis y Documentos siguen
  await abrir("analisis"); ok(await p.$("#cePanel") !== null, "25 Análisis sigue disponible");
  if (FX.app_analisis) { // pedido del director 23-12: varios parámetros y varios sectores en el gráfico
    await p.waitForSelector("#anSectores", { timeout: 5000 }).catch(() => {});
    const graf = () => p.$$eval("#cePanel svg.graf-an", (x) => x.length), lineas = () => p.$$eval("#cePanel svg.graf-an g[class^=sc] path.ln", (x) => x.length), ejes = () => p.$$eval("#cePanel .eje-tit", (x) => x.map((t) => t.textContent).join("|"));
    ok(await graf() === 1, "25b el gráfico parte con un parámetro");
    for (const k of ["ce", "no3"]) { await p.click(`#anParams [data-p="${k}"]`); await sleep(150); }
    ok(await graf() === 1 && await ejes() === "pH|dS/m|ppm", "25c tres parámetros de escalas distintas en UN gráfico, cada uno con su eje (" + await ejes() + ")");
    await p.click('#anSectores [data-s="s-L2"]'); await sleep(150);
    ok(await lineas() === 6, "25d dos sectores × tres parámetros = 6 líneas: color por sector, trazo por parámetro (" + await lineas() + ")");
    ok(/L1/.test(await p.textContent(".an-ley")) && /L2/.test(await p.textContent(".an-ley")) && /NO3/.test(await p.textContent(".an-ley")), "25e la leyenda dice qué color es cada sector y qué trazo cada parámetro");
    ok(await p.$$eval("#cePanel .fuera", (x) => x.map((e) => e.textContent.replace(/(>20).*/, "$1")).join()) === "NO3 >20" && /fuera de la escala del laboratorio/.test(await panelTxt()), "25f el «>20» no va en la línea: arriba dice «NO3 >20» con el color del sector, y se explica");
    if (process.env.FOTO) { await p.fill("#anDesde", "2026-08-01"); await p.dispatchEvent("#anDesde", "change"); await sleep(200); }
    await foto("6_graficos_varios.png");
  }
  await abrir("documentos"); await sleep(400); ok(/informe|Todavía no hay/.test(await panelTxt()), "26 Informes sigue disponible");
  ok(errores.length === 0, "27 sin errores de la página" + (errores.length ? ": " + errores.join(" | ") : ""));
  console.log(`\n${n - f}/${n} pruebas pasaron`); await b.close(); process.exit(f ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
