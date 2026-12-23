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
const abrirDocs = async (p) => { await p.click('#cePaneles [data-panel="documentos"]'); await p.waitForFunction(() => /documento\(s\)|Todavía no hay|err/.test(document.getElementById("cePanel").textContent), null, { timeout: 8000 }).catch(() => {}); };
(async () => {
  const b = await chromium.launch(); const A = await equipo(b); await entrar(A.p, "ana");
  await A.p.click('#ceTabs [data-t="ficha"]'); await A.p.waitForFunction(() => /Línea de tiempo/.test(document.getElementById("ceFicha").textContent), null, { timeout: 8000 });
  ok(/Documentos/.test(await A.p.textContent("#cePaneles")) && !/Documentos\s*\(previsto\)/.test(await A.p.textContent("#cePaneles")), "1 la ficha tiene el panel «Documentos» activo");
  await abrirDocs(A.p); const t = await A.p.textContent("#cePanel"); if (process.env.VER) console.log(await A.p.innerHTML("#cePanel")); if (process.env.FOTO) { await A.p.evaluate(() => { for (const e of document.querySelectorAll("body *")) if (getComputedStyle(e).position === "fixed" || getComputedStyle(e).position === "sticky") e.style.visibility = "hidden"; }); await A.p.locator("#cePanel").screenshot({ path: process.env.FOTO }); await A.p.evaluate(() => { for (const e of document.querySelectorAll("body *")) e.style.visibility = ""; }); }
  ok(/6 documento\(s\)/.test(t), "2 predio completo: 6 documentos vinculados");
  const orden = await A.p.$$eval("#cePanel > h3", (x) => x.map((e) => e.textContent.replace(/\s*\(\d+\)/, "")));
  const plegado = await A.p.$eval("#cePanel details.otros-docs", (d) => ({ abierto: d.open, resumen: d.querySelector("summary").textContent, grupos: [...d.querySelectorAll("h3")].map((e) => e.textContent.replace(/\s*\(\d+\)/, "")), nombres: [...d.querySelectorAll(".item.doc b")].map((e) => e.textContent) })).catch(() => null);
  ok(orden.join("|") === "Informes aprobados|Análisis de laboratorio|Fotos", "3 a la vista: informes primero, después análisis y lo que tiene copia para abrir (foto reducida)");
  ok(plegado && !plegado.abierto && /Otros originales \(3\)/.test(plegado.resumen) && plegado.grupos.join("|") === "Planillas|Audios|Datos y respaldos" && !plegado.nombres.some((x) => /Informe/.test(x)),
    "3b audios, planillas y respaldos sin copia quedan plegados en «Otros originales» (cerrado, no se borran; informes nunca ahí)");
  ok(!(await docs(A.p)).some((x) => /ajeno/i.test(x)), "4 nada de otro predio u organización");
  ok(/Original: OneDrive\/Documentos\/FitoPulso_NG\/informes_agronomicos\/2026-12-09_jornada/.test(t) && /huella aaaa00000000…/.test(t), "5 cada documento dice dónde está el original oficial y su huella");
  ok(/2 dato\(s\) vinculado\(s\)/.test(t) && /(09|10) dic\.? 2026/.test(t), "6 informe con su fecha y los datos que se basan en él");
  ok((await A.p.$$("#cePanel [data-abrir]")).length === 2 && /Abrir \(copia reducida\)/.test(t), "7 «Abrir» solo en el informe con copia registrada y en la foto reducida (los demás, solo referencia)");
  const [pop] = await Promise.all([A.c.waitForEvent("page"), A.p.click("#cePanel [data-abrir]")]); await sleep(800);
  ok(/\/storage\/v1\/object\/sign\/consulta\/aaaa0{59}1\.pdf\?token=prueba-u-ana-0001/.test(pop.url()), "8 «Abrir» del informe usa un enlace firmado de su copia registrada (registro de copias), con la sesión de quien entra");
  await pop.close().catch(() => {});
  await A.p.click('#ceLugares [data-l="s2"]'); await A.p.waitForFunction(() => /S2 · Predio prueba/.test(document.getElementById("ceFicha").textContent), null, { timeout: 8000 }); await abrirDocs(A.p);
  ok((await docs(A.p)).sort().join("|") === "Analisis prueba.xlsx|foto_S2.jpg|suelo_S2_lab.pdf", "9 al elegir S2 muestra solo los documentos de S2");
  await A.c.setOffline(true); await A.p.click('#cePaneles [data-panel="resumen"]'); await abrirDocs(A.p);
  ok(/Sin conexión/.test(await A.p.textContent("#cePanel")) && (await docs(A.p)).length === 3, "10 sin señal muestra la última lista consultada, avisando la hora");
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
