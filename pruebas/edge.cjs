// Comprueba que en Edge para Android el texto en vivo viene apagado y la app lo explica. Uso: servir la app en :8080 y node pruebas/edge.cjs
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({ userAgent: "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Mobile Safari/537.36 EdgA/150.0.0.0" });
  const p = await c.newPage(); await p.goto("http://localhost:8080/"); await p.waitForTimeout(1500);
  const r = await p.evaluate(() => ({ vivo: document.getElementById("optVivo").checked, nota: document.getElementById("vivoNota").hidden ? "" : document.getElementById("vivoNota").textContent, aviso: document.getElementById("proteger").textContent.slice(0, 200) }));
  console.log(JSON.stringify(r)); await b.close();
  process.exit(!r.vivo && /Edge/.test(r.nota) ? 0 : 1);
})();
