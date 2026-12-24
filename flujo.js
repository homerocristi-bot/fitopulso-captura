/* NG-CON-2 · Flujo simplificado de consultas: reconocer quién escribe y de qué predio, unir la contestación a su consulta,
   reunir antecedentes y señalar datos para mirar. Todo con reglas fijas y sin red propia: nada se interpreta ni se decide aquí.
   - Solo usa contactos que el asesor ya confirmó en un registro de este teléfono. Ante la duda no adivina: pregunta una vez.
   - Un dato para mirar NO es un diagnóstico ni una tarea: no se guarda, no suma pendientes y siempre dice de dónde sale. */
window.FPFlujo = (function () {
  const norm = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
  const DIA = 86400000, dias = (a, b) => Math.floor((new Date(b) - new Date(a)) / DIA);
  const ultima = (l) => (l && l.length ? l[l.length - 1] : null);
  const corta = (s, n = 110) => { const x = String(s || "").replace(/\s+/g, " ").trim(); return x.length > n ? x.slice(0, n - 1) + "…" : x; };
  const dm = (f) => { const m = String(f || "").match(/^(\d{4})-(\d\d)-(\d\d)/); return m ? `${m[3]}-${m[2]}-${m[1]}` : ""; };

  /* ---------- el texto compartido ----------
     WhatsApp copia varios mensajes con «[hora, fecha] Nombre: …» (o fecha primero, a veces sin año). Un mensaje solo viene sin nombre.
     El P30 del director los copia como «[22-12 08:33] Nombre: …»: con guion, sin coma y sin año. */
  const RE_HORA = /^\[(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap])?\.?\s*(?:m\.?)?(?:,\s*|\s+)(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?\]\s*([^:]+?):\s?(.*)$/i;
  const RE_FECHA = /^\[(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?(?:,\s*|\s+)(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap])?\.?\s*(?:m\.?)?\]\s*([^:]+?):\s?(.*)$/i;
  function leer(texto, leerChat, ahora = new Date()) {
    const out = []; let sinCabecera = false;
    for (const l0 of String(texto || "").replace(/\r/g, "").split("\n")) {
      const l = l0.replace(/[\u200e\u200f\u202a-\u202e]/g, ""), a = l.match(RE_HORA), b = !a && l.match(RE_FECHA);
      if (!a && !b) { if (out.length) out[out.length - 1].texto += "\n" + l; else if (l.trim()) sinCabecera = true; continue; }
      let [h, mi, ap, d, mo, y, autor, t] = a ? a.slice(1) : [b[4], b[5], b[6], b[1], b[2], b[3], b[7], b[8]];
      h = +h; if (/p/i.test(ap || "") && h < 12) h += 12; if (/a/i.test(ap || "") && h === 12) h = 0;
      let anio = y ? (+y < 100 ? 2000 + +y : +y) : ahora.getFullYear();
      if (!y && new Date(anio, mo - 1, d) > new Date(+ahora + DIA)) anio--; // sin año: la fecha pasada más cercana
      const f = new Date(anio, mo - 1, d, h, +mi); out.push({ en: isNaN(f) ? null : f.toISOString(), autor: autor.trim(), texto: t });
    }
    const msgs = out.length && !sinCabecera ? out : leerChat ? leerChat(String(texto || "")) : [];
    if (!msgs.length || (out.length && sinCabecera)) return { mensajes: [], autores: [], limpio: String(texto || "").trim() };
    msgs.forEach((m) => (m.texto = m.texto.trim()));
    return { mensajes: msgs.map(({ en, autor, texto: t }) => ({ en, autor, texto: t })), autores: [...new Set(msgs.map((m) => m.autor))], limpio: msgs.map((m) => m.texto).filter(Boolean).join("\n") };
  }

  /* ---------- contactos: salen de los registros confirmados, no hay otra lista que mantener ---------- */
  const contactoDe = (r) => { const c = ultima(r.contactos); return c || (r.original.recibido && r.original.recibido.de ? { nombre: r.original.recibido.de, rol: "" } : null); };
  const continuaDe = (r) => { const c = ultima(r.continuidad); return c ? c.de : null; };
  function lugaresConfirmados(r) {
    const a = ultima(r.alcances);
    if (a) return a.automatico || a.tipo !== "lugares" || (a.por_confirmar || []).length ? [] : a.lugares.map((l) => l.id);
    return r.predio && r.predio.id && !["otro", "varios"].includes(r.predio.id) ? [r.predio.id] : [];
  }
  function contactos(regs) {
    const m = new Map();
    for (const r of regs.filter((x) => x.original.recibido).sort((a, b) => a.creado.localeCompare(b.creado))) {
      const c = contactoDe(r); if (!c || !c.nombre) continue; const ps = lugaresConfirmados(r); if (!ps.length) continue;
      const k = norm(c.nombre), x = m.get(k) || m.set(k, { nombre: c.nombre, rol: "", predios: [] }).get(k);
      if (c.rol) x.rol = c.rol; for (const p of ps) if (!x.predios.includes(p)) x.predios.push(p);
    }
    return m;
  }

  /* ---------- predio y sectores nombrados en el mensaje: solo si existen en la ficha ---------- */
  const COMUN = new Set(["predio", "parcela", "campo", "sector", "norte", "sur", "este", "oeste", "santa", "agricola", "ficticio", "sintetico", "invernadero"]);
  function predioNombrado(texto, predios) {
    const t = " " + norm(texto).replace(/[^a-z0-9ñ ]/g, " ") + " ";
    const s = predios.filter((p) => norm(p.nombre).replace(/[^a-z0-9ñ ]/g, " ").split(" ").some((w) => w.length > 3 && !COMUN.has(w) && t.includes(" " + w + " ")));
    return s.length === 1 ? s[0] : null;
  }
  function sectoresNombrados(texto, predio) {
    const t = norm(texto), cod = predio.sectores.map((s) => { const m = norm(s.n).match(/^([a-z]*)[^a-z0-9]*(\d+)$/); return m ? { s, pre: m[1], n: +m[2] } : null; }).filter(Boolean), hallados = [];
    const uno = (pre, n) => { const c = cod.filter((x) => x.n === n && (!pre || x.pre === pre || (pre === "s" && x.pre === "sector"))); return c.length === 1 ? c[0].s : null; };
    const pres = [...new Set(cod.map((x) => x.pre).filter((x) => x && x !== "sector"))].join("|");
    const lista = (pre, txt) => { // «1, 2 y 3» o «1 a 3»
      const partes = txt.split(/\s*(?:,|\by\b|\be\b)\s*/).filter(Boolean);
      for (const p of partes) { const m = p.match(/^(?:[a-z]+\.?\s?)?(\d{1,2})(?:\s*(?:a|al|-)\s*(?:[a-z]+\.?\s?)?(\d{1,2}))?$/); if (!m) return; for (let i = +m[1]; i <= +(m[2] || m[1]) && i < +m[1] + 40; i++) hallados.push(uno(pre, i)); }
    };
    const NUM = "\\d{1,2}(?![\\d.,]*\\d|\\s*(?:mm|cm|kg|ppm|litros|l\\b|minutos|min\\b|dias|ha\\b|%))";
    for (const m of t.matchAll(new RegExp(`\\bsector(?:es)?\\s+((?:${pres ? `(?:${pres})?\\s?` : ""}${NUM})(?:\\s*(?:,|y|e|al?|-)\\s*(?:${pres ? `(?:${pres})?\\s?` : ""}${NUM}))*)`, "g"))) lista("", m[1]);
    if (pres) for (const m of t.matchAll(new RegExp(`\\b(${pres})\\s?(${NUM}(?:\\s*(?:,|y|e|al?|-)\\s*(?:${pres})?\\s?${NUM})*)`, "g"))) lista(m[1], m[2]);
    return hallados.length && hallados.every(Boolean) ? [...new Set(hallados)].map((s) => ({ id: s.id, n: s.n })) : []; // si uno no existe, no se adivina ninguno
  }

  /* Reconoce contacto, predio y sector. `falta` dice qué hay que preguntar; nunca se completa con una suposición. */
  function reconocer(texto, regs, predios, leerChat) {
    const x = leer(texto, leerChat), cs = contactos(regs), conocidos = x.autores.filter((a) => cs.has(norm(a)));
    const nombre = conocidos.length === 1 ? conocidos[0] : x.autores.length === 1 ? x.autores[0] : "", c = nombre ? cs.get(norm(nombre)) : null;
    const suyos = c ? c.predios.map((i) => predios.find((p) => p.id === i)).filter(Boolean) : [], dicho = predioNombrado(x.limpio, predios);
    let predio = null, por = "";
    if (c && dicho && suyos.includes(dicho)) { predio = dicho; por = "lo nombra el mensaje y es de ese contacto"; }
    else if (c && !dicho && suyos.length === 1 && c.predios.length === 1) { predio = suyos[0]; por = "único predio confirmado de ese contacto"; }
    const sectores = predio ? sectoresNombrados(x.limpio, predio) : [];
    return { ...x, nombre, rol: c ? c.rol : "", conocido: !!c, predio, sectores, por, posibles: suyos, dicho, falta: [!nombre && "contacto", !predio && "predio"].filter(Boolean) };
  }

  /* ---------- temas, solo para encontrar lo parecido ---------- */
  const TEMAS = { calibre: /calibre|tamano del? (?:fruto|tomate)|fruta chica|tomates? chicos?/, "planta delgada": /delgad|debil|flac[ao]/, riego: /\brieg|\bregar|\bregu|satura|mucha agua|exceso de agua|humedad|seco|sequia/, "hojas amarillas": /amarill|clorosis/,
    nutrición: /fertiliz|nutri|potasio|nitrogeno|calcio|abono/, polilla: /polilla|tuta/, "mosca blanca": /mosca|mosquita/, trips: /\btrips/, "hongos": /botri|botry|oidio|tizon|mildiu|hongo/, cosecha: /cosech/, cuaja: /cuaj|polin|flor/, sales: /\bsal(?:es|ino|inidad)\b|conductividad|\bce\b|boro/ };
  const temasDe = (t) => { const n = norm(t); return Object.keys(TEMAS).filter((k) => TEMAS[k].test(n)); };

  /* ¿Es la continuación de una consulta? Mismo contacto, mismo predio y movimiento en 30 días. */
  function candidatas(r, regs, deRegistro, ahora = new Date().toISOString()) {
    const c = contactoDe(r), ps = deRegistro(r).predios; if (!c || ps.length !== 1 || ps[0] === "varios") return [];
    const k = norm(c.nombre);
    return regs.filter((x) => x.id !== r.id && x.original.recibido && !continuaDe(x) && x.creado <= r.creado && contactoDe(x) && norm(contactoDe(x).nombre) === k).map((x) => ({ x, d: deRegistro(x) }))
      .filter(({ d }) => d.abierta && d.predios.length === 1 && d.predios[0] === ps[0] && dias([d.en, ...d.historia.filter((h) => !h.antecedente).map((h) => h.en)].sort().pop(), ahora) <= 30);
  }
  /* Se une sola únicamente si hay UNA que trate lo mismo, contando lo que el asesor preguntó en su respuesta. Un tema nuevo no se cuelga de
     una consulta ya respondida que no lo trataba. Si no es claro, queda aparte y se puede unir con un toque. */
  const APLICA = /\baplica|\baplico|\baplique/;
  const temasHilo = (t) => [...temasDe(t), ...(APLICA.test(norm(t)) ? ["lo aplicado"] : [])];
  function madre(r, regs, deRegistro, ahora) {
    const mios = temasHilo(leer(r.original.texto).limpio);
    const cand = candidatas(r, regs, deRegistro, ahora).filter(({ x, d }) => { const s = temasHilo([x.original.texto, ...d.historia.filter((h) => h.grupo === "mensaje" || h.grupo === "respuesta").map((h) => h.texto)].join(" ")); return !mios.length || (s.length ? mios.some((m) => s.includes(m)) : d.falta.includes("responder")); });
    return cand.length === 1 ? cand[0].x : null;
  }

  /* El mismo texto y los mismos archivos ya guardados. Un «ok» o «gracias» suelto puede repetirse de verdad: ese no cuenta. */
  function repetida(sha, texto, shas, regs, ahora = Date.now()) {
    const conFecha = leer(texto).mensajes.length > 0; const plano = (t) => String(t || "").replace(/\r\n?/g, "\n").trim(); // compartir y pegar difieren solo en los saltos de línea
    return regs.find((r) => r.original.recibido && (r.original.sha256_texto === sha || plano(r.original.texto) === plano(texto)) && shas.every((s) => r.original.archivos.some((a) => a.sha256 === s))
      && (shas.length || conFecha || (texto.trim().length >= 15 && ahora - new Date(r.creado) < 7 * DIA))) || null;
  }

  /* ---------- antecedentes y datos para mirar ---------- */
  const PAR = { k: "Potasio", no3: "Nitrato", nh4: "Amonio", ca: "Calcio", mg: "Magnesio", p: "Fósforo", ce: "Conductividad", ph: "pH", na: "Sodio", cl: "Cloruro", b: "Boro", fe: "Hierro", mn: "Manganeso", zn: "Zinc", brix: "Brix" };
  const CLASES = { suelo: "suelo", foliar: "foliar", savia_ecp: "savia (pecíolo)", savia_lam: "savia (lámina)", agua: "agua", solucion: "solución" };
  const num = (v) => Number(v).toLocaleString("es-CL", { maximumFractionDigits: 2 });
  /* d = { linea, aplicaciones, analisis }: lo que entregan app_linea, app_aplicaciones y app_analisis del predio (o lo último consultado, sin señal). */
  function reunir(d, c) {
    const predio = c.predios[0], sec = c.sector_ids || [], deAqui = (l) => !sec.length || sec.includes(l) || l === predio;
    const linea = (d.linea || []).filter((x) => !x.corregido && deAqui(x.lugar_id) && !x.id.startsWith("cap:" + c.registro)), antes = linea.filter((x) => String(x.fecha) <= String(c.en));
    const ap = d.aplicaciones || [], ante = [], mirar = [], usado = new Set();
    const sumar = (x, grupo) => { if (!x || usado.has(x.id)) return; usado.add(x.id); ante.push({ id: x.id, en: x.fecha, grupo, clase: x.clase_informacion, lugar: x.lugar, texto: corta(x.texto, 200) }); };
    // última recomendación aprobada y qué se sabe de su aplicación: lo primero que conviene saber
    const recs = antes.filter((x) => x.tipo === "recomendacion" && x.clase_informacion === "decisión registrada" && dias(x.fecha, c.en) <= 60), dia = recs.length ? String(recs[0].fecha).slice(0, 10) : "", ult = recs.filter((x) => String(x.fecha).slice(0, 10) === dia);
    ult.slice(0, 4).forEach((x) => sumar(x, "recomendacion"));
    const sinSaber = ult.filter((x) => !ap.some((a) => a.de.some((r) => r.id === x.id)));
    for (const a of ap.filter((x) => dias(x.en, c.en) <= 60).slice(0, 3)) {
      const l = (d.linea || []).find((x) => x.id === a.id); if (l) sumar(l, a.estado === "no aplicado" ? "no_aplicado" : "ejecucion");
      if (a.estado !== "aplicado") mirar.push({ tipo: "problema", clase: a.clase, fuentes: [a.id], texto: `De lo recomendado${a.de[0] ? ` el ${dm(a.de[0].en)}` : ""}: ${a.estado}${a.cantidad ? " (" + a.cantidad + ")" : ""}. ${corta(a.texto, 120)}` });
    }
    // lo que ya contestó sobre lo aplicado se muestra como dicho por esa persona: no se convierte en una aplicación registrada
    const dicho = sinSaber.length ? c.historia.filter((h) => h.grupo === "mensaje" && APLICA.test(norm(h.texto))).pop() : null;
    if (dicho) mirar.push({ tipo: "problema", clase: "declarado, sin comprobar", fuentes: sinSaber.map((x) => x.id), texto: `Sobre lo recomendado el ${dm(dia)} (${corta(sinSaber[0].texto, 60)}), contestó: «${corta(dicho.texto, 120)}»` });
    else if (sinSaber.length) mirar.push({ tipo: "problema", clase: "sin registro", fuentes: sinSaber.map((x) => x.id), texto: `No consta qué se aplicó de ${sinSaber.length === 1 ? "la recomendación" : `las ${sinSaber.length} recomendaciones`} del ${dm(dia)}: ${corta(sinSaber[0].texto, 90)}` });
    // análisis: los últimos de cada clase y sector, y cuánto cambiaron. No hay rangos en la base: no se dice «bajo» ni «alto»
    const an = ((d.analisis && d.analisis.analisis) || []).filter((a) => deAqui(a.lugar_id)), nom = Object.fromEntries(((d.analisis && d.analisis.lugares) || []).map((l) => [l.id, l.codigo || l.nombre || ""])), grupos = {};
    for (const a of an) { const k = (a.datos || {}).clase + "|" + a.lugar_id; (grupos[k] = grupos[k] || []).push({ ...a, fecha: a.fecha || String(a.hecho_en).slice(0, 10) }); }
    const cambios = [];
    for (const [k, l] of Object.entries(grupos)) {
      l.sort((a, b) => b.fecha.localeCompare(a.fecha)); const [clase, lug] = k.split("|"), [u, v] = l;
      if (dias(u.fecha, c.en) <= 120) sumar(linea.find((x) => x.id === u.id), "analisis");
      if (!v || v.fecha === u.fecha || dias(v.fecha, u.fecha) > 180) continue; const dud = new Set([...((u.dudoso || {}).parametros || []), ...((v.dudoso || {}).parametros || [])].map(norm));
      for (const [p, x] of Object.entries((u.datos || {}).parametros || {})) {
        const y = (v.datos.parametros || {})[p]; if (dud.has(norm(p)) || norm(p) === "ph" || !x || !y || typeof x.valor !== "number" || typeof y.valor !== "number" || !(y.valor > 0) || (x.unidad || "") !== (y.unidad || "")) continue;
        const f = (x.valor - y.valor) / y.valor; if (Math.abs(f) >= 0.25) cambios.push({ f, tipo: "problema", clase: "medición", fuentes: [v.id, u.id], texto: `${PAR[norm(p)] || p} en ${CLASES[clase] || clase}, ${nom[lug]}: ${num(y.valor)} → ${num(x.valor)} ${x.unidad || ""} (${f > 0 ? "+" : "−"}${Math.round(Math.abs(f) * 100)} %) entre ${dm(v.fecha)} y ${dm(u.fecha)}` });
      }
    }
    mirar.push(...cambios.sort((a, b) => Math.abs(b.f) - Math.abs(a.f)).slice(0, 3).map(({ f, ...x }) => x));
    for (const a of an.filter((a) => (a.fecha || "") > String(c.en).slice(0, 10)).slice(0, 2)) mirar.push({ tipo: "oportunidad", clase: "medición", fuentes: [a.id], texto: `Llegó un análisis de ${CLASES[a.datos.clase] || a.datos.clase} de ${nom[a.lugar_id]} (${dm(a.fecha)}) después de esta consulta` });
    // lo mismo dicho antes en este lugar
    const texto = [c.texto, ...c.historia.filter((h) => h.grupo === "mensaje").map((h) => h.texto)].join("\n"), tem = temasDe(texto);
    const igual = antes.filter((x) => ["observacion", "interpretacion"].includes(x.tipo) && dias(x.fecha, c.en) >= 1 && temasDe(x.texto).some((k) => tem.includes(k)));
    if (igual.length) { mirar.push({ tipo: "problema", clase: igual[0].clase_informacion, fuentes: igual.slice(0, 5).map((x) => x.id), texto: `Ya se había anotado algo sobre ${temasDe(igual[0].texto).filter((k) => tem.includes(k)).join(" y ")} ${igual.length === 1 ? "una vez" : igual.length + " veces"}; la última, el ${dm(igual[0].fecha)}: ${corta(igual[0].texto, 100)}` }); igual.slice(0, 2).forEach((x) => sumar(x, "visita")); }
    sumar(antes.find((x) => x.tipo === "observacion" && /^observación directa|^hecho/.test(x.clase_informacion)), "visita");
    // oportunidad: análisis pedidos o que faltan para entender el tema
    if (d.analisis) {
      const n = norm(texto), pide = ["suelo", "foliar", "savia", "agua"].filter((k) => /analisis|muestra/.test(n) && n.includes(k)), clases = pide.length ? pide : tem.some((k) => ["calibre", "planta delgada", "hojas amarillas", "nutrición", "sales"].includes(k)) ? ["suelo", "foliar"] : [];
      const lineas = clases.map((k) => { const u = an.filter((a) => String(a.datos.clase).startsWith(k) && a.fecha <= String(c.en).slice(0, 10)).map((a) => a.fecha).sort().pop(); return !u ? `${k}: no hay` : dias(u, c.en) > 60 || pide.length ? `${k}: el último es del ${dm(u)} (${dias(u, c.en)} días)` : ""; }).filter(Boolean);
      if (lineas.length) mirar.push({ tipo: "oportunidad", clase: "según lo registrado", fuentes: [], texto: `${pide.length ? "Pide análisis" : "Análisis que podrían ayudar"}. De ${sec.length ? "estos sectores" : "este predio"} hay registrado: ${lineas.join("; ")}` });
    }
    const pregunta = sinSaber.length && !dicho ? `Antes de indicarte algo: de lo que recomendé el ${dm(dia)}, ¿qué alcanzaste a aplicar, cuánto y en qué sectores?` : "";
    return { antecedentes: ante.sort((a, b) => String(b.en).localeCompare(String(a.en))).slice(0, 12), mirar: mirar.slice(0, 7), pregunta };
  }
  return { norm, leer, contactoDe, continuaDe, contactos, reconocer, predioNombrado, sectoresNombrados, temasDe, candidatas, madre, repetida, reunir };
})();
