// NG-FUE-1 · Panel «Documentos» de la ficha: originales vinculados al predio/sector (app_fuentes real en Postgres local con RLS),
// ruta oficial + huella, copia de consulta con enlace firmado, sin conexión y sin datos ajenos.
// Correr con: NUCLEO_DB=ngl sh pruebas/correr-ficha.sh <puerto_pg> pruebas/documentos.cjs  (ngl + 95_app_fuentes.sql + datos_fuentes.sql + 96b + copia registrada del informe aaaa…01)
const { chromium } = require("playwright"); let n = 0, f = 0; const ok = (c, m) => { n++; if (!c) f++; console.log((c ? "✓ " : "✗ ") + m); };
const URL = "http://localhost:8090/"; const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function ready(p) { for (let i = 0; i < 100; i++) { if (await p.evaluate(async () => { try { await window.__fp.allRegs(); return !!window.__central; } catch (e) { return false; } })) return; await sleep(100); } }
async function equipo(b) {
  const c = await b.newContext({ viewport: { width: 400, height: 850 }, deviceScaleFactor: process.env.FOTO ? 2 : 1, locale: "es-CL", timezoneId: "America/Santiago" });
  await c.addInitScript(() => { window.FP_MOSTRAR_PRUEBA = true; addEventListener("DOMContentLoaded", () => { const d = document.getElementById("fichaBox"); if (d) d.open = true; }); });
  const p = await c.newPage(); const errores = []; p.on("pageerror", (e) => errores.push(e.message)); await p.goto(URL); await ready(p); return { c, p, errores };
}
async function entrar(p, u) {
  await p.fill("#psCorreo", u + ".prueba@fitopulso.test"); await p.fill("#psClave", "x"); await p.click("#psEntrar"); await sleep(1800);
  await p.waitForFunction(() => [...document.querySelectorAll("#predio option")].some((o) => o.value === "pd-t"), null, { timeout: 8000 }).catch(() => {});
  if (await p.$('#predio option[value="pd-t"]')) { await p.selectOption("#predio", "pd-t"); await sleep(900); }
}
const docs = (p) => p.$$eval("#cePanel .item.doc b", (x) => x.map((e) => e.textContent));
const abrirDocs = async (p) => { await p.click('#cePaneles [data-panel="documentos"]'); await p.waitForFunction(() => /informe\(s\)|Todavía no hay|err/.test(document.getElementById("cePanel").textContent), null, { timeout: 8000 }).catch(() => {}); };
(async () => {
  const b = await chromium.launch(); const A = await equipo(b); await entrar(A.p, "ana");
  await A.p.click('#ceTabs [data-t="ficha"]'); await A.p.waitForFunction(() => /Pendientes/.test(document.getElementById("ceFicha").textContent), null, { timeout: 8000 });
  ok(/Informes/.test(await A.p.textContent("#cePaneles")) && !/Documentos/.test(await A.p.textContent("#cePaneles")), "1 el botón se llama «Informes» (es lo que se abre ahí)");
  await abrirDocs(A.p); const t = await A.p.textContent("#cePanel"); if (process.env.VER) console.log(await A.p.innerHTML("#cePanel")); if (process.env.FOTO) { await A.p.evaluate(() => { for (const e of document.querySelectorAll("body *")) if (getComputedStyle(e).position === "fixed" || getComputedStyle(e).position === "sticky") e.style.visibility = "hidden"; }); await A.p.locator("#cePanel").screenshot({ path: process.env.FOTO }); await A.p.evaluate(() => { for (const e of document.querySelectorAll("body *")) e.style.visibility = ""; }); }
  ok(/1 informe\(s\)/.test(t), "2 predio completo: 1 informe aprobado");
  const orden = await A.p.$$eval("#cePanel h3", (x) => x.map((e) => e.textContent.replace(/\s*\(\d+\)/, "")));
  ok(orden.join("|") === "Otros archivos con copia" && !(await docs(A.p)).some((x) => /_lab\.pdf/.test(x)), "3 solo lo que se abre: informes y, aparte, la foto con copia; el PDF de laboratorio sin copia no se lista (sus valores están en Análisis)");
  ok(!(await docs(A.p)).some((x) => /\.webm|\.xlsx|\.json/.test(x)) && !(await A.p.$("#cePanel details")), "3b audios, planillas y respaldos sin copia no se listan (siguen en OneDrive y en la base)");
  ok(!(await docs(A.p)).some((x) => /ajeno/i.test(x)), "4 nada de otro predio u organización");
  ok(/Original: OneDrive\/Documentos\/FitoPulso_NG\/informes_agronomicos\/2026-12-09_jornada/.test(t) && /huella aaaa00000000…/.test(t), "5 cada documento dice dónde está el original oficial y su huella");
  ok(/(09|10) dic\.? 2026/.test(t), "6 informe con su fecha");
  ok((await A.p.$$("#cePanel [data-abrir]")).length === 2 && /Abrir \(copia reducida\)/.test(t), "7 «Abrir» solo en el informe con copia registrada y en la foto reducida (los demás, solo referencia)");
  const [pop] = await Promise.all([A.c.waitForEvent("page"), A.p.click("#cePanel [data-abrir]")]); await sleep(800);
  ok(/\/storage\/v1\/object\/sign\/consulta\/aaaa0{59}1\.pdf\?token=prueba-u-ana-0001/.test(pop.url()), "8 «Abrir» del informe usa un enlace firmado de su copia registrada (registro de copias), con la sesión de quien entra");
  await pop.close().catch(() => {});
  // «Enviar el PDF» (problema del P30: Edge compartía la dirección del enlace): comparte el ARCHIVO con su nombre original
  await A.c.route("http://localhost:8092/storage/v1/object/sign/consulta/**", (r) => r.request().method() === "GET" ? r.fulfill({ status: 200, contentType: "application/pdf", body: Buffer.from("%PDF-1.4 prueba") }) : r.fallback());
  await A.p.evaluate(() => { window.__compartido = null; navigator.canShare = (d) => !!(d && d.files && d.files.length); navigator.share = async (d) => { window.__compartido = { nombre: d.files[0].name, tipo: d.files[0].type, bytes: d.files[0].size, url: d.url || null }; }; });
  await A.p.click("#cePanel [data-enviar]"); await A.p.waitForFunction(() => window.__compartido, null, { timeout: 5000 }).catch(() => {});
  const sh = await A.p.evaluate(() => window.__compartido);
  ok(sh && /\.pdf$/.test(sh.nombre) && !/aaaa0/.test(sh.nombre) && sh.tipo === "application/pdf" && sh.bytes > 0 && !sh.url, "8b «Enviar el PDF» comparte el archivo con su nombre original, no una dirección (" + JSON.stringify(sh) + ")");
  await A.p.evaluate(() => { navigator.canShare = () => false; });
  const [dl] = await Promise.all([A.p.waitForEvent("download", { timeout: 5000 }).catch(() => null), A.p.click("#cePanel [data-enviar]")]);
  ok(dl && /\.pdf$/.test(dl.suggestedFilename()) && /Descargas/.test(await A.p.textContent("#cePanel .msg")), "8c si el navegador no comparte archivos, lo descarga con su nombre y explica cómo adjuntarlo");
  await A.c.unroute("http://localhost:8092/storage/v1/object/sign/consulta/**");
  await A.p.click('#ceLugares [data-l="s2"]'); await A.p.waitForFunction(() => /S2 · Predio prueba/.test(document.getElementById("ceFicha").textContent), null, { timeout: 8000 }); await abrirDocs(A.p);
  if (process.env.FOTO) await A.p.locator("#ceFicha").screenshot({ path: process.env.FOTO.replace(/\.png$/, "") + "_sector.png" });
  ok((await docs(A.p)).sort().join("|") === "Informe de visita 09-12.pdf|foto_S2.jpg" && /de todo el predio/.test(await A.p.textContent("#cePanel")), "9 al elegir S2 se ven también los informes de todo el predio, rotulados así, y la foto de S2");
  await A.c.setOffline(true); await A.p.click('#cePaneles [data-panel="pendientes"]'); await abrirDocs(A.p);
  ok(/Sin conexión/.test(await A.p.textContent("#cePanel")) && (await docs(A.p)).length === 2, "10 sin señal muestra la última lista consultada, avisando la hora");
  A.p.once("popup", (x) => x.close().catch(() => {})); await A.p.click("#cePanel [data-abrir]"); await sleep(600);
  ok(/no se puede abrir|sin señal|Failed|fetch/i.test(await A.p.textContent("#cePanel .msg")), "11 sin señal, «Abrir» explica que ahora no se puede (no queda colgado)");
  await A.c.setOffline(false);
  ok(!A.errores.length, "12 sin errores de la página" + (A.errores.length ? ": " + A.errores.join("; ") : ""));
  const B = await equipo(b); await entrar(B.p, "beto");
  ok(!(await B.p.$('#predio option[value="pd-t"]')), "13 una persona sin acceso no ve el predio ni sus documentos");
  const r = await (await fetch("http://localhost:8092/storage/v1/object/sign/consulta/org-t/aaaa0004.jpg", { method: "POST" })).json();
  ok(/sin permiso/.test(r.message || ""), "14 sin sesión no se obtiene enlace a la copia");
  await b.close(); console.log(`\n${n - f}/${n} comprobaciones`); process.exit(f ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
