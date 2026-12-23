// NG-INT-3 · Pantallas del asesor (Inicio del día, Buscar, Ficha) y «Enviar por WhatsApp», contra el núcleo simulado
// (funciones reales en Postgres local con RLS). Correr con: sh pruebas/correr-ficha.sh <puerto_pg> pruebas/central.cjs
const { chromium } = require("playwright"); let n = 0, f = 0; const ok = (c, m) => { n++; if (!c) f++; console.log((c ? "✓ " : "✗ ") + m); };
const URL = "http://localhost:8090/"; const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function ready(p) { for (let i = 0; i < 100; i++) { if (await p.evaluate(async () => { try { await window.__fp.allRegs(); return !!window.__central; } catch (e) { return false; } })) return; await sleep(100); } }
async function equipo(b, url = URL) {
  const c = await b.newContext({ viewport: { width: 400, height: 850 }, locale: "es-CL", timezoneId: "America/Santiago", permissions: ["clipboard-read", "clipboard-write"] });
  await c.addInitScript(() => { window.FP_MOSTRAR_PRUEBA = true; addEventListener("DOMContentLoaded", () => { const d = document.getElementById("fichaBox"); if (d) d.open = true; }); }); // el núcleo local de prueba usa organizaciones sintéticas (org-…)
  const p = await c.newPage(); const errores = []; p.on("pageerror", (e) => errores.push(e.message)); await p.goto(url); await ready(p); return { c, p, errores };
}
const elegirPredio = async (p, id = "pd-t") => { await p.waitForFunction((i) => [...document.querySelectorAll("#predio option")].some((o) => o.value === i), id, { timeout: 8000 }).catch(() => {}); if (await p.$(`#predio option[value="${id}"]`)) { await p.selectOption("#predio", id); await sleep(900); } };
async function entrar(p, u) { await p.fill("#psCorreo", u + ".prueba@fitopulso.test"); await p.fill("#psClave", "x"); await p.click("#psEntrar"); await sleep(1800); await elegirPredio(p); } // en la app única el predio se elige arriba, una sola vez
const texto = (p, s) => p.textContent(s);
(async () => {
  const b = await chromium.launch(); const A = await equipo(b);
  await A.c.route("https://wa.me/**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "WhatsApp simulado" }));
  await A.p.waitForFunction(() => /Entra con tu usuario/.test(document.getElementById("secCentral").textContent), null, { timeout: 5000 }).catch(() => {});
  ok(/Entra con tu usuario/.test(await texto(A.p, "#secCentral")), "1 sin sesión pide entrar, sin errores");
  await entrar(A.p, "ana");
  await A.p.waitForFunction(() => /Para el encargado/.test(document.getElementById("ceInicio").textContent), null, { timeout: 8000 }).catch(() => {});
  ok((await A.p.$$eval("#predio option", (o) => o.filter((x) => x.value && x.value !== "otro" && x.value !== "varios").map((x) => x.textContent))).join() === "Predio prueba", "2 al entrar, los predios del teléfono son solo los con acceso (tomados de la base)");
  const ini = await texto(A.p, "#ceInicio");
  ok(/Último informe/.test(ini) && /Novedades desde/.test(ini), "3 Inicio muestra último informe y novedades desde esa fecha");
  ok((await A.p.$$("#ceTareas input")).length === 2, "4 hoja del encargado con las 2 decisiones de la última visita");
  let hoja = await A.p.inputValue("#ceHoja");
  ok(/1\. Todo el predio: Desinfección/.test(hoja) && /2\. S10: Sacar la hilera/.test(hoja), "5 texto numerado, predio primero y luego sectores");
  ok(/Productos: Belt 480 SC 16 cc/.test(hoja) && /Orden: S10 → S1/.test(hoja) && /No entrar hasta 12 h/.test(hoja), "6 incluye productos, orden y reingreso");
  ok(/nunca en domingo/.test(hoja) && /«2 hecho»/.test(hoja), "7 recuerda «nunca en domingo» y cómo responder");
  await A.p.click('#ceTareas input[data-i="0"]'); hoja = await A.p.inputValue("#ceHoja"); if (process.env.VER) console.log(hoja);
  ok(/^FitoPulso/.test(hoja) && /1\. S10: Sacar/.test(hoja) && !/Desinfección/.test(hoja) && !/nunca en domingo/.test(hoja), "8 desmarcar una tarea rehace el mensaje");
  await A.p.fill("#ceHoja", hoja + "\nGracias."); const [pop] = await Promise.all([A.c.waitForEvent("page"), A.p.click("#ceWhats")]);
  const destino = pop.url(); await pop.close().catch(() => {});
  ok(/^https:\/\/(wa\.me|api\.whatsapp\.com)\//.test(destino) && decodeURIComponent(destino).includes("Gracias."), "9 «Enviar por WhatsApp» abre WhatsApp con el texto corregido (sin número guardado)");
  ok(/Abriendo WhatsApp/.test(await texto(A.p, "#ceHojaMsg")), "10 avisa que hay que elegir al encargado");
  // Buscar
  await A.p.click('#ceTabs [data-t="buscar"]'); await A.p.fill("#bqTexto", "polilla sector 7"); await A.p.click("#bqIr");
  await A.p.waitForFunction(() => /resultado|err/.test(document.getElementById("ceBuscar").innerHTML), null, { timeout: 8000 }).catch(() => {}); if (process.env.VER) console.log(await A.p.innerHTML("#ceBuscar"));
  let bq = await texto(A.p, "#ceBuscar");
  ok(/2 resultado/.test(bq) && !/ajeno/.test(bq), "11 Buscar «polilla sector 7»: 2 resultados, nada de otro predio");
  ok(/propuesta sin validar/.test(bq) && /original/.test(bq), "12 cada resultado muestra si es original, decisión o propuesta sin validar");
  await A.p.click("#ce-buscar details summary"); await A.p.selectOption("#bqTipo", "observacion"); await A.p.click("#bqIr"); await sleep(600);
  ok(/1 resultado/.test(await texto(A.p, "#ceBuscar")), "13 filtro por tipo");
  // Ficha
  await A.p.click('#ceTabs [data-t="ficha"]'); await A.p.waitForFunction(() => /Pendientes/.test(document.getElementById("ceFicha").textContent));
  ok((await A.p.$$eval("#ceLugares .chip", (c) => c.map((x) => x.textContent))).join() === "Todo el predio,S1,S2,S7,S10", "14 Ficha: predio y sectores en orden real");
  ok(/Predio prueba/.test(await texto(A.p, "#ceFicha h3")) && !/registro\(s\) en el núcleo/.test(await texto(A.p, "#ceFicha")), "15 Ficha del predio con su nombre, sin el conteo interno de registros");
  await A.p.click('#ceLugares [data-l="s2"]'); await A.p.waitForFunction(() => /S2 · Predio prueba/.test(document.getElementById("ceFicha").textContent));
  await A.p.click('#cePaneles [data-panel="visitas"]'); await sleep(300);
  ok(/1 foto\(s\) o audio\(s\) sin transcripción/.test(await texto(A.p, "#cePanel")), "16 Ficha de sector, Visitas: la visita con solo una foto se ve con su aviso (original en OneDrive)");
  await A.p.click('#cePaneles [data-panel="pendientes"]');
  // Sin señal: muestra lo último consultado
  await A.c.route("http://localhost:8092/**", (r) => r.abort()); await A.p.click('#ceTabs [data-t="inicio"]');
  await A.p.waitForFunction(() => /Sin conexión/.test(document.getElementById("ceInicio").textContent), null, { timeout: 5000 }).catch(() => {});
  ok(/Sin conexión/.test(await texto(A.p, "#ceInicio")) && (await A.p.$$("#ceTareas input")).length === 2, "17 sin señal muestra lo último consultado, con su hora");
  await A.c.unroute("http://localhost:8092/**");
  ok(A.errores.length === 0, "18 sin errores de la página" + (A.errores.length ? ": " + A.errores.join(" | ") : ""));
  // Usuario sin predios en el núcleo
  const B = await equipo(b); await entrar(B.p, "beto"); await sleep(800);
  ok(/no tiene predios/.test(await texto(B.p, "#ceEstado")) && !/Predio prueba/.test(await texto(B.p, "#secCentral")), "19 usuario sin acceso no ve ningún predio");
  // El resto de la app sigue funcionando: guardar una captura de prueba
  await A.p.fill("#texto", "Sector 1 desbrote pendiente"); await A.p.click("#guardar");
  ok(await A.p.waitForFunction(() => /Guardado/.test(document.getElementById("msg").textContent), null, { timeout: 8000 }).then(() => true).catch(() => false), "20 la captura existente sigue funcionando");
  ok(await A.p.$eval("#ceClave", (x) => x.hidden), "21 cuenta normal: no pide cambiar contraseña");
  const C = await equipo(b); await entrar(C.p, "tito"); await C.p.waitForFunction(() => !document.getElementById("ceClave").hidden, null, { timeout: 6000 }).catch(() => {});
  ok(!(await C.p.$eval("#ceClave", (x) => x.hidden)), "22 cuenta con contraseña temporal: pide elegir una propia");
  await C.p.fill("#ceClave1", "corta"); await C.p.fill("#ceClave2", "corta"); await C.p.click("#ceClaveOk");
  ok(/10 caracteres/.test(await texto(C.p, "#ceClaveMsg")), "23 exige al menos 10 caracteres");
  await C.p.fill("#ceClave1", "una-clave-larga-1"); await C.p.fill("#ceClave2", "una-clave-larga-1"); await C.p.click("#ceClaveOk"); await sleep(500);
  ok(await C.p.$eval("#ceClave", (x) => x.hidden) && /Contraseña guardada/.test(await texto(C.p, "#ceEstado")), "24 guarda la contraseña y ya no la vuelve a pedir");
  // Contraseña por enlace de recuperación al correo (sin contraseñas en el chat)
  const D = await equipo(b); await D.p.click("#psOlvido"); await sleep(300);
  ok(/Escribe tu correo/.test(await texto(D.p, "#psMsg")), "25 sin correo escrito: pide escribirlo, no envía nada");
  await D.p.fill("#psCorreo", "director@ejemplo.test"); await D.p.click("#psOlvido"); await sleep(800);
  const rec = await (await fetch("http://localhost:8092/auth/v1/__recover")).json();
  ok(/Ábrelo en este mismo teléfono/.test(await texto(D.p, "#psMsg")) && rec.length === 1 && JSON.parse(rec[0].body).email === "director@ejemplo.test" && decodeURIComponent(rec[0].url).includes("redirect_to=http://localhost:8090/"), "26 pide el enlace al correo con vuelta a esta misma página");
  const E = await equipo(b, URL + "#access_token=tok-recuperacion&expires_in=3600&refresh_token=r&token_type=bearer&type=recovery"); await sleep(400);
  ok(!(await E.p.$eval("#ceClave", (x) => x.hidden)) && /enlace de tu correo/.test(await texto(E.p, "#ceClaveTxt")) && !(await E.p.evaluate(() => location.hash)), "27 al volver del enlace pide la contraseña nueva y borra el acceso de la dirección");
  await E.p.fill("#ceClave1", "otra-clave-larga-2"); await E.p.fill("#ceClave2", "otra-clave-larga-2"); await E.p.click("#ceClaveOk"); await sleep(500);
  ok(await E.p.$eval("#ceClave", (x) => x.hidden) && /entra con tu correo/.test(await texto(E.p, "#ceEstado")), "28 guarda la contraseña con el acceso del enlace");
  const F = await equipo(b, URL + "#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired"); await sleep(300);
  ok(/no sirvió/.test(await texto(F.p, "#ceEstado")), "29 enlace vencido: explica y ofrece pedir otro");
  await b.close(); console.log(`\n${n - f}/${n} comprobaciones`); process.exit(f ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
