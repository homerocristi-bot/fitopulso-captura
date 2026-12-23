// Una observación hecha en varios sectores, vista en la ficha: aparece en cada sector y una sola vez en el predio (necesita la 99).
// Datos: los de varios-sectores.cjs, cargados en Postgres local por ng-cap12/pruebas/prueba_varios_sectores.py.
// Correr con: NUCLEO_DB=ng_cap12 sh pruebas/correr-ficha.sh <puerto_pg> pruebas/varios-sectores-ficha.cjs   (FOTO=<carpeta> para capturas)
const { chromium } = require("playwright"); const path = require("path");
let n = 0, f = 0; const ok = (c, m) => { n++; if (!c) f++; console.log((c ? "✓ " : "✗ ") + m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), DICHO = /Hojas amarillas y entrenudos cortos/g;
(async () => {
  const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: process.env.FOTO ? 2 : 1, locale: "es-CL", timezoneId: "America/Santiago" });
  await c.addInitScript(() => { window.FP_MOSTRAR_PRUEBA = true; addEventListener("DOMContentLoaded", () => { const d = document.getElementById("fichaBox"); if (d) d.open = true; }); });
  const p = await c.newPage(), errores = []; p.on("pageerror", (e) => errores.push(e.message));
  await p.goto("http://localhost:8090/"); await p.waitForFunction(() => window.__fp && window.__central);
  await p.fill("#psCorreo", "ana.prueba@fitopulso.test"); await p.fill("#psClave", "x"); await p.click("#psEntrar");
  await p.waitForFunction(() => [...document.querySelectorAll("#predio option")].some((o) => o.value === "pred_b"), null, { timeout: 8000 });
  await p.selectOption("#predio", "pred_b"); await sleep(500); await p.click('#ceTabs [data-t="ficha"]');
  const visitas = async (sector, foto) => {
    await p.click('#sectores [data-s="predio"]'); if (sector !== "predio") await p.click(`#sectores [data-s="${sector}"]`); await sleep(900); await p.waitForSelector('#cePaneles [data-panel="visitas"]'); await p.click('#cePaneles [data-panel="visitas"]'); await sleep(300);
    if (foto && process.env.FOTO) { await p.locator("#cePanel").screenshot({ path: path.join(process.env.FOTO, foto) }); }
    const t = await p.textContent("#cePanel"); return { veces: (t.match(DICHO) || []).length, t };
  };
  const [pr, s1, s2, s3] = [await visitas("predio", "5_ficha_predio.png"), await visitas("sec_b-1", "4_ficha_S1.png"), await visitas("sec_b-2"), await visitas("sec_b-3")];
  ok(s1.veces === 1 && s3.veces === 1, `en Visitas de S1 y de S3 está la observación, una vez en cada uno (${s1.veces}, ${s3.veces})`);
  ok(/S\.?1 y S\.?3/.test(s1.t), "y dice que es de S1 y S3, no solo de ese sector");
  ok(s2.veces === 0, "en S2 no aparece");
  ok(pr.veces === 1 && /S\.?1 y S\.?3/.test(pr.t), `en el predio aparece una sola vez, con sus sectores (${pr.veces})`);
  await p.click('#sectores [data-s="predio"]'); await p.click('#sectores [data-s="sec_b-1"]'); await p.click('#sectores [data-s="sec_b-3"]'); await sleep(900);
  ok(await p.textContent("#franjaTxt") === "Boldo · S1 y S3" && !errores.length, "elegir dos sectores no altera la ficha abierta" + errores.join());
  await b.close(); console.log(`\n${n - f}/${n} comprobaciones`); process.exit(f ? 1 : 0);
})();
