// Panel «Clima» (instrucción 0011): predio correcto, máxima vs hora fija, sin señal, sin coordenada, falla del proveedor, archivo de
// FitoClima, Luna, cambio de predio durante la consulta y regreso a la captura sin perder nada. Proveedores simulados; solo datos sintéticos.
// Uso: node pruebas/clima.cjs <carpeta con la versión anterior> [carpeta-salida]
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), os = require("os"); const { spawn } = require("child_process");
const APP = path.resolve(__dirname, ".."), ANT = path.resolve(process.argv[2]), OUT = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), "fp-clima-")));
fs.mkdirSync(OUT, { recursive: true });
const PUERTO = 8111, URL_APP = `http://localhost:${PUERTO}/`, AHORA = "2026-12-28T12:10:00Z"; // 09:10 en Chile
let ok = 0, mal = 0; const check = (c, n, det = "") => { if (c) ok++; else mal++; console.log(`${c ? "PASA" : "FALLA"} · ${n}${det !== "" ? " · " + det : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let srv; const servir = async (dir) => { if (srv) { srv.kill(); await sleep(400); } srv = spawn("python3", ["-m", "http.server", String(PUERTO), "--bind", "127.0.0.1"], { cwd: dir, stdio: "ignore" }); await sleep(900); };
const archivo = (n, d) => { const r = path.join(OUT, n); fs.writeFileSync(r, typeof d === "string" ? d : JSON.stringify(d)); return r; };
const ficha = archivo("ficha.json", { formato: "fitopulso-ficha-v1", generada: "2026-12-22T10:00:00Z", origen: "sintético de prueba", predios: ["Boldo", "Canelo", "Maqui"].map((nombre, i) => ({ id: "pred_" + "bcm"[i], nombre, org_id: "emp_x", sectores: [1, 2].map((n) => ({ id: `sec_${"bcm"[i]}-${n}`, n: "S" + n, d: "" })) })) });
const clima = archivo("clima.json", { formato: "fitopulso-clima-v1", generado: "2026-12-28T10:00:00Z", predios: [
  { predio_id: "pred_b", punto: { lat: -33.5, lon: -70.9, estado: "provisional", error_km: 3, procedencia: "sintética" }, estaciones: [{ codigo: "000", nombre: "Estación <Uno>", km: 6.1, variables: ["temperatura"] }], fuentes: ["prueba"],
    periodos: [{ desde: "2026-12-08", hasta: "2026-12-17", tmax_media: 26.8, tmin_media: 14.8, hr_media: 77, dpv_10_18: 1.1, rad_mj: null, et0_mm: 3.6 }, { desde: "2026-12-18", hasta: "2026-12-27", tmax_media: 29.6, tmin_media: 12.7, hr_media: 68, dpv_10_18: 1.7, rad_mj: null, et0_mm: 4.7 }],
    dias_calor: { umbral: 30, fechas: ["2026-12-20", "2026-12-26"], peor: { fecha: "2026-12-26", tmax: 36.4, hr: 30, dpv: 4.1 } }, sesgo_pronostico: { texto: "En días de calor el pronóstico quedó 3 °C bajo lo medido." } },
  { predio_id: "pred_c", punto: { lat: -18.4, lon: -70.1, estado: "provisional" } }] });
/* Pronóstico simulado: 60 horas seguidas y después cada 6 h, como MET Norway. Máxima a las 16 h; a las 15 h hace 2 °C menos. */
const met = (extra) => { const t0 = Date.parse("2026-12-28T12:00:00Z"), s = [];
  for (let i = 0; i < 216;) { const t = new Date(t0 + i * 36e5), h = (t.getUTCHours() + 21) % 24; s.push({ time: t.toISOString().slice(0, 19) + "Z", data: { instant: { details: { air_temperature: (h === 16 ? 32 : h === 15 ? 30 : h > 9 && h < 21 ? 25 : 15) + extra, relative_humidity: h === 16 ? 30 : 60, wind_speed: 2 } }, ...(i < 60 ? { next_1_hours: { details: { precipitation_amount: 0 } } } : { next_6_hours: { details: { precipitation_amount: 0 } } }) } }); i += i < 60 || t.getUTCHours() % 6 ? 1 : 6; }
  return { type: "Feature", geometry: { coordinates: [0, 0, 118] }, properties: { meta: { updated_at: "2026-12-28T09:18:38Z" }, timeseries: s } }; };
(async () => {
  const errores = [], pedidos = []; let modo = "bien", demora = 0;
  const c = await chromium.launchPersistentContext(path.join(OUT, "perfil-" + Date.now()), { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, locale: "es-CL", timezoneId: "America/Santiago", permissions: ["geolocation", "microphone"], geolocation: { latitude: -33.51, longitude: -70.91, accuracy: 8 }, args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
  await c.route("https://api.met.no/**", async (r) => { const u = new URL(r.request().url()); pedidos.push(u.search); if (demora) await sleep(demora); if (modo === "corte") return r.abort("internetdisconnected");
    if (modo === "bien") return r.fulfill({ json: met(u.searchParams.get("lat").startsWith("-18") ? -5 : 0), headers: { "access-control-allow-origin": "*", expires: "Mon, 28 Dec 2026 12:40:00 GMT" } }).catch(() => {});
    if (modo === "raro") return r.fulfill({ body: "<html>", headers: { "access-control-allow-origin": "*" } });
    return r.fulfill({ status: modo, body: "", headers: { "access-control-allow-origin": "*" } }); });
  await c.route("https://power.larc.nasa.gov/**", (r) => { const u = new URL(r.request().url()), p = { T2M_MAX: {}, T2M_MIN: {}, RH2M: {}, ALLSKY_SFC_SW_DWN: {} }; for (let i = 30; i > 0; i--) { const d = new Date(Date.parse(AHORA) - i * 864e5).toISOString().slice(0, 10).replace(/-/g, ""); p.T2M_MAX[d] = i <= 2 ? -999 : 28; p.T2M_MIN[d] = 14; p.RH2M[d] = 55; p.ALLSKY_SFC_SW_DWN[d] = i <= 10 ? -999 : 30; } return r.fulfill({ json: { properties: { parameter: p } }, headers: { "access-control-allow-origin": "*" }, status: u.searchParams.get("latitude") ? 200 : 400 }); });
  const p = c.pages()[0]; p.on("pageerror", (e) => errores.push(e.message)); await p.clock.setFixedTime(new Date(AHORA));
  const listo = () => p.waitForFunction(() => window.__fp && document.getElementById("predio").options.length > 0 && document.getElementById("resumen").textContent);
  const abrir = async () => { await p.evaluate(() => { document.getElementById("climaIn").textContent = ""; }); await p.click("#clima"); await p.waitForFunction(() => document.querySelector("#climaIn").textContent && !/Consultando|actualizando…/.test(document.querySelector("#climaIn").textContent)); };
  const cerrar = () => p.click("#climaCerrar"), txt = () => p.textContent("#climaIn"), fila = (d) => p.$eval(`#climaIn tr[data-dia="${d}"]`, (t) => t.dataset.tipo + " | " + t.textContent);
  const estado = () => p.evaluate(async () => { const regs = (await window.__fp.allRegs()).sort((a, b) => a.id.localeCompare(b.id)), cap = await window.__fp.captura(), h = [];
    for (const s of [...regs.flatMap((r) => (r.original.archivos || []).map((a) => a.sha256)), ...((cap && (cap.items || cap.archivos)) || []).map((a) => a.sha256)]) { const o = await window.__fp.getOrig(s); h.push([s, o ? await window.__fp.sha(o.blob || o) : "FALTA"]); } return JSON.stringify({ regs, h }); });
  try {
    // actualización desde la versión publicada, con un registro y una captura a medias
    await servir(ANT); await p.goto(URL_APP); await listo(); await p.setInputFiles("#fFicha", ficha); await p.waitForFunction(() => /Ficha cargada/.test(document.getElementById("fichaMsg").textContent));
    await p.evaluate(() => navigator.serviceWorker.ready.then(() => true)); await p.reload(); await listo(); await p.waitForFunction(() => !!navigator.serviceWorker.controller);
    await p.selectOption("#predio", "pred_b"); await p.click('[data-s="sec_b-1"]');
    await p.setInputFiles("#fFoto", { name: "f1.jpg", mimeType: "image/jpeg", buffer: Buffer.from("foto-1") }); await p.waitForSelector("#adjuntos figure"); await p.fill("#texto", "Guardado antes (sintético)."); await p.click("#guardarBar"); await p.waitForFunction(() => /Guardado y verificado/.test(document.getElementById("msg").textContent));
    await p.setInputFiles("#fFoto", { name: "f2.jpg", mimeType: "image/jpeg", buffer: Buffer.from("foto-2") }); await p.waitForSelector("#adjuntos figure"); await p.fill("#texto", "Pendiente (sintético)."); await sleep(1500); await p.evaluate(() => window.__fp.esperar());
    const antes = await estado(), vAnt = await p.evaluate(() => window.__fp.VERSION);
    await servir(APP); await p.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update())); await p.waitForSelector("#actualizar", { timeout: 25000 }); await Promise.all([p.waitForEvent("load"), p.click("#actualizar")]); await listo(); await p.waitForSelector("#adjuntos figure");
    check(await estado() === antes && await p.inputValue("#texto") === "Pendiente (sintético).", "actualizar conserva el registro, la captura a medias y sus huellas", vAnt + " → " + await p.evaluate(() => window.__fp.VERSION));

    // sin coordenada
    await sleep(1800); check(!pedidos.length, "no consulta nada por su cuenta mientras no se use el panel");
    await abrir(); check(/Falta saber dónde está este predio/.test(await txt()) && /Boldo/.test(await txt()) && !pedidos.length, "sin coordenada lo dice y no inventa un punto");
    check(/Luna|creciente|menguante/i.test(await p.textContent('#climaIn [data-c="luna"]')), "la fecha y la Luna salen aunque falte la coordenada");
    const dib = await p.$eval("#climaIn svg.luna-dib", (s) => ({ aria: s.getAttribute("aria-label"), txt: s.textContent })); check(/371\.000 km/.test(dib.txt) && /alejándose/.test(dib.txt) && /Savia descendente/.test(dib.txt) && /hipótesis, no medición/.test(dib.txt) && /24 dic/.test(dib.txt) && /7 ene/.test(dib.txt) && /a unos 371\.000 km/.test(dib.aria), "el dibujo da distancia, si se aleja, fechas y savia rotulada como hipótesis, y se puede leer en voz alta", dib.aria);
    const lados = await p.evaluate(() => ["2026-12-28T12:00Z", "2027-01-18T12:00Z"].map((x) => { const t = Date.parse(x), F = window.FPClima, d = document.createElement("div"); d.innerHTML = F.lunaSvg(F.luna(t), F.distancia(t)); return d.querySelector('g[transform^="scale"]').getAttribute("transform"); })); check(lados.join("|") === "scale(1,1)|scale(-1,1)", "vista desde Chile: menguante iluminada a la derecha y creciente a la izquierda");
    const lunaSerie = await p.evaluate(() => ["2026-12-20T12:00:00Z", "2026-12-24T09:00:00Z", "2027-01-08T12:00:00Z", "2028-03-01T00:00:00Z"].map((x) => { const d = window.FPClima.distancia(Date.parse(x)); return d ? d.savia : "sin dato"; })); check(lunaSerie.join() === "ascendente,descendente,ascendente,sin dato", "la savia cambia en el punto más cercano y en el más lejano; fuera de la tabla no inventa", lunaSerie.join(", "));
    await p.fill('#climaIn [name="lat"]', "33,5"); await p.fill('#climaIn [name="lon"]', "-70,9"); await p.click('#climaIn [data-c="manual"] button'); check(/no están en Chile/.test(await txt()) && !pedidos.length, "rechaza coordenadas fuera de Chile");
    await p.fill('#climaIn [name="lat"]', ""); await p.click('#climaIn [data-c="manual"] button'); check(/no están en Chile/.test(await txt()) && !pedidos.length, "una casilla vacía no se toma como 0");
    await p.setInputFiles('#climaIn [data-c="archivo"]', archivo("malo.json", { formato: "otro" })); await p.waitForFunction(() => /No es un archivo de clima/.test(document.querySelector("#climaIn").textContent)); check(true, "rechaza un archivo que no es de clima");

    // tendencia: cálculo con datos conocidos
    const T = await p.evaluate(() => { const F = window.FPClima, hoy = Date.parse("2026-12-28T12:10:00Z"), dias = {}; for (let i = 1; i <= 30; i++) dias[new Date(hoy - i * 864e5).toISOString().slice(0, 10)] = i === 5 ? [null, null, null, null, null] : [i <= 10 ? 32 : 25, 12, 60, 4, 22];
      const horas = []; for (let i = 0; i < 200; i += i < 60 ? 1 : 6) { const t = new Date(hoy - 6e5 + i * 36e5), h = (t.getUTCHours() + 21) % 24; horas.push({ t: t.toISOString(), T: h === 15 ? 30 : 18, H: 60, v: 2, n: 0, ll: 0 }); }
      const c = { horas, altitud: 100 }, p = { lat: -33, lon: -71 }, S = F.serie(dias, c, p, hoy), tarde = F.serie(dias, { horas: horas.slice(10), altitud: 100 }, p, hoy), x = (i) => S.find((y) => y.i === i);
      return { n: S.length, ayer: x(-1), hueco: x(-5), man: x(1), hoyT: x(0).temp, tarde: tarde.find((y) => y.i === 0).temp, frase: F.frase(S, "temp"), pocos: F.frase(F.serie({}, c, p, hoy), "temp"), sinProbar: F.serie(dias, c, p, hoy, false).some((y) => y.i > 0 && y.et0 !== null), et: F.et0(30, 12, 1.2, [0], -33, 100, "2026-12-29") }; });
    check(T.n === 38 && T.ayer.temp === 32 && T.hueco.temp === null && T.hueco.dpv === null && T.man.temp === 30 && T.hoyT === 30, "tendencia: 30 días atrás, hoy y 7 adelante; un día sin dato queda vacío, no se rellena");
    check(Math.abs(T.ayer.dpv - 2.91) < 0.03 && Math.abs(T.man.dpv - 2.80) < 0.35, "el DPV a la hora de más calor se calcula igual a ambos lados", JSON.stringify([T.ayer.dpv, T.man.dpv]));
    check(T.tarde === null, "consultado en la tarde, no presenta lo que queda de hoy como la máxima de hoy"); check(/^Viene subiendo: 32,0 .*25,0/.test(T.frase) && /No hay días suficientes/.test(T.pocos), "la frase compara 10 días con los 10 anteriores y calla si faltan datos", T.frase);
    check(T.et > 4 && T.et < 7 && T.man.et0 > 3 && !T.sinProbar, "ET0 pronosticada razonable, y solo donde fue probada contra una estación", T.et.toFixed(2));

    // archivo de FitoClima + pronóstico
    await p.setInputFiles('#climaIn [data-c="archivo"]', clima); await p.waitForSelector('#climaIn tr[data-dia="2026-12-30"]');
    check(pedidos.length === 1 && /lat=-33.5000&lon=-70.9000/.test(pedidos[0]), "consulta el punto del predio elegido, con 4 decimales", pedidos[0]);
    await p.waitForSelector("#climaIn svg.tend path[data-t=pasado]", { state: "attached" }); const te = await p.textContent('#climaIn [data-c="tendencia"]');
    check(/Lo pasado no está medido/.test(te) && /Llega hasta el vie 25 dic/.test(te) && !(await p.$('#climaIn [data-v="et0"]')), "sin estación, un predio nuevo tiene su gráfico solo: modelado, rotulado y sin ET0 inventada");
    await p.click('#climaIn [data-v="dpv"]'); await p.click("#climaIn svg.tend", { position: { x: 150, y: 80 } }); check(/kPa, modelado/.test(await p.textContent('#climaIn [data-c="dia"]')), "al tocar un día muestra su valor y de dónde sale", await p.textContent('#climaIn [data-c="dia"]')); await p.click('#climaIn [data-v="temp"]');
    { const dias = {}; for (let i = 1; i <= 30; i++) dias[new Date(Date.parse(AHORA) - i * 864e5).toISOString().slice(0, 10)] = [26 + (i % 6), 12, 60, 4, 22]; const con = JSON.parse(fs.readFileSync(clima)); con.predios = [{ ...con.predios[0], diario: { dias }, et0_pronostico: true, estaciones: [{ nombre: "Estación <Uno>", km: 18.3, desnivel_m: -257, nivel: "lejos", variables: ["temperatura", "ET0"] }] }];
      const malo = JSON.parse(JSON.stringify(con)); malo.predios[0].diario.dias["2026-12-20"] = ["<b>", 1, 2, 3, 4]; await p.setInputFiles('#climaIn [data-c="archivo"]', archivo("diario_malo.json", malo)); await p.waitForFunction(() => /está incompleto/.test(document.querySelector("#climaIn").textContent)); check(true, "rechaza un archivo con días que no son números");
      await p.setInputFiles('#climaIn [data-c="archivo"]', archivo("diario.json", con)); await p.waitForSelector('#climaIn [data-v="et0"]'); const tm = await p.textContent('#climaIn [data-c="tendencia"]'); check(/Medido en la estación Estación <Uno>, a 18,3 km y 257 m más abajo\. Está lejos: solo orienta, y no se compara/.test(tm) && await p.$("#climaIn svg.tend.lejos") && /mínima y la humedad pueden ser bastante distintas/.test(await txt()) && await p.$$eval("#climaIn [data-calor]", (x) => x.length) > 5, "con estación usa lo medido, dice cuál, y avisa si está lejos");
      con.predios[0].estaciones[0] = { nombre: "Cerca", km: 4, desnivel_m: null, nivel: "sin comprobar", variables: ["temperatura", "ET0"] }; await p.setInputFiles('#climaIn [data-c="archivo"]', archivo("diario2.json", con)); await p.waitForFunction(() => /Desnivel con el predio sin comprobar/.test(document.querySelector("#climaIn").textContent)); check(!(await p.$("#climaIn svg.tend.lejos")), "si no se conoce el desnivel, lo dice");
      await p.click('#climaIn [data-v="et0"]'); check(/No es cuánto regar/.test(await p.textContent('#climaIn [data-c="tendencia"]')), "la demanda de agua dice que no es cuánto regar");
      await p.screenshot({ path: path.join(OUT, "tendencia.png") }); await p.setInputFiles('#climaIn [data-c="archivo"]', clima); await p.waitForFunction(() => /Lo pasado no está medido/.test(document.querySelector("#climaIn").textContent)); }
    const mie = await fila("2026-12-30"), jue = await fila("2026-12-31");
    check(/^maxima.*32°.*máxima, 16 h/.test(mie), "un día hora a hora muestra la máxima y su hora", mie); check(/^hora.*30°.*a las 15 h/.test(jue) && !/máxima/.test(jue), "un día cada 6 horas muestra «a las 15 h», no máxima", jue);
    check(mie.includes("3,3"), "el DPV usa la temperatura y la humedad de la misma hora (32 °C y 30 % = 3,3 kPa)");
    const tarde = await p.evaluate(() => { const h = (t, T, H) => ({ t, T, H, ll: 0 }), s = []; for (let u = 21; u <= 24; u++) s.push(h(new Date(Date.UTC(2026, 11, 28, u)).toISOString(), 30 - u + 21, 40)); return [window.FPClima.porDia(s, Date.UTC(2026, 11, 28, 21))[0], window.FPClima.porDia([h("2026-07-01T18:00:00Z", 14, 50)], Date.UTC(2026, 6, 1, 0))[0], window.FPClima.dpv(20, 104)]; });
    check(tarde[0].tipo === "resto" && tarde[0].desde === 18 && tarde[0].T === 30, "consultado en la tarde, dice «máxima prevista desde las 18 h», no la del día"); check(tarde[1].hora === 14 && tarde[1].tipo === "hora", "en invierno las 18 UTC se rotulan 14 h"); check(tarde[2] === 0, "una humedad sobre 100 % no da un DPV negativo");
    let t = await txt(); check(/Clima exterior · Boldo/.test(t) && /Adentro: sin medición/.test(t) && /pronóstico/.test(t) && /Consultado/.test(t) && /emitido/.test(t), "dice exterior, sin medición adentro, naturaleza, fecha de consulta y de emisión");
    check(/provisional, puede estar corrida unos 3 km/i.test(t) && /MET Norway/.test(t) && /CC BY 4\.0/.test(t), "dice que la ubicación es provisional y cita la fuente");
    check(/medido en estación/.test(t) && /29,6/.test(t) && /Estación <Uno>/.test(t) && !/Radiación \(MJ/.test(await p.textContent('#climaIn [data-c="observado"]')) && /3 °C bajo lo medido/.test(t), "lo medido va aparte, sin rellenar lo que falta, y se ve el aviso de error en días de calor");
    check(await p.evaluate(() => document.querySelector("#dlgClima").scrollWidth <= document.querySelector("#dlgClima").clientWidth), "cabe en 360 px sin desplazarse hacia el lado"); await p.screenshot({ path: path.join(OUT, "1_clima.png") });
    await p.click('#climaIn [data-d="recientes"] summary'); await p.click('#climaIn [data-c="ver-modelo"]'); await p.waitForFunction(() => /NASA POWER, cuadros/.test(document.querySelector("#climaIn").textContent)); t = await p.textContent('#climaIn [data-c="modelo"]');
    check(/modelo/.test(t) && /8 de 10 días, radiación 0/.test(t) && !/-999|−999/.test(t) && /sin dato/.test(t), "lo modelado va rotulado y sus vacíos no cuentan como valores"); await p.screenshot({ path: path.join(OUT, "2_semanas.png") });
    await p.click('#climaIn [data-c="actualizar"]'); await sleep(200); check(pedidos.length === 1 && /Ya tienes el último/.test(await txt()), "respeta el plazo de MET Norway: no repite la consulta antes de tiempo");
    await p.click('#climaIn [data-d="donde"] summary'); await p.click('#climaIn [data-c="gps"]'); await p.waitForFunction(() => /GPS del teléfono/.test(document.querySelector("#climaIn").textContent)); await p.waitForFunction(() => !/actualizando/.test(document.querySelector("#climaIn").textContent));
    check(/lat=-33.5100/.test(pedidos.at(-1)), "con el GPS de aquí reemplaza el punto provisional"); await cerrar();

    // regreso a la captura
    check(await estado() === antes && await p.inputValue("#texto") === "Pendiente (sintético)." && await p.$$eval("#adjuntos figure", (x) => x.length) === 1 && await p.evaluate(() => window.__fp.sel().sector) === "sec_b-1", "al volver a la captura siguen la nota, la foto, el registro y el sector");
    await p.click("#dictar"); await p.waitForSelector("#grabando:not([hidden])"); await abrir(); await sleep(1200); await cerrar(); check(await p.isVisible("#grabando"), "mirar el clima no corta un dictado"); await p.click("#dictar"); await p.waitForFunction(() => document.querySelectorAll("#adjuntos figure").length === 2, null, { timeout: 15000 });

    // otro predio, y respuesta tardía
    await p.selectOption("#predio", "pred_c"); await abrir(); check(/Clima exterior · Canelo/.test(await txt()) && /27°/.test(await fila("2026-12-30")) && /lat=-18.4000/.test(pedidos.at(-1)), "al cambiar de predio cambia el clima"); await cerrar();
    await p.selectOption("#predio", "pred_m"); await abrir(); check(/Falta saber dónde/.test(await txt()), "un predio sin punto no hereda el clima de otro"); await cerrar();
    await p.clock.setFixedTime(new Date("2026-12-28T13:00:00Z")); demora = 1500; await p.selectOption("#predio", "pred_c"); await p.click("#clima"); await sleep(200); await cerrar(); await p.selectOption("#predio", "pred_m"); await p.click("#clima"); await sleep(2200); check(/Maqui/.test(await txt()) && !/Canelo/.test(await txt()), "una respuesta que llega tarde no se muestra en otro predio"); await cerrar(); demora = 0;

    // fallas y sin señal
    await p.selectOption("#predio", "pred_b"); await sleep(1900);
    for (const [m, re] of [[500, /respondió con un error \(500\)/], [429, /pide esperar/], ["raro", /no se entiende/]]) { modo = m; await p.clock.setFixedTime(new Date("2026-12-28T15:00:00Z")); await abrir(); if (!(await p.$('#climaIn [data-c="error"]'))) { await p.click('#climaIn [data-c="actualizar"]'); await p.waitForSelector('#climaIn [data-c="error"]'); } t = await txt(); check(re.test(t) && /Se muestra la última consulta/.test(t) && /Guardado: consultado/.test(t) && /32°/.test(t), "si MET Norway falla, lo dice y muestra lo guardado con su fecha", m); await cerrar(); }
    modo = "corte"; await c.setOffline(true); srv.kill(); srv = null; await p.reload(); await listo(); await p.selectOption("#predio", "pred_b"); await abrir(); t = await txt();
    check(/sin señal/.test(t) && /Guardado: consultado/.test(t) && /32°/.test(await fila("2026-12-30")), "sin señal, y tras cerrar la app, muestra la última consulta con su fecha"); await p.screenshot({ path: path.join(OUT, "3_sin_senal.png") }); await cerrar();
    await p.clock.setFixedTime(new Date("2027-01-20T15:00:00Z")); await p.reload(); await listo(); await p.selectOption("#predio", "pred_b"); await abrir(); check(/Lo guardado ya venció/.test(await txt()), "un pronóstico vencido no se presenta como actual");
    check(/hace 24 días/.test(await txt()), "las mediciones antiguas dicen cuántos días tienen"); await cerrar();

    // Luna, contra datos calculados con otra herramienta (PyEphem) y fuera de la tabla
    const L = await p.evaluate(() => ["2026-12-28T15:00:00Z", "2026-12-30T15:00:00Z", "2027-01-07T15:00:00Z", "2030-01-01T00:00:00Z"].map((x) => window.FPClima.luna(Date.parse(x))));
    check(Math.abs(L[0].iluminada - 73) <= 2 && /menguante, más/.test(L[0].fase) && L[1].fase === "cuarto menguante" && L[1].principal && Math.abs(L[1].iluminada - 52) <= 2 && L[2].fase === "Luna nueva" && L[3] === null, "Luna: fase e iluminación verificadas; fuera de la tabla, no disponible", JSON.stringify(L.slice(0, 2)));
    const todo = await p.evaluate(() => { localStorage.setItem("x-prueba", "1"); window.__central.limpiarLocal(); return Object.keys(localStorage).filter((k) => /clima/.test(k)).length; }); check(todo === 0, "al salir de la sesión se borra lo guardado del clima");
    check(!errores.length, "sin errores de la página", errores.join(" | "));
  } catch (e) { check(false, "la prueba se detuvo", e.stack.slice(0, 700)); await p.screenshot({ path: path.join(OUT, "falla.png") }).catch(() => {}); }
  await c.close(); if (srv) srv.kill(); console.log(`\n${ok}/${ok + mal} pasan`); process.exit(mal ? 1 : 0);
})();
