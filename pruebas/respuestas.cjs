// NG-INT-4 · Respuestas del encargado por WhatsApp: chat exportado (sintético) → lista revisable → paquete → puerta única
// ng.incorporar_paquete v2 en el Postgres local (núcleo real reconstruido). Correr con:
//   PRUEBA=pruebas/respuestas.cjs sh pruebas/correr-ficha.sh <puerto_pg> pruebas/respuestas.cjs
const { chromium } = require("playwright"); const zlib = require("zlib"); const crypto = require("crypto"); const { execFileSync } = require("child_process");
let n = 0, f = 0; const ok = (c, m) => { n++; if (!c) f++; console.log((c ? "✓ " : "✗ ") + m); };
const elegirPredio = async (p, id = "pd-t") => { await p.waitForFunction((i) => [...document.querySelectorAll("#predio option")].some((o) => o.value === i), id, { timeout: 8000 }).catch(() => {}); if (await p.$(`#predio option[value="${id}"]`)) { await p.selectOption("#predio", id); await sleep(900); } };
const URL = "http://localhost:8090/"; const PG = process.env.PG || "5499"; const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");
const psql = (sql, vars = {}) => execFileSync("psql", ["-h", "/tmp", "-p", PG, "-U", "postgres", "-qAt", "ngl", "-v", "ON_ERROR_STOP=1", ...Object.entries(vars).flatMap(([k, v]) => ["-v", k + "=" + v])], { input: sql }).toString().trim();
// ZIP con compresión deflate, como los que genera WhatsApp en Android
function zipDeflate(files) {
  const T = new Int32Array(256).map((_, k) => { let c = k; for (let j = 0; j < 8; j++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c; });
  const crc = (b) => { let c = -1; for (const x of b) c = T[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
  const loc = [], cen = []; let off = 0;
  for (const { name, data } of files) {
    const nm = Buffer.from(name), comp = zlib.deflateRawSync(data), c = crc(data);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(8, 8); h.writeUInt32LE(c, 14); h.writeUInt32LE(comp.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(nm.length, 26);
    loc.push(h, nm, comp);
    const e = Buffer.alloc(46); e.writeUInt32LE(0x02014b50, 0); e.writeUInt16LE(20, 4); e.writeUInt16LE(20, 6); e.writeUInt16LE(0x0800, 8); e.writeUInt16LE(8, 10); e.writeUInt32LE(c, 16); e.writeUInt32LE(comp.length, 20); e.writeUInt32LE(data.length, 24); e.writeUInt16LE(nm.length, 28); e.writeUInt32LE(off, 42);
    cen.push(e, nm); off += 30 + nm.length + comp.length;
  }
  const cs = Buffer.concat(cen), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cs.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...loc, cs, end]);
}
const local = (iso, min = 0) => { const d = new Date(new Date(iso).getTime() + min * 60000); const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "America/Santiago", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(d).map((x) => [x.type, x.value])); return `${p.day}/${p.month}/${p.year}, ${p.hour}:${p.minute}`; };

(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({ viewport: { width: 400, height: 850 }, locale: "es-CL", timezoneId: "America/Santiago", acceptDownloads: true });
  await c.addInitScript(() => { window.FP_MOSTRAR_PRUEBA = true; addEventListener("DOMContentLoaded", () => { const d = document.getElementById("fichaBox"); if (d) d.open = true; }); }); // el núcleo local de prueba usa organizaciones sintéticas (org-…)
  await c.route("https://wa.me/**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "WhatsApp simulado" }));
  const p = await c.newPage(); const errores = []; p.on("pageerror", (e) => errores.push(e.message));
  await p.goto(URL); for (let i = 0; i < 100 && !(await p.evaluate(() => !!window.__resp && !!window.__central)); i++) await sleep(100);
  await p.fill("#psCorreo", "ana.prueba@fitopulso.test"); await p.fill("#psClave", "x"); await p.click("#psEntrar"); await sleep(1800); await elegirPredio(p);
  await p.waitForFunction(() => !!document.getElementById("ceWhats"), null, { timeout: 8000 }).catch(() => {});
  // 1. el asesor envía la hoja (2 tareas): queda guardada en el teléfono con el id de cada decisión
  const [pop] = await Promise.all([c.waitForEvent("page"), p.click("#ceWhats")]); await pop.close().catch(() => {});
  const predio = await p.evaluate(() => __central.predio().id);
  const hojas = await p.evaluate((k) => JSON.parse(localStorage.getItem(k) || "[]"), "fp-central-hojas:" + predio);
  const H = hojas[hojas.length - 1];
  ok(hojas.length === 1 && H.tareas.length === 2 && H.tareas[0].hecho === "h-rec1" && H.tareas[1].hecho === "h-rec2" && H.tareas[1].lugar_id === "s10" && !/encargado|asesor/i.test(JSON.stringify(H.tareas)),
    "1 la hoja enviada queda en el teléfono con la decisión y el lugar de cada número (sin nombres)");
  await Promise.all([c.waitForEvent("page").then((x) => x.close()).catch(() => {}), p.click("#ceWhats")]);
  ok((await p.evaluate((k) => JSON.parse(localStorage.getItem(k)).length, "fp-central-hojas:" + predio)) === 1, "2 reenviar la misma hoja no la duplica");

  // 2. chat exportado sintético (Android, con archivos, ZIP comprimido)
  const foto = crypto.randomBytes(3000), audio = crypto.randomBytes(5000);
  const lineasHoja = H.texto.split("\n");
  const chat = [`${local(H.en, -60)} - Juan Encargado: Buenos días`, `${local(H.en)} - Asesor Prueba: ${lineasHoja[0]}`, ...lineasHoja.slice(1),
    `${local(H.en, 900)} - Juan Encargado: IMG-20261214-WA0001.jpg (archivo adjunto)`,
    `${local(H.en, 902)} - Juan Encargado: 1 hecho, quedó todo desinfectado`,
    `${local(H.en, 1500)} - Juan Encargado: 2 no, el dueño quiere cosechar los porotos primero`,
    `${local(H.en, 1501)} - Juan Encargado: PTT-20261214-WA0002.opus (archivo adjunto)`,
    `${local(H.en, 1600)} - Asesor Prueba: ok gracias`,
    `${local(H.en, 3000)} - Juan Encargado: saludos`].join("\n");
  const zip = zipDeflate([{ name: "Chat de WhatsApp con Juan Encargado.txt", data: Buffer.from(chat) }, { name: "IMG-20261214-WA0001.jpg", data: foto }, { name: "PTT-20261214-WA0002.opus", data: audio }]);
  await p.click("#waBox summary");
  await p.setInputFiles("#waArchivo", { name: "WhatsApp Chat - Juan.zip", mimeType: "application/zip", buffer: zip });
  await p.waitForFunction(() => /Hoja enviada/.test(document.getElementById("waLista").textContent) || /err/.test(document.getElementById("waMsg").innerHTML), null, { timeout: 6000 }).catch(() => {});
  const lista = await p.textContent("#waLista"); if (process.env.VER) console.log(lista, await p.textContent("#waMsg"));
  const sel = await p.$$eval("#waLista select[data-f]", (s) => s.map((x) => x.value));
  ok(sel.join() === "hecho,no_hecho", "3 reconoce «1 hecho» y «2 no, …» y los une a la tarea correcta");
  ok(/IMG-20261214-WA0001\.jpg/.test(lista) && /PTT-20261214-WA0002\.opus/.test(lista), "4 une la foto (enviada antes) y el audio (enviado después) a su tarea");
  ok(/saludos/.test(lista) && !/ok gracias/.test(lista) && !/Buenos días/.test(lista), "5 solo lo del encargado posterior a la hoja; lo sin número queda aparte para decidir");
  ok(!/Juan/.test(lista), "6 no muestra el nombre del contacto");

  // 3. preparar el registro → paquete
  const [dl] = await Promise.all([p.waitForEvent("download", { timeout: 8000 }).catch(() => null), p.click("#waPreparar")]); await sleep(300);
  const u = await p.evaluate(() => window.__resp.ultimo); const P = u && u.paquete;
  ok(dl && /^respuestas_.*\.zip$/.test(dl.suggestedFilename()) && /Listo: 2 respuesta/.test(await p.textContent("#waMsg")), "7 genera el paquete .zip para guardar en OneDrive");
  const h1 = P.hechos.find((h) => h.datos.tarea === 1), h2 = P.hechos.find((h) => h.datos.tarea === 2);
  ok(h1.tipo === "ejecucion" && h1.naturaleza === "original" && h1.datos.declarado_por === "encargado" && h1.datos.afirmacion === "declarada" && h1.lugar_id === H.tareas[0].lugar_id && h2.tipo === "nota" && h2.datos.estado === "no_realizada",
    "8 ejecución declarada por el encargado (original) y «no realizada» como nota, en el lugar de cada decisión");
  ok(P.vinculos.some((v) => v.de === h1.id && v.relacion === "ejecuta" && v.a_hecho === "h-rec1") && P.vinculos.some((v) => v.de === h2.id && v.relacion === "se_basa_en" && v.a_hecho === "h-rec2"), "9 vínculo «ejecuta» hacia la decisión de la hoja");
  ok(P.fuentes.some((x) => x.sha256 === sha(foto) && x.tipo === "foto") && P.fuentes.some((x) => x.sha256 === sha(audio) && x.tipo === "audio") && P.vinculos.filter((v) => v.relacion === "evidencia").length === 2, "10 foto y audio como originales con su huella SHA-256 y vínculo de evidencia");
  ok(!/Juan/.test(JSON.stringify(P)) && !/\+56|telefono/i.test(JSON.stringify(P)) && !P.fuentes.some((x) => /Chat de WhatsApp/.test(x.nombre)), "11 el paquete no lleva nombres, teléfonos ni el chat completo");
  const zdl = dl ? require("fs").readFileSync(await dl.path()) : null;
  const archivos = zdl ? new Map((() => { const out = []; const v = zdl; let i = 0; while (v.readUInt32LE(i) === 0x04034b50) { const nl = v.readUInt16LE(i + 26), xl = v.readUInt16LE(i + 28), sz = v.readUInt32LE(i + 18); out.push([v.slice(i + 30, i + 30 + nl).toString(), v.slice(i + 30 + nl + xl, i + 30 + nl + xl + sz)]); i += 30 + nl + xl + sz; } return out; })()) : new Map();
  const sums = (archivos.get("SHA256SUMS") || "").toString().trim().split("\n").map((l) => l.split("  "));
  ok(sums.length >= 4 && sums.every(([h, nm]) => archivos.has(nm) && sha(archivos.get(nm)) === h) && sha(archivos.get("paquete_ng.json")) === u.shaPaquete, "12 el .zip trae paquete, originales y SHA256SUMS que verifican");

  // 4. puerta única en el núcleo local (como lo hace el dueño de la base)
  const pj = archivos.get("paquete_ng.json").toString(), antes = psql("select count(*) from ng.hechos");
  const call = "select string_agg(tabla||'='||nuevos||'/'||ya_estaban, ' ') from ng.incorporar_paquete((:'p')::jsonb, :'s', 'respuestas.zip', 'FitoPulso_respaldos_datos/whatsapp_encargado/respuestas.zip', 'paquete');";
  const r1 = psql(call, { p: pj, s: u.shaPaquete }); const r2 = psql(call, { p: pj, s: u.shaPaquete });
  const fz = (r1.match(/fuentes=(\d+)\/(\d+)/) || [0, 0, 0]); ok(/hechos=2\/0/.test(r1) && +fz[1] + +fz[2] === 3 && +psql("select count(*) from ng.hechos") === +antes + 2, "13 entra por ng.incorporar_paquete v2: 2 hechos, 3 originales (" + r1 + ")");
  ok(/hechos=0\/2/.test(r2) && /fuentes=0\/3/.test(r2), "14 repetir el mismo paquete no duplica nada");
  const vis = await p.evaluate(async () => (await __central.rpc("app_linea", { p_lugar: "s10", p_limite: 50 })).datos.map((x) => x.tipo + ":" + (x.texto || "").slice(0, 40)));
  ok(vis.some((x) => /^nota:Encargado declara NO realizada/.test(x)), "15 la respuesta aparece en la Ficha del sector");
  // 5. chat de otro predio / sin la hoja
  await p.setInputFiles("#waArchivo", { name: "otro.txt", mimeType: "text/plain", buffer: Buffer.from(`${local(H.en)} - Alguien: hola\n${local(H.en, 5)} - Otro: 1 hecho`) });
  await sleep(500); ok(/no está la hoja/.test(await p.textContent("#waMsg")), "16 si el chat no tiene la hoja enviada, avisa y no inventa");
  ok(!errores.length, "17 sin errores de la página" + (errores.length ? ": " + errores[0] : ""));
  await b.close(); console.log(`\n${n - f}/${n} comprobaciones`); process.exit(f ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
