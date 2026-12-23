// NG-CON-2 · Flujo simplificado de consultas con datos FICTICIOS: compartir de verdad hacia el service worker, reconocer, unir la contestación,
// reunir antecedentes, responder y ordenar solas; y cuenta las acciones administrativas de los dos casos con la versión construida.
// Uso: NUCLEO_DB=ngcon1 sh pruebas/correr-ficha.sh <puerto_pg> pruebas/flujo.cjs   (PG, NG_CON1 y SALIDA por variable)
const { chromium } = require("playwright"); const fs = require("fs"); const { execFileSync } = require("child_process");
const PG = process.env.PG || "5544", K = process.env.NG_CON1 || "/mnt/project-files/ng-con2", OUT = process.env.SALIDA || "/tmp/ngcon2"; fs.mkdirSync(OUT, { recursive: true });
let n = 0, f = 0; const ok = (c, m, d) => { n++; if (!c) f++; console.log((c ? "OK    " : "FALLA ") + n + " " + m + (!c && d !== undefined ? " -> " + JSON.stringify(d).slice(0, 900) : "")); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const psql = (sql) => execFileSync("psql", ["-h", "/tmp", "-p", PG, "-U", "postgres", "-qAt", process.env.NUCLEO_DB, "-v", "ON_ERROR_STOP=1"], { input: sql, stdio: ["pipe", "pipe", "pipe"] }).toString().trim();
const consultas = (l, u = "u-ase") => JSON.parse(psql(`begin; set local role authenticated; select set_config('request.jwt.claims', '{"sub":"${u}"}', true) \\g /dev/null\nselect public.app_consultas('${l}', true); commit;`) || "null");
const lit = (o) => "$pq$" + JSON.stringify(o) + "$pq$";
const L = [["emp_f", null, "org", "EMP-F", "Empresa ficticia"], ["pred_q", "emp_f", "predio", "QUI", "Quillay ficticio"], ["pred_r", "emp_f", "predio", "RAU", "Raulí ficticio"], ...[1, 2, 3, 15].map((x) => ["sq" + x, "pred_q", "sector", "S" + x, "Sector " + x]), ...[1, 2].map((x) => ["sr" + x, "pred_r", "sector", "S" + x, "Sector " + x])].map(([id, padre, nivel, codigo, nombre]) => ({ id, org_id: "emp_f", padre, nivel, codigo, nombre }));
const MAPA = { org_id: "emp_f", autor: "u-ase", predios: {}, sectores: {}, lugares: L, por_dictado: { max_horas: 3, predios: { pred_q: ["quillay ficticio"], pred_r: ["rauli ficticio"] }, lugar_predio: { pred_q: "pred_q", pred_r: "pred_r" }, lugar_sector: { "pred_q/1": "sq1", "pred_q/2": "sq2", "pred_q/3": "sq3", "pred_q/15": "sq15", "pred_r/1": "sr1", "pred_r/2": "sr2" } } };
function cargar(zip) {
  fs.writeFileSync(OUT + "/mapa.json", JSON.stringify(MAPA)); const x = JSON.parse(execFileSync("python3", ["-I", K + "/adaptador/captura_a_paquete_v3.py", "--solo-mapeados", zip, OUT + "/mapa.json", "ruta/prueba"], { stdio: ["pipe", "pipe", "pipe"], maxBuffer: 1e8 }).toString());
  return { paquete: x.paquete, r: Object.fromEntries(psql(`select tabla, nuevos from ng.incorporar_paquete(${lit(x.paquete)}::jsonb, '${x.sha256_zip}', 'z', 'ruta', 'respaldo_captura')`).split("\n").map((l) => l.split("|")).map(([a, b]) => [a, +b])) };
}
const hoy = new Date(), dd = (d, h) => { const x = new Date(+hoy - d * 864e5); return `[${h}, ${x.getDate()}/${x.getMonth() + 1}/${x.getFullYear()}]`; }, iso = (d) => new Date(+hoy - d * 864e5).toISOString().slice(0, 10);
(async () => {
  psql(`insert into ng.lugares (id, org_id, padre, nivel, codigo, nombre) values ${L.map((l) => `('${l.id}','${l.org_id}',${l.padre ? `'${l.padre}'` : "null"},'${l.nivel}','${l.codigo}','${l.nombre}')`).join(",")};
    insert into ng.membresias (usuario, org_id, predio_id, rol) values ('u-ase','emp_f',null,'asesor'),('u-pro','emp_f',null,'productor');
    insert into ng.hechos (id, org_id, lugar_id, tipo, naturaleza, hecho_en, autor, origen, datos, texto) values
     ('an-s1-a','emp_f','sq1','analisis','original','${iso(70)}','u-ase','persona','{"clase":"suelo","muestreado_en":"${iso(70)}","parametros":{"K":{"valor":100,"unidad":"ppm"},"Ca":{"valor":200,"unidad":"ppm"}}}','Suelo S1 anterior'),
     ('an-s1-b','emp_f','sq1','analisis','original','${iso(12)}','u-ase','persona','{"clase":"suelo","muestreado_en":"${iso(12)}","parametros":{"K":{"valor":53,"unidad":"ppm"},"Ca":{"valor":205,"unidad":"ppm"}}}','Suelo S1 último'),
     ('an-s15','emp_f','sq15','analisis','original','${iso(12)}','u-ase','persona','{"clase":"suelo","muestreado_en":"${iso(12)}","parametros":{"K":{"valor":150,"unidad":"ppm"}}}','Suelo S15'),
     ('vis-s1','emp_f','sq1','observacion','original','${iso(9)}','u-ase','persona','{}','Visita: planta delgada y mucha humedad en el cuello'),
     ('rec-1','emp_f','pred_q','recomendacion','decision','${iso(8)}','u-ase','persona','{"clase":"nutricion"}','Programa de fertilización semanas 1 a 3'),
     ('fol-r1','emp_f','sr1','analisis','original','${iso(90)}','u-ase','persona','{"clase":"foliar","muestreado_en":"${iso(90)}","parametros":{"K":{"valor":3,"unidad":"%"}}}','Foliar S1 Raulí'),
     ('vis-r1','emp_f','sr1','observacion','original','${iso(20)}','u-ase','persona','{}','Visita: frutos de poco calibre en el tercer racimo');`);
  const HN = () => psql("select count(*) from ng.hechos where org_id = 'emp_f'"), h0 = HN();
  const b = await chromium.launch(), errores = [];
  const nuevo = async () => {
    const c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: "es-CL", timezoneId: "America/Santiago", acceptDownloads: true, permissions: ["clipboard-read", "clipboard-write"] });
    await c.addInitScript(() => { window.__enviados = []; navigator.share = async (x) => { if (window.__cancelar) throw new DOMException("cancelado", "AbortError"); window.__enviados.push(x.text); }; addEventListener("DOMContentLoaded", () => { const d = document.getElementById("fichaBox"); if (d) d.open = true; }); });
    const p = await c.newPage(); p.on("pageerror", (e) => errores.push(e.message));
    await p.goto("http://localhost:8090/"); await p.waitForFunction(() => window.__fp && window.__central && document.getElementById("resumen").textContent); await p.waitForFunction(() => navigator.serviceWorker.controller); await sleep(500); return { c, p };
  };
  const { c, p } = await nuevo();
  await p.fill("#psCorreo", "ana.prueba@fitopulso.test"); await p.fill("#psClave", "x"); await p.click("#psEntrar"); await p.waitForFunction(() => document.querySelector('#predio option[value="pred_q"]'), null, { timeout: 9000 });
  const regs = () => p.evaluate(async () => (await window.__fp.allRegs()).sort((a, b) => a.creado.localeCompare(b.creado))), ult = async () => (await regs()).pop();
  // lo mismo que hace el teléfono al compartir: un formulario con texto y archivos enviado a la dirección del manifiesto
  const compartir = async (texto, fotos = [], pg = p) => {
    await sleep(1050); await Promise.all([pg.waitForURL(/\/$|compartido/), pg.evaluate(({ texto, fotos }) => {
      const fm = document.createElement("form"); fm.method = "POST"; fm.enctype = "multipart/form-data"; fm.action = "./compartir";
      const t = document.createElement("textarea"); t.name = "text"; t.value = texto; fm.append(t);
      const i = document.createElement("input"); i.type = "file"; i.name = "archivos"; i.multiple = true; const d = new DataTransfer(); for (const x of fotos) d.items.add(new File([Uint8Array.from(atob(x.b), (c) => c.charCodeAt(0))], x.n, { type: "image/png" })); i.files = d.files; fm.append(i);
      document.body.append(fm); fm.submit(); }, { texto, fotos })]);
    await pg.waitForFunction(() => window.__fp && document.getElementById("recibidaMsg") && !document.getElementById("recibidaMsg").hidden, null, { timeout: 15000 }); await pg.waitForSelector("#dlg[open]"); return pg.textContent("#recibidaMsg"); };
  const listo = () => p.waitForFunction(() => { const a = document.getElementById("flAnte"); return a && !/Reuniendo/.test(a.textContent); }, null, { timeout: 15000 });
  const PNG = (s) => ({ n: s + ".png", b: Buffer.concat([Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"), Buffer.from(s)]).toString("base64") });
  const enviar = async (t) => { if (t) await p.fill("#flTxt", t); await p.click("#flEnviar"); await p.waitForFunction(() => /Respuesta anotada/.test((document.getElementById("dmsg") || {}).textContent || "")); };
  const cerrar = () => p.click("#cerrar"), foto = (nom) => p.locator("#dlg").screenshot({ path: `${OUT}/${nom}.png` });
  const ficha = async (l) => { await p.click('#ceTabs [data-t="ficha"]'); await p.waitForSelector("#ceLugares"); await p.click(`#ceLugares [data-l="${l}"]`); await sleep(900); await p.click('#cePaneles [data-panel="pendientes"]'); await sleep(200); return (await p.$("#ceConsultas")) ? p.textContent("#ceConsultas") : ""; };
  const zip = async (nom) => { const s = await p.evaluate(async () => { const { zip } = await window.__fp.crearPaquete(); let s = ""; for (const b of new Uint8Array(await zip.arrayBuffer())) s += String.fromCharCode(b); return btoa(s); }); const z = `${OUT}/${nom}.zip`; fs.writeFileSync(z, Buffer.from(s, "base64")); return z; };
  const cuenta = { A: [], B: [] }, accion = async (caso, que, hacer) => { cuenta[caso].push(que); return hacer(); };

  console.log("--- La primera vez pregunta; después reconoce");
  const M0 = `${dd(3, "09:10")} Beto Ficticio: Buenos días\n${dd(3, "09:11")} Beto Ficticio: ¿Cuándo pasa a ver las plantas?`;
  let t = await compartir(M0); let r0 = await ult();
  ok(/Consulta guardada/.test(t) && r0.original.texto.replace(/\r/g, "") === M0 && r0.original.recibido.canal === "whatsapp", "lo compartido queda guardado completo, con el texto original intacto", r0.original);
  ok(await p.$("#flPregunta") && (await p.$("#flNombre")) === null && /¿De qué predio es Beto Ficticio\?/.test(await p.textContent("#flPregunta")) && r0.alcances[0].tipo === "sin_asignar", "un contacto nuevo no se atribuye a ningún predio: pregunta solo lo que falta", await p.textContent("#flujo"));
  await p.selectOption("#flPredio", "pred_q"); await p.click("#flOk"); await p.waitForFunction(() => !document.getElementById("flPregunta")); await listo(); await enviar("Paso el lunes."); await cerrar();

  console.log("--- Caso B: plantas delgadas y poco riego");
  const MB = `${dd(0, "08:01")} Beto Ficticio: La planta viene bastante delgada, ¿cómo se puede mejorar?\n${dd(0, "08:02")} Beto Ficticio: Y regar tampoco se puede mucho`;
  t = await accion("B", "Compartir el mensaje y las fotos", () => compartir(MB, [PNG("uno"), PNG("dos")])); const rb = await ult(); await listo();
  ok(rb.original.archivos.length === 2 && rb.contactos[0].nombre === "Beto Ficticio" && rb.alcances[0].lugares[0].id === "pred_q" && rb.alcances[0].automatico && !(await p.$("#flPregunta")), "llegan juntos el mensaje y las dos fotos; reconoce contacto y predio sin preguntar", rb);
  ok(!(rb.continuidad || []).length, "un tema distinto no se mezcla con la consulta anterior del mismo contacto", rb.continuidad);
  ok((await p.$$("#flSectores [data-fs]")).length === 4 && !rb.alcances[0].lugares[0].sectores.length, "el mensaje no nombra sector: no lo inventa y ofrece los que existen");
  await accion("B", "Confirmar los sectores", async () => { await p.click('[data-fs="sq1"]'); await p.click('[data-fs="sq2"]'); await p.click("#flSecOk"); await p.waitForFunction(() => !document.getElementById("flSectores")); }); await listo();
  const mir = await p.textContent("#flMirar");
  ok(/No consta qué se aplicó de la recomendación/.test(mir), "avisa que no consta qué se aplicó de la última recomendación", mir);
  ok(/Potasio en suelo, S1: 100 → 53 ppm \(−47 %\)/.test(mir) && !/Calcio/.test(mir) && !/\b(bajo|alto|deficien)/i.test(mir), "muestra el cambio del potasio entre análisis, sin decir «bajo» ni diagnosticar", mir);
  ok(/Ya se había anotado algo sobre planta delgada/.test(mir), "recuerda que ya se había observado lo mismo", mir);
  ok(!/S15/.test(await p.textContent("#flAnte")), "no mezcla datos de otro sector");
  ok(/No son diagnóstico ni tareas/.test(mir), "dice expresamente que no son diagnóstico ni tareas");
  let rr = (await regs()).find((x) => x.id === rb.id); const fal = await p.evaluate(async (i) => { const l = await window.__fp.allRegs(); FPConsultas.indexar(l); return FPConsultas.deRegistro(l.find((x) => x.id === i)).falta; }, rb.id);
  ok(!(rr.seguimientos || []).length && !rr.lecturas.length && !rr.revisiones.length && (await regs()).length === 2 && fal.join() === "responder" && HN() === h0, "los hallazgos no crean tareas, compromisos ni registros: solo falta responder", [fal, rr.seguimientos]);
  ok(/¿qué alcanzaste a aplicar/.test(await p.inputValue("#flTxt")), "la respuesta parte con la pregunta por lo aplicado, editable", await p.inputValue("#flTxt")); await p.evaluate(() => (document.querySelector("#flAntes").open = true)); await foto("caso_b_antecedentes");
  await p.evaluate(() => (window.__cancelar = true)); await p.click("#flEnviar"); await p.waitForFunction(() => /No se envió/.test(document.getElementById("flMsg").textContent)); ok(!((await regs()).find((x) => x.id === rb.id).seguimientos || []).length, "si el envío se cancela, no se anota nada"); await p.evaluate(() => (window.__cancelar = false));
  await accion("B", "Enviar la pregunta por lo aplicado", () => enviar()); rr = (await regs()).find((x) => x.id === rb.id);
  ok(rr.seguimientos.map((s) => s.tipo).join() === "vinculo,respuesta" && rr.seguimientos[0].automatico && rr.seguimientos[0].vinculos.some((v) => v.id === "rec-1") && (await p.evaluate(() => window.__enviados.length)) === 1, "al enviar, la respuesta queda anotada y los antecedentes vistos quedan ligados solos", rr.seguimientos);
  await cerrar(); await p.selectOption("#predio", "pred_q"); t = await ficha("pred_q"); ok(/Consultas abiertas \(0\)/.test(t) && /Respondidas, sin pendientes \(2\)/.test(t), "respondida y sin pendientes, se ordena sola: nadie la cierra a mano", t.slice(0, 300));
  const MB2 = `${dd(0, "10:30")} Beto Ficticio: Del fertilizante apliqué menos de la mitad`;
  t = await accion("B", "Compartir la contestación", () => compartir(MB2)); const rb2 = await ult(); await listo();
  ok(/unido a su consulta/.test(t) && rb2.continuidad[0].de === rb.id && /menos de la mitad/.test(await p.textContent("#flujo")), "la contestación se une sola a su consulta", [t, rb2.continuidad]);
  ok(/Contestó[^]*declarado, sin comprobar/.test(await p.textContent("#flujo")) && !/¿qué alcanzaste/.test(await p.inputValue("#flTxt")), "queda como declarada, no como comprobada, y no vuelve a preguntar lo mismo");
  { const m = await p.textContent("#flMirar"); ok(/contestó: «Del fertilizante apliqué menos de la mitad» \(declarado, sin comprobar\)/.test(m) && !/No consta/.test(m), "los datos para mirar recogen lo contestado como dicho por esa persona", m); }
  ok((await regs()).find((x) => x.id === rb.id).original.sha256_texto === rb.original.sha256_texto && rb2.original.texto.replace(/\r/g, "") === MB2, "cada mensaje conserva su propio original"); await foto("caso_b_contestacion");
  await accion("B", "Enviar la indicación", () => enviar("Texto de prueba escrito por el asesor.")); await cerrar(); t = await ficha("pred_q"); ok(/Consultas abiertas \(0\)/.test(t), "respondida otra vez, vuelve a ordenarse sola", t.slice(0, 200)); await p.addStyleTag({ content: "body.foto #franja, body.foto .bar, body.foto #guardarBar { visibility: hidden }" }); await p.evaluate(() => { document.body.classList.add("foto"); document.querySelector("#ceConsultas details").open = true; }); await p.locator("#ceConsultas").screenshot({ path: OUT + "/ficha_consultas.png" }); await p.evaluate(() => document.body.classList.remove("foto"));

  console.log("--- Caso A: poco calibre y solicitud de análisis (contacto nuevo)");
  const MA = "Hola, los tomates vienen con poco calibre en el sector 1. ¿Podemos hacer análisis foliar y de suelo?";
  t = await accion("A", "Compartir el mensaje", () => compartir(MA)); const ra = await ult();
  ok(ra.alcances[0].tipo === "sin_asignar" && !ra.contactos && /¿Quién escribe y de qué predio\?/.test(await p.textContent("#flPregunta")) && (await p.$$("[data-agenda]")).length === 1, "un mensaje sin nombre pregunta quién y dónde, y ofrece los contactos ya confirmados", await p.textContent("#flujo")); await foto("caso_a_pregunta");
  await accion("A", "Decir quién escribe y de qué predio (solo la primera vez)", async () => { await p.fill("#flNombre", "Carla Ficticia"); await p.selectOption("#flPredio", "pred_r"); await p.click("#flOk"); await p.waitForFunction(() => !document.getElementById("flPregunta")); }); await listo();
  let ra1 = (await regs()).find((x) => x.id === ra.id); ok(ra1.alcances.length === 2 && ra1.alcances[1].lugares[0].sectores.map((s) => s.id).join() === "sr1" && !(await p.$("#flSectores")), "al saber el predio reconoce el sector 1 que nombra el mensaje", ra1.alcances);
  const mia = await p.textContent("#flMirar"); ok(/Pide análisis[^]*suelo: no hay[^]*foliar: el último es del/.test(mia), "para el análisis pedido dice qué hay registrado y de cuándo", mia); ok(/anotado algo sobre calibre/.test(mia), "encuentra la observación anterior sobre calibre", mia); await foto("caso_a_antecedentes");
  await accion("A", "Enviar la respuesta", () => enviar("Sí, tomaremos muestras foliar y de suelo.")); await cerrar();
  await accion("A", "Anotar los resultados en el Excel", async () => {}); await accion("A", "Avisar que hay análisis nuevos", async () => psql(`insert into ng.hechos (id, org_id, lugar_id, tipo, naturaleza, hecho_en, autor, origen, datos, texto) values ('sue-r1','emp_f','sr1','analisis','original','${iso(-1)}','u-ase','persona','{"clase":"suelo","muestreado_en":"${iso(-1)}","parametros":{"K":{"valor":80,"unidad":"ppm"}}}','Suelo S1 Raulí')`)); // procedimiento de análisis vigente: no cambia
  await p.selectOption("#predio", "pred_r"); await ficha("pred_r"); await p.evaluate((i) => window.__fp.abrir(i), ra.id); await listo(); ok(/Llegó un análisis de suelo de S1/.test(await p.textContent("#flMirar")), "al cargarse el resultado, la consulta lo muestra sin vincularlo a mano", await p.textContent("#flMirar"));
  await accion("A", "Enviar la conclusión", () => enviar("Conclusión de prueba escrita por el asesor.")); await cerrar(); await ficha("pred_r");

  console.log("--- Duplicados, dudas y correcciones");
  const k = (await regs()).length; t = await compartir(MB, [PNG("uno"), PNG("dos")]); ok(/ya estaba guardado/.test(t) && (await regs()).length === k, "compartir dos veces lo mismo no duplica", t); await cerrar();
  await p.click("#consulta"); await p.fill("#texto", MB2); await p.click("#recAuto"); await p.waitForFunction(() => /ya estaba guardado/.test(document.getElementById("recibidaMsg").textContent)); ok((await regs()).length === k, "pegar lo que ya se compartió tampoco duplica"); if (await p.$("#dlg[open]")) await cerrar();
  await compartir(`${dd(0, "11:00")} Beto Ficticio: En el sector 9 y el sector 1 hay polilla`); let q = await ult(); ok(!q.alcances[0].lugares[0].sectores.length && !(q.continuidad || []).length, "si nombra un sector que no existe, no adivina ninguno; y un tema nuevo abre su propia consulta", q.alcances); await cerrar();
  await compartir(`${dd(0, "11:05")} Beto Ficticio: En Raulí hay mosca blanca`); q = await ult(); ok(q.alcances[0].tipo === "sin_asignar" && await p.$("#flPregunta"), "si nombra un predio que no es de ese contacto, pregunta en vez de asignar", q.alcances); await p.selectOption("#flPredio", "pred_r"); await p.click("#flOk"); await p.waitForFunction(() => !document.getElementById("flPregunta")); await cerrar();
  await compartir(`${dd(0, "11:06")} Beto Ficticio: Hay trips en las flores`); q = await ult(); ok(q.alcances[0].tipo === "sin_asignar", "un contacto con dos predios confirmados deja de asignarse solo", q.alcances); await cerrar();
  await p.evaluate((i) => window.__fp.abrir(i), rb.id); await listo(); await p.click(`[data-separar="${rb2.id}"]`); await p.waitForFunction(() => !document.querySelector("[data-separar]")); ok((await regs()).find((x) => x.id === rb2.id).continuidad.pop().de === null, "si se unió mal, se separa con un toque y nada se borra"); await cerrar();
await p.evaluate((i) => window.__fp.abrir(i), rb2.id); await listo(); await p.click("#flUnir summary"); await p.click(`[data-unir="${rb.id}"]`); await p.waitForSelector(`[data-separar="${rb2.id}"]`); ok(/menos de la mitad/.test(await p.textContent("#flujo")), "y si no se unió, se une con un toque"); await cerrar();

  console.log("--- Sin señal");
  await c.setOffline(true); await c.route("http://localhost:8092/**", (r) => r.abort()); t = await compartir(`${dd(0, "12:00")} Carla Ficticia: Los tomates siguen con poco calibre`, [PNG("tres")]); q = await ult(); await listo();
  ok(q.original.archivos.length === 1 && q.continuidad && q.continuidad[0].de === ra.id && (await p.$$("#flAntes .hx")).length > 0, "sin señal también recibe, reconoce, une y muestra los antecedentes ya consultados", [t, q.continuidad]); await cerrar(); await c.unroute("http://localhost:8092/**"); await c.setOffline(false);

  console.log("--- A la base: una consulta por caso, sin nombres de contactos");
  const z = await zip("final"), ca = cargar(z), js = JSON.stringify(ca.paquete); ok(!/Beto Ficticio|Carla Ficticia/.test(js), "los nombres de los contactos no salen del teléfono y su respaldo", js.match(/.{80}(Beto|Carla) Fic.{40}/));
  const cq = consultas("pred_q"), cb = cq.find((x) => x.id === "cap:" + rb.id), cr = consultas("pred_r"), cA = cr.filter((x) => x.id === "cap:" + ra.id || x.caso === "caso:cap:" + ra.id);
  ok(cb && cq.filter((x) => x.id.startsWith("cap:" + rb.id)).length === 1, "una consulta con dos fotos es una sola consulta en la base", cq.map((x) => x.id));
  ok(cA.length === 1 && cA[0].historia.some((h) => h.grupo === "mensaje" && /siguen con poco calibre/.test(h.texto) && h.clase === "declarado, sin comprobar") && !cr.some((x) => x.id.startsWith("cap:" + q.id)), "la contestación unida entra en la historia de su consulta y no abre otra", cr.map((x) => [x.id, x.historia.map((h) => h.grupo + ":" + h.texto.slice(0, 40))]));
  ok(psql("select count(*) from ng.hechos where org_id='emp_f' and tipo in ('recomendacion','aprobacion','ejecucion','programacion','tarea')") === "1", "la carga no creó recomendaciones, ejecuciones ni tareas");
  ok(cb.historia.some((h) => h.id === "rec-1" && h.antecedente), "los antecedentes vistos al responder quedan ligados en la base", cb.historia.map((h) => h.id));
  ok(cargar(z).r.hechos === 0, "volver a cargar lo mismo agrega cero");
  await p.selectOption("#predio", "pred_q"); await ficha("pred_q"); t = await ficha("pred_q"); ok(/Beto Ficticio/.test(t), "en este teléfono se sigue viendo quién escribió", t.slice(0, 400));
  ok(JSON.stringify(consultas("pred_q", "u-nadie")) === "[]" && !/caso|falta":\["/.test(JSON.stringify(consultas("pred_q", "u-pro").map((x) => ({ falta: x.falta })))), "otra organización no ve nada y el productor no ve los pendientes del asesor");
  const { p: p2 } = await nuevo(); await p2.setInputFiles("#fImport", z); await p2.waitForFunction(() => /Recuperación verificada|No se pudo/.test(document.getElementById("respMsg").textContent)); const rec = await p2.evaluate(async () => { const l = await window.__fp.allRegs(); return { n: l.length, c: [...FPFlujo.contactos(l).values()].map((x) => x.nombre + ":" + x.predios.length).sort().join() }; });
  ok(rec.n === (await regs()).length && rec.c === "Beto Ficticio:2,Carla Ficticia:1", "en otro equipo, el respaldo recupera las consultas y los contactos confirmados", rec);
  ok(errores.length === 0, "sin errores en la página", errores);
  for (const x of ["B", "A"]) { console.log(`\nAcciones administrativas, caso ${x}: ${cuenta[x].length}`); cuenta[x].forEach((q, i) => console.log(`  ${i + 1}. ${q}`)); }
  await b.close(); console.log(`\n${n - f}/${n} comprobaciones`); process.exit(f ? 1 : 0);
})().catch((e) => { console.error("ERROR", e.message.slice(0, 900), (e.stack || "").split("\n").filter((l) => /flujo.cjs/.test(l)).join("\n"), (e.stderr || "").toString().slice(0, 900)); process.exit(1); });
