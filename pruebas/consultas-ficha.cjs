// NG-CON-1 · Recorrido completo con datos FICTICIOS: Captura → respaldo → adaptador v3 → puerta única → ficha, para dos consultas anonimizadas
// (A: calibre de tomate con análisis por sector; B: plantas delgadas y riego limitado). Copia local de la base; no toca nada alojado.
// Uso: NUCLEO_DB=ngcon1 sh pruebas/correr-ficha.sh <puerto_pg> pruebas/consultas-ficha.cjs   (PG, NG_CON1 y SALIDA por variable)
const { chromium } = require("playwright"); const fs = require("fs"), path = require("path"), crypto = require("crypto"); const { execFileSync } = require("child_process");
const PG = process.env.PG || "5544", K = process.env.NG_CON1 || "/mnt/project-files/ng-con2", OUT = process.env.SALIDA || "/tmp/ngcon1"; fs.mkdirSync(OUT, { recursive: true });
let n = 0, f = 0; const ok = (c, m, d) => { n++; if (!c) f++; console.log((c ? "OK    " : "FALLA ") + n + " " + m + (!c && d !== undefined ? " -> " + JSON.stringify(d).slice(0, 700) : "")); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const psql = (sql) => execFileSync("psql", ["-h", "/tmp", "-p", PG, "-U", "postgres", "-qAt", process.env.NUCLEO_DB, "-v", "ON_ERROR_STOP=1"], { input: sql, stdio: ["pipe", "pipe", "pipe"] }).toString().trim();
const como = (u, sql) => JSON.parse(psql(`begin; set local role authenticated; select set_config('request.jwt.claims', '{"sub":"${u}"}', true) \\g /dev/null\n${sql}; commit;`) || "null");
const consultas = (l, u = "u-ase", todas = true) => como(u, `select public.app_consultas('${l}', ${todas})`);
const lit = (o) => "$pq$" + (typeof o === "string" ? o : JSON.stringify(o)) + "$pq$";
const MAPA = { org_id: "emp_f", autor: "u-ase", predios: {}, sectores: {}, lugares: [], por_dictado: { max_horas: 3, predios: { pred_q: ["quillay ficticio"] }, lugar_predio: { pred_q: "pred_q" }, lugar_sector: Object.fromEntries([1, 2, 3, 15].map((x) => [`pred_q/${x}`, "sq" + x])) } };
MAPA.lugares = [{ id: "emp_f", org_id: "emp_f", padre: null, nivel: "org", codigo: "EMP-F", nombre: "Empresa ficticia" }, { id: "pred_q", org_id: "emp_f", padre: "emp_f", nivel: "predio", codigo: "QUI", nombre: "Quillay ficticio" }, ...[1, 2, 3, 15].map((x) => ({ id: "sq" + x, org_id: "emp_f", padre: "pred_q", nivel: "sector", codigo: "S" + x, nombre: "Sector " + x }))];
function cargar(zip, adaptador = K + "/adaptador/captura_a_paquete_v3.py") {
  fs.writeFileSync(OUT + "/mapa.json", JSON.stringify(MAPA)); const x = JSON.parse(execFileSync("python3", ["-I", adaptador, "--solo-mapeados", zip, OUT + "/mapa.json", "ruta/prueba"], { stdio: ["pipe", "pipe", "pipe"], maxBuffer: 1e8 }).toString());
  return { paquete: x.paquete, r: Object.fromEntries(psql(`select tabla, nuevos from ng.incorporar_paquete(${lit(x.paquete)}::jsonb, '${x.sha256_zip}', 'z', 'ruta', 'respaldo_captura')`).split("\n").map((l) => l.split("|")).map(([a, b]) => [a, +b])) };
}
const MSJ_B = "Buenos días\nLa planta viene bastante delgada, ¿cómo se puede mejorar eso?\nY regar tampoco se puede mucho  🙏", MSJ_A = "Hola, los tomates vienen con poco calibre, igual que el verano pasado. ¿Podemos hacer análisis foliar y de suelo?";
(async () => {
  // ---- la base ficticia: antecedentes de un predio
  psql(`insert into ng.lugares (id, org_id, padre, nivel, codigo, nombre) values ${MAPA.lugares.map((l) => `('${l.id}','${l.org_id}',${l.padre ? `'${l.padre}'` : "null"},'${l.nivel}','${l.codigo}','${l.nombre}')`).join(",")};
    insert into ng.membresias (usuario, org_id, predio_id, rol) values ('u-ase','emp_f',null,'asesor'),('u-pro','emp_f',null,'productor'),('u-enc','emp_f','pred_q','encargado');
    insert into ng.hechos (id, org_id, lugar_id, tipo, naturaleza, hecho_en, autor, origen, datos, texto) values
     ('an-s1-sep','emp_f','sq1','analisis','original','2026-09-14','u-ase','persona','{"clase":"suelo","potasio":80}','Suelo S1 septiembre: potasio 80 ppm'),
     ('an-s1','emp_f','sq1','analisis','original','2026-12-10','u-ase','persona','{"clase":"suelo","potasio":53}','Suelo S1: potasio 53 ppm'),
     ('an-s2','emp_f','sq2','analisis','original','2026-12-10','u-ase','persona','{"clase":"suelo","potasio":50}','Suelo S2: potasio 50 ppm'),
     ('an-s15','emp_f','sq15','analisis','original','2026-12-10','u-ase','persona','{"clase":"suelo","potasio":150}','Suelo S15: potasio 150 ppm'),
     ('vis-s1','emp_f','sq1','observacion','original','2026-12-14','u-ase','persona','{}','Visita: mucha humedad en el cuello de la planta'),
     ('rec-14','emp_f','pred_q','recomendacion','decision','2026-12-15','u-ase','persona','{"clase":"nutricion"}','Programa de fertilización semanas 1 a 3'),
     ('rec-cuello','emp_f','pred_q','recomendacion','decision','2026-12-15','u-ase','persona','{"clase":"fitosanitaria"}','Aplicación al cuello'),
     ('eje-14','emp_f','pred_q','ejecucion','original','2026-12-22','u-ase','persona','{"parcial":true,"afirmacion":"declarada","cantidad_aplicada":"menos de la mitad de lo recomendado"}','Fertilización aplicada solo en parte'),
     ('no-cuello','emp_f','pred_q','nota','original','2026-12-22','u-ase','persona','{"estado":"no_realizada","afirmacion":"declarada"}','No se aplicó ningún otro producto');
    insert into ng.vinculos (de, relacion, a_hecho, autor) values ('eje-14','ejecuta','rec-14','u-ase'),('no-cuello','se_basa_en','rec-cuello','u-ase');`);
  const b = await chromium.launch();
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: "es-CL", timezoneId: "America/Santiago", acceptDownloads: true });
  await c.addInitScript(() => addEventListener("DOMContentLoaded", () => { const d = document.getElementById("fichaBox"); if (d) d.open = true; }));
  const p = await c.newPage(), errores = []; p.on("pageerror", (e) => errores.push(e.message));
  await p.goto("http://localhost:8090/"); await p.waitForFunction(() => window.__fp && window.__central && document.getElementById("resumen").textContent); await sleep(700);
  await p.fill("#psCorreo", "ana.prueba@fitopulso.test"); await p.fill("#psClave", "x"); await p.click("#psEntrar");
  await p.waitForFunction(() => document.querySelector('#predio option[value="pred_q"]'), null, { timeout: 9000 });
  const regs = () => p.evaluate(async () => (await window.__fp.allRegs()).sort((a, b) => a.creado.localeCompare(b.creado)));
  await p.addStyleTag({ content: "body.foto #franja, body.foto .bar, body.foto #guardarBar { visibility: hidden }" }); const foto = async (nom) => { await p.evaluate(() => document.body.classList.add("foto")); await p.locator("#ceConsultas").screenshot({ path: `${OUT}/${nom}.png` }); await p.evaluate(() => document.body.classList.remove("foto")); };
  const guardar = async () => { const k = (await regs()).length; await p.click("#guardarBar"); for (let i = 0; i < 100 && (await regs()).length === k; i++) await sleep(50); await p.waitForFunction(() => /Guardado y verificado/.test(document.getElementById("msg").textContent)); return (await regs()).pop(); };
  const abrir = async (id) => { await p.evaluate((i) => window.__fp.abrir(i), id); await p.waitForSelector("#dlg[open] #segTxt", { state: "attached" }); await p.evaluate(() => (document.getElementById("segBox").open = true)); };
  const anotar = async (tipo, t, x = {}) => { await sleep(1050); const k = (await p.$$("#segBox > .capa")).length; await p.selectOption("#segTipo", tipo); if (x.muestra) await p.selectOption("#segMuestra", x.muestra); if (x.para) await p.fill("#segPara", x.para); await p.fill("#segTxt", t); await p.click("#gSeg"); await p.waitForFunction((k) => document.querySelectorAll("#segBox > .capa").length === k + 1, k); await sleep(15); };
  const vincular = async (...textos) => { await p.click("#vinBox summary"); await p.waitForSelector("#gVin"); for (const t of textos) await p.locator("#vinIn label", { hasText: t }).first().click(); await p.click("#gVin"); await p.waitForFunction(() => /vinculado/.test(document.getElementById("dmsg").textContent)); };
  const zip = async (nom) => { const s = await p.evaluate(async () => { const { zip } = await window.__fp.crearPaquete(); let s = ""; for (const b of new Uint8Array(await zip.arrayBuffer())) s += String.fromCharCode(b); return btoa(s); }); const z = `${OUT}/${nom}.zip`; fs.writeFileSync(z, Buffer.from(s, "base64")); return z; };
  const ficha = async (l = "pred_q") => { await p.click('#ceTabs [data-t="ficha"]'); await p.waitForSelector("#ceLugares"); await p.click(`#ceLugares [data-l="${l}"]`); await sleep(900); await p.click('#cePaneles [data-panel="resumen"]'); await sleep(150); return (await p.$("#ceConsultas")) ? p.textContent("#ceConsultas") : ""; };
  const cerrar = () => p.click("#cerrar");

  console.log("--- Caso B: plantas delgadas y riego limitado");
  await p.selectOption("#predio", "varios"); await p.click('#alcance [data-at="lugares"], [data-at="lugares"]'); await p.click('[data-ap="pred_q"]'); for (const s of ["sq1", "sq2", "sq3"]) await p.click(`[data-as="${s}"]`);
  await p.click("#consulta"); await p.fill("#texto", MSJ_B); const rb = await guardar();
  ok(rb.original.texto === MSJ_B && rb.original.sha256_texto === crypto.createHash("sha256").update(MSJ_B).digest("hex"), "el mensaje original queda idéntico, con su huella");
  ok(rb.lecturas.length === 0, "el mensaje no genera labores ni diagnósticos automáticos");
  await p.selectOption("#predio", "pred_q"); let t = await ficha();
  ok(/Consultas abiertas \(1\)/.test(t) && /solo en este teléfono/.test(t) && /declarado, sin comprobar/.test(t), "la ficha muestra la consulta de inmediato, como «declarado, sin comprobar», antes de llegar a la base", t);
  ok(/Falta identificar: quién consulta/.test(t) && /S1, S2, S3/.test(t), "sin remitente avisa que falta; muestra los tres sectores", t);
  ok(!/Consultas abiertas \(1\)/.test(await ficha("sq15")) && /Consultas abiertas \(1\)/.test(await ficha("sq2")), "aparece en los sectores que corresponden (S2) y no en otro (S15)");
  { await ficha(); const ap = await p.textContent("#ceAplicado"), todo = await p.textContent("#cePanel");
    ok(/aplicado en parte: menos de la mitad de lo recomendado/.test(ap) && /no aplicado/.test(ap) && (ap.match(/declarado, sin comprobar/g) || []).length === 2 && !/hecho documentado/.test(ap), "la ficha muestra «Lo aplicado» aparte de lo recomendado, con la etiqueta «declarado, sin comprobar»", ap);
    ok(!/· ejecutada/.test(todo) && /aprobada el [^·]+· no aplicado \(declarado\)/.test(todo), "una recomendación aplicada en parte o no aplicada no figura como «ejecutada» en Decisiones vigentes", todo);
    psql(`insert into ng.hechos (id, org_id, lugar_id, tipo, naturaleza, hecho_en, autor, origen, datos, texto) select 'rec-14b', org_id, lugar_id, tipo, naturaleza, '2026-12-23', autor, origen, datos, 'Programa nuevo' from ng.hechos where id = 'rec-14'; insert into ng.vinculos (de, relacion, a_hecho, autor) values ('rec-14b', 'reemplaza', 'rec-14', 'u-ase')`);
    await ficha(); ok(/Programa nuevo[^]*?aprobada el [^·]+· sin programar · sin registro de aplicación/.test(await p.textContent("#cePanel")), "recomendado, aprobado, programado y aplicado se leen por separado", await p.textContent("#cePanel")); ok(/aplicado en parte/.test(await p.textContent("#ceAplicado")) && /reemplazada/.test(await p.textContent("#ceAplicado")), "si la recomendación se reemplaza, lo aplicado de la anterior se sigue viendo");
    await p.evaluate(() => { document.body.classList.add("foto"); document.querySelector("#ceAplicado details").open = true; }); await p.locator("#ceAplicado").screenshot({ path: `${OUT}/ficha_aplicado.png` }); await p.evaluate(() => document.body.classList.remove("foto"));
    psql("alter table ng.vinculos disable trigger all; alter table ng.hechos disable trigger all; delete from ng.vinculos where de = 'rec-14b'; delete from ng.hechos where id = 'rec-14b'; alter table ng.vinculos enable trigger all; alter table ng.hechos enable trigger all"); }
  await ficha(); await abrir(rb.id); await vincular("Programa de fertilización", "Aplicación al cuello", "potasio 53", "humedad en el cuello");
  await anotar("respuesta", "Gracias por avisar. ¿Cuántos riegos hizo esta semana?"); await anotar("mensaje", "Apliqué menos de la mitad del fertilizante.");
  await anotar("hipotesis", "Puede faltar potasio y nitrógeno; también exceso de sales."); await anotar("compromiso", "Medir la CE del gotero", { para: "2026-12-28" }); await cerrar();
  const z1 = await zip("b1"), c1 = cargar(z1); let [cb] = consultas("pred_q");
  ok(c1.r.casos === 1 && cb.caso === "caso:cap:" + rb.id && psql("select count(*) from ng.casos") === "1", "al cargarla, la consulta abre un caso", c1.r);
  ok(cb.texto === MSJ_B && cb.clase === "declarado, sin comprobar", "en la base el texto es el original y sigue siendo «declarado, sin comprobar»", cb);
  const cl = (x) => cb.historia.filter((h) => h.grupo === x).map((h) => h.clase).join();
  ok(cl("mensaje") === "declarado, sin comprobar" && cl("hipotesis") === "hipótesis sin validar" && cl("analisis") === "medición" && cl("visita") === "observación directa" && cl("recomendacion") === "decisión registrada,decisión registrada", "se distinguen lo declarado, la hipótesis, la medición, lo observado y la recomendación", cb.historia);
  ok(cb.historia.filter((h) => h.antecedente).length === 6 && cb.sugeridos.some((s) => /potasio 50/.test(s.texto)) && !cb.sugeridos.some((s) => /potasio 150|septiembre/.test(s.texto)), "4 antecedentes vinculados más lo que se sabe de su aplicación; sugiere el análisis de S2 y no el de S15 ni uno superado", cb.sugeridos);
  ok(cb.falta.join() === "responder,confirmar o descartar la hipótesis,cumplir un compromiso", "dice qué falta: responder el último mensaje, confirmar la hipótesis y cumplir el compromiso", cb.falta);
  const H = (id) => cb.historia.find((h) => h.id === id);
  ok(H("rec-14").aplicacion === "aplicada en parte, según lo declarado: menos de la mitad de lo recomendado" && H("rec-14").texto === "Programa de fertilización semanas 1 a 3" && H("eje-14").grupo === "ejecucion" && H("eje-14").clase === "declarado, sin comprobar", "lo recomendado y lo aplicado se ven por separado: la recomendación intacta, y la aplicación parcial como declarada", [H("rec-14"), H("eje-14")]);
  ok(H("rec-cuello").aplicacion === "no aplicada, según lo declarado" && H("no-cuello").grupo === "no_aplicado", "lo que no se aplicó figura como «no aplicado», sin borrar la recomendación", H("rec-cuello"));
  const local = await p.evaluate(async (id) => { const r = (await window.__fp.allRegs()).find((x) => x.id === id); return FPConsultas.deRegistro(r).falta; }, rb.id);
  ok(local.join() === cb.falta.join(), "el teléfono y la base calculan lo mismo que falta", local);
  ok(psql("select count(*) from ng.hechos where org_id='emp_f' and tipo in ('recomendacion','aprobacion','ejecucion','programacion')") === "3", "la carga no creó recomendaciones ni ejecuciones (siguen solo las que ya existían)");
  // aprobar un manejo basado en la consulta y en la hipótesis NO las convierte en comprobadas
  const hip = cb.historia.find((h) => h.grupo === "hipotesis").id;
  psql(`insert into ng.hechos (id, org_id, lugar_id, tipo, naturaleza, hecho_en, autor, origen, datos, texto) values ('rec-23','emp_f','pred_q','recomendacion','decision',now(),'u-ase','persona','{"clase":"nutricion"}','Riego día por medio con dosis ajustada (aprobada)'), ('apr-23','emp_f','pred_q','aprobacion','decision',now(),'u-ase','persona','{}','Aprobada');
    insert into ng.vinculos (de, relacion, a_hecho, a_caso, autor) values ('rec-23','en_caso',null,'${cb.caso}','u-ase'),('rec-23','reemplaza','rec-14',null,'u-ase'),('rec-23','se_basa_en','${cb.id}',null,'u-ase'),('rec-23','se_basa_en','${hip}',null,'u-ase'),('apr-23','valida','rec-23',null,'u-ase'),('apr-23','se_basa_en','${cb.id}',null,'u-ase'),('apr-23','se_basa_en','${hip}',null,'u-ase');`);
  [cb] = consultas("pred_q");
  ok(cb.clase === "declarado, sin comprobar" && cl("hipotesis") === "hipótesis sin validar", "aprobar una recomendación no convierte lo declarado en comprobado ni la hipótesis en diagnóstico", [cb.clase, cl("hipotesis")]);
  ok(cb.falta.includes("saber si se aplicó la recomendación"), "queda pendiente saber si se aplicó la recomendación aprobada", cb.falta);
  t = await ficha(); ok(/Recomendación aprobada/.test(t) && /Falta:/.test(t), "la ficha muestra la recomendación aprobada dentro de la consulta", t);
  await p.click("#ceConsultas details summary"); await foto("ficha_caso_b");

  console.log("--- Sin señal");
  await c.route("http://localhost:8092/**", (r) => r.abort()); await c.setOffline(false);
  t = await ficha(); ok(/Consultas abiertas \(1\)/.test(t) && /Recomendación aprobada/.test(t), "sin señal se ven las consultas ya consultadas, con su historia", t);
  await abrir(rb.id); await anotar("respuesta", "Quedamos en medir la CE."); await p.click("[data-cumplido]"); await p.waitForFunction(() => /Cumplido/.test(document.getElementById("segBox").textContent));
  await p.click("#vinBox summary"); await p.waitForSelector("#gVin"); ok(/potasio 50/.test(await p.textContent("#vinIn")), "sin señal también se puede vincular lo ya consultado"); await cerrar();
  t = await ficha(); ok(/2 anotación\(es\) solo en este teléfono/.test(t) && !/Falta:[^]*responder[^]*Historia/.test(t.slice(0, 700)), "lo anotado sin señal aparece y se marca «solo en este teléfono»", t);
  await c.unroute("http://localhost:8092/**");
  const z2 = await zip("b2"), c2 = cargar(z2); ok(c2.r.casos === 0 && c2.r.hechos === 2 && cargar(z2).r.hechos === 0, "la segunda carga agrega solo lo nuevo; repetirla agrega cero", c2.r);
  t = await ficha(); ok(!/solo en este teléfono/.test(t), "una vez cargado desaparece la marca y no se duplica nada", t);

  console.log("--- Caso A: poco calibre, análisis por sector, visita y resultado");
  await p.selectOption("#predio", "pred_q"); await p.click("#sectores [data-s='sq15']"); await p.fill("#texto", "Visita al sector 15: frutos medidos con pie de metro, 58 mm promedio"); const rv = await guardar();
  await p.click("#consulta"); await p.selectOption("#recCanal", "telefono"); await p.fill("#recDe", "Encargada ficticia"); await p.fill("#texto", MSJ_A); const ra = await guardar();
  await abrir(ra.id); await anotar("respuesta", "Sí, tomamos muestras esta semana."); await anotar("muestra", "Hoja nueva madura, 40 hojas", { muestra: "foliar" }); await anotar("muestra", "Suelo 0-20 cm, 15 submuestras", { muestra: "suelo" }); await vincular("58 mm"); await p.locator("#dlg").screenshot({ path: OUT + "/consulta_abierta.png" }); await cerrar();
  cargar(await zip("a1")); const A = () => consultas("sq15").find((x) => x.id.includes(ra.id)); let ca = A();
  ok(ca && ca.de === "Encargada ficticia" && ca.canal === "telefono" && ca.lugar === "S15" && ca.por_identificar.length === 0, "queda con quién consulta, canal, predio y sector", ca);
  ok(ca.historia.some((h) => h.id.startsWith("cap:" + rv.id) && h.grupo === "visita"), "la visita con medición del teléfono queda vinculada a la consulta", ca.historia);
  ok(ca.falta.join() === "recibir el resultado de la muestra", "falta el resultado de las muestras", ca.falta);
  const inf = (id, tipo, nat, datos, texto) => psql(`insert into ng.hechos (id, org_id, lugar_id, tipo, naturaleza, hecho_en, autor, origen, datos, texto) values ('${id}','emp_f','sq15','${tipo}','${nat}',now(),'u-ase','persona','${JSON.stringify(datos)}','${texto}')`), v = (de, r, a) => psql(`insert into ng.vinculos (de, relacion, ${a.startsWith("caso:") ? "a_caso" : "a_hecho"}, autor) values ('${de}','${r}','${a}','u-ase')`);
  inf("fol-15", "analisis", "original", { clase: "foliar" }, "Foliar S15: calcio bajo"); v("fol-15", "en_caso", ca.caso); ca = A();
  ok(ca.falta.join() === "recibir el resultado de la muestra", "llegó el foliar pero sigue esperando el de suelo", ca.falta);
  inf("sue-15", "analisis", "original", { clase: "suelo" }, "Suelo S15 en rango"); v("sue-15", "en_caso", ca.caso); ca = A(); ok(!ca.falta.includes("recibir el resultado de la muestra"), "con ambos resultados deja de faltar", ca.falta);
  await ficha("sq15"); await abrir(ra.id); await anotar("comprobado", "Medí el calibre en la visita: 58 mm"); await anotar("diagnostico", "Carga alta de frutos por racimo"); await cerrar(); cargar(await zip("a2")); ca = A();
  ok(ca.clase === "declarado y comprobado por el asesor" && ca.historia.find((h) => h.grupo === "diagnostico").clase === "diagnóstico validado por el asesor", "comprobar expresamente cambia la etiqueta; el diagnóstico es del asesor", ca);
  inf("rec-a", "recomendacion", "decision", {}, "Ralear a 4 frutos (aprobada)"); v("rec-a", "en_caso", ca.caso); ok(A().falta.join() === "saber si se aplicó la recomendación", "recomendación aprobada sin aplicación registrada", A().falta);
  inf("eje-a", "ejecucion", "original", { afirmacion: "declarada", declarado_por: "encargado" }, "2 hecho"); v("eje-a", "ejecuta", "rec-a"); ca = A();
  ok(ca.historia.find((h) => h.grupo === "ejecucion").clase === "declarado, sin comprobar" && ca.falta.join() === "evaluar el resultado", "la aplicación informada por el encargado entra a la historia como declarada; falta evaluar", ca.falta);
  await abrir(ra.id); await anotar("resultado", "Calibre 63 mm a los 20 días"); await cerrar(); cargar(await zip("a3")); ca = A();
  ok(!ca.abierta && !consultas("sq15", "u-ase", false).some((x) => x.id === ca.id), "con el resultado se cierra y sale de «abiertas»");
  t = await ficha("sq15"); ok(/Consultas cerradas \(1\)/.test(t), "la ficha la conserva en «Consultas cerradas»", t);
  const grupos = new Set(ca.historia.map((h) => h.grupo)); ok(["respuesta", "muestra", "analisis", "visita", "diagnostico", "recomendacion", "ejecucion", "resultado"].every((g) => grupos.has(g)), "solicitud, respuesta, muestras, análisis, visita, diagnóstico, recomendación, aplicación y resultado están en la misma historia", [...grupos]);
  await p.click("#ceConsultas details summary"); await sleep(100); await p.locator("#ceConsultas details details summary").first().click(); await foto("ficha_caso_a");
  await abrir(ra.id); await anotar("mensaje", "Volvió a bajar el calibre."); await cerrar(); cargar(await zip("a4")); ok(A().abierta && A().falta[0] === "responder", "un mensaje nuevo vuelve a abrir la consulta");

  await p.fill("#texto", ""); await p.selectOption("#predio", "varios"); await p.click("#consulta"); await p.fill("#texto", "Consulta sin predio claro"); const rs = await guardar(); const k0 = psql("select count(*) from ng.hechos"); cargar(await zip("sp")); ok(psql("select count(*) from ng.hechos") === k0 && rs.alcances[0].tipo === "sin_asignar", "si no se sabe el predio, queda sin asignar en el teléfono y no entra a ninguna ficha");
  console.log("--- Permisos, originales y compatibilidad");
  const pro = consultas("pred_q", "u-pro"); ok(pro.length === 2 && pro.every((x) => !x.falta.length && !x.sugeridos.length) && !JSON.stringify(pro).includes("exceso de sales"), "el productor no ve la hipótesis sin validar, ni lo que falta, ni las sugerencias", pro);
  ok(JSON.stringify(consultas("pred_q", "u-nadie")) === "[]" && JSON.stringify(consultas("pd-x", "u-ase")) === "[]", "otra organización ve cero");
  let paso = ""; try { psql(`select * from ng.incorporar_paquete('{"formato":"fitopulso_ng_paquete_v1","hechos":[],"vinculos":[{"de":"h-x","relacion":"en_caso","a_caso":"${cb.caso}","autor":"u-ase"}]}'::jsonb, repeat('a',64), 'x', 'x', 'x')`); paso = "entró"; } catch (e) { paso = String(e.stderr); } ok(/otra organización/.test(paso), "la puerta rechaza vincular un registro de otra organización", paso);
  const fin = await regs(); ok(JSON.stringify(fin.find((r) => r.id === rb.id).original) === JSON.stringify(rb.original) && JSON.stringify(fin.find((r) => r.id === ra.id).original) === JSON.stringify(ra.original), "después de todo, los mensajes originales siguen intactos en el teléfono");
  const p2 = await (await b.newContext({ locale: "es-CL" })).newPage(); await p2.goto("http://localhost:8090/"); await p2.waitForFunction(() => window.__fp && document.getElementById("resumen").textContent); await p2.setInputFiles("#fImport", await zip("final")); await p2.waitForFunction(() => /Recuperación verificada|No se pudo/.test(document.getElementById("respMsg").textContent));
  const rec = await p2.evaluate(async (i) => (await window.__fp.allRegs()).find((r) => r.id === i), ra.id); ok(rec && JSON.stringify(rec.seguimientos) === JSON.stringify(fin.find((r) => r.id === ra.id).seguimientos), "en otro equipo, el respaldo recupera la consulta con toda su historia");
  ok(errores.length === 0, "sin errores en la página", errores);
  await b.close(); console.log(`\n${n - f}/${n} comprobaciones`); process.exit(f ? 1 : 0);
})().catch((e) => { console.error("ERROR", e.message.slice(0, 900), (e.stderr || "").toString().slice(0, 900)); process.exit(1); });
