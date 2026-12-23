/* NG-CON-1 · Consultas de agricultores y encargados: tipos de anotación, qué falta y cómo se muestran.
   La ficha las lee de la base (public.app_consultas) y les suma lo que todavía está solo en este teléfono.
   Aquí no se decide nada agronómico: solo se ordena lo registrado y se dice qué clase de información es cada dato. */
window.FPConsultas = (function () {
  const esc = (x) => String(x ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fecha = (s) => { if (!s) return ""; const d = new Date(/^\d{4}-\d\d-\d\d$/.test(s) ? s + "T12:00:00" : s); return isNaN(d) ? s : d.toLocaleDateString("es-CL", { day: "2-digit", month: "short", timeZone: "America/Santiago" }); };
  const TIPOS = [
    ["Conversación", [["respuesta", "Respuesta que di"], ["mensaje", "Nuevo mensaje de quien consulta"]]],
    ["Mi trabajo", [["hipotesis", "Hipótesis (sin confirmar)"], ["muestra", "Muestra tomada"], ["comprobado", "Comprobé lo que dijo: es así"], ["descartado", "Comprobé lo que dijo: no es así"],
      ["diagnostico", "Diagnóstico confirmado por mí"], ["recomendacion", "Recomendación (sin aprobar)"], ["compromiso", "Compromiso pendiente"], ["seguimiento", "Otra nota"]]],
    ["Cierre", [["resultado", "Resultado: cerrar la consulta"]]]];
  const MUESTRAS = [["foliar", "Foliar"], ["suelo", "Suelo"], ["savia", "Savia"], ["agua", "Agua"], ["otra", "Otra"]];
  const NOMBRE = Object.fromEntries([...TIPOS.flatMap((g) => g[1]), ["cumplido", "Compromiso cumplido"], ["vinculo", "Antecedentes vinculados"]]);
  const CLASE_DE = { mensaje: "declarado, sin comprobar", hipotesis: "hipótesis sin validar", diagnostico: "diagnóstico validado por el asesor", recomendacion: "interpretación o propuesta sin validar", comprobado: "decisión registrada", descartado: "decisión registrada", resultado: "decisión registrada" };
  const GRUPO_DE = { recomendacion: "propuesta", comprobado: "comprobacion", descartado: "comprobacion", seguimiento: "nota" };
  const GRUPOS = { mensaje: "Mensaje", adjunto: "Foto o audio recibido", respuesta: "Respuesta", hipotesis: "Hipótesis", diagnostico: "Diagnóstico", propuesta: "Recomendación propuesta", recomendacion: "Recomendación aprobada", ejecucion: "Aplicado", no_aplicado: "No aplicado", resultado: "Resultado",
    analisis: "Análisis", medicion: "Medición", muestra: "Muestra", visita: "Visita", comprobacion: "Comprobación", aprobacion: "Aprobación", compromiso: "Compromiso", cumplido: "Compromiso cumplido", nota: "Nota" };
  const t = (x) => Math.floor(new Date(x) / 1000); // la base guarda las anotaciones al segundo

  /* Lo que falta, con las mismas reglas que la base (public.app_consultas). */
  function falta(c) {
    const h = c.historia.filter((x) => x.vigente !== false), hay = (g, f = () => true) => h.some((x) => x.grupo === g && f(x)), max = (g, f = () => true) => Math.max(-Infinity, ...h.filter((x) => x.grupo === g && f(x)).map((x) => t(x.en)));
    const msj = Math.max(t(c.en), max("mensaje")), cierre = max("resultado", (x) => x.cierra); c.abierta = cierre === -Infinity || msj > cierre; c.tranquila = false;
    if (!c.abierta) return [];
    const f = [max("respuesta") < msj && "responder", hay("hipotesis", (x) => !x.resuelto) && "confirmar o descartar la hipótesis",
      hay("propuesta", (x) => max("recomendacion") < t(x.en)) && "aprobar o descartar la recomendación propuesta", hay("muestra", (x) => !x.resuelto) && "recibir el resultado de la muestra",
      hay("compromiso", (x) => !x.resuelto) && "cumplir un compromiso", hay("recomendacion", (x) => !x.antecedente && !x.resuelto) && "saber si se aplicó la recomendación",
      hay("ejecucion", (x) => !x.antecedente && max("resultado") < t(x.en)) && "evaluar el resultado"].filter(Boolean);
    c.tranquila = !f.length; // respondida y sin nada pendiente: se ordena sola aparte; un mensaje nuevo la devuelve a las abiertas
    return f.length ? f : ["evaluar y cerrar"];
  }

  /* Contestaciones unidas a su consulta (r.continuidad): cada una sigue siendo su propio registro, con su original intacto. */
  let hijos = new Map();
  function indexar(regs) { hijos = new Map(); for (const r of regs) { const m = r.original.recibido && FPFlujo.continuaDe(r); if (m) hijos.set(m, [...(hijos.get(m) || []), r]); } }
  const textoDe = (r) => FPFlujo.leer(r.original.texto).limpio || (r.original.archivos.length ? "(foto o audio sin texto)" : "");

  /* Un registro del teléfono, con la misma forma que entrega la base. */
  function deRegistro(r) {
    const a = r.alcances && r.alcances.length ? r.alcances[r.alcances.length - 1] : null;
    // sin clasificación, los lugares son los de cada audio, foto o nota (r.predio es solo lo elegido al guardar)
    const rec = !a && window.__fp && window.__fp.lugaresDe ? window.__fp.lugaresDe(r).map((g) => ({ id: g.id, nombre: g.nombre, sectores: [...g.sectores].map(([id, n]) => ({ id, n })) })) : [];
    const lug = a ? (a.tipo === "lugares" ? a.lugares : []) : rec.length ? rec : [{ id: r.predio.id, nombre: r.predio.nombre, sectores: r.sector && !["predio", "todo", ""].includes(r.sector.id) ? [r.sector] : [] }];
    const seg = r.seguimientos || [], sectores = lug.flatMap((l) => l.sectores || []);
    const historia = seg.filter((s) => s.tipo !== "vinculo").map((s) => ({ id: s.creado, en: s.creado, tipo: s.tipo, grupo: GRUPO_DE[s.tipo] || s.tipo, clase: CLASE_DE[s.tipo] || "anotación del asesor", texto: s.texto, local: true, cierra: s.tipo === "resultado", para: s.para, muestra: s.muestra,
      resuelto: s.tipo === "compromiso" ? seg.some((x) => x.tipo === "cumplido" && x.de === s.creado) : s.tipo === "hipotesis" ? seg.some((x) => x.tipo === "diagnostico" && x.creado >= s.creado) : false }));
    for (const x of hijos.get(r.id) || []) historia.push({ id: "cap:" + x.id, en: x.creado, tipo: "mensaje", grupo: "mensaje", clase: "declarado, sin comprobar", texto: textoDe(x) + (x.original.archivos.length ? ` · ${x.original.archivos.length} archivo(s)` : ""), local: true, hijo: x.id, resuelto: false });
    const quien = FPFlujo.contactoDe(r), escritos = ((r.original.recibido || {}).mensajes || []).map((m) => m.en).filter(Boolean);
    for (const s of seg) for (const v of s.vinculos || []) historia.push({ grupo: v.grupo || "nota", clase: v.clase || "", texto: v.texto, en: v.en, id: v.id, lugar: v.lugar, local: true, vinculado: true, antecedente: t(v.en) < t(r.creado), resuelto: v.grupo === "recomendacion" ? !!v.resuelto : undefined });
    return armar({ id: "cap:" + r.id, registro: r.id, en: r.creado, canal: r.original.recibido.canal, de: quien ? quien.nombre + (quien.rol ? ` (${quien.rol.toLowerCase()})` : "") : null, escrito: escritos[0] || null, texto: r.original.texto, archivos: r.original.archivos.length, clase: clasePropia(seg),
      lugar: lug.map((l) => l.nombre).join(" + "), sectores: sectores.map((s) => s.n), por_identificar: [!quien && "quién consulta", !lug.length ? "predio" : !sectores.length && "sector"].filter(Boolean), historia, sugeridos: [], solo_telefono: true,
      predios: lug.map((l) => l.id), sector_ids: sectores.map((s) => s.id) });
  }
  const clasePropia = (seg) => { const u = seg.filter((s) => s.tipo === "comprobado" || s.tipo === "descartado").pop(); return !u ? "declarado, sin comprobar" : u.tipo === "comprobado" ? "declarado y comprobado por el asesor" : "declarado y descartado por el asesor"; };
  function armar(c) {
    for (const m of c.historia) if (m.grupo === "muestra" && !m.resuelto) m.resuelto = c.historia.some((a) => a.grupo === "analisis" && String(a.en).slice(0, 10) >= String(m.en).slice(0, 10) && (!m.muestra || m.muestra === "otra" || (a.texto + " " + (a.subclase || "")).toLowerCase().includes(m.muestra)));
    c.historia.sort((a, b) => t(a.en) - t(b.en)); c.falta = falta(c); return c;
  }

  /* Junta lo de la base con lo que está solo en este teléfono. Nada se duplica: el registro tiene el mismo identificador en ambos lados. */
  function juntar(base, regs, predio, lugar) {
    indexar(regs); const locales = regs.filter((r) => r.original.recibido && !FPFlujo.continuaDe(r)).map(deRegistro), out = (base || []).map((c) => JSON.parse(JSON.stringify(c)));
    for (const l of locales) {
      const b = out.find((c) => c.id === l.id || c.id.startsWith(l.id + ":"));
      if (!b) { if (l.predios.includes(predio) && (lugar === predio || !l.sector_ids.length || l.sector_ids.includes(lugar)) && !l.predios.some((x) => x === "varios")) out.push(l); continue; }
      b.registro = l.registro; b.de = l.de || b.de; b.escrito = l.escrito; // el nombre del contacto está solo en este teléfono
      const nuevos = l.historia.filter((x) => !b.historia.some((y) => (x.vinculado || x.hijo ? y.id === x.id || y.id.startsWith(x.id + ":") : t(y.en) === t(x.en) && y.texto === x.texto)));
      if (!nuevos.length) continue;
      b.historia.push(...nuevos); b.sin_cargar = nuevos.length; b.sugeridos = (b.sugeridos || []).filter((s) => !nuevos.some((n) => n.id === s.id));
      for (const x of l.historia) { const y = b.historia.find((z) => t(z.en) === t(x.en) && z.texto === x.texto); if (y && x.resuelto) y.resuelto = true; }
      if (l.clase !== "declarado, sin comprobar") b.clase = l.clase;
      armar(b);
    }
    for (const c of out) if (c.tranquila === undefined) c.tranquila = !!c.abierta && (c.falta || []).join() === "evaluar y cerrar";
    return out.sort((a, b) => t(b.en) - t(a.en));
  }

  const CANAL = { whatsapp: "WhatsApp", telefono: "teléfono", correo: "correo", persona: "conversación", otro: "otro medio" };
  /* opc: { st: función que dibuja la clase, asesor: muestra lo que falta } */
  function html(lista, opc) {
    const ab = lista.filter((c) => c.abierta && !c.tranquila), tr = lista.filter((c) => c.abierta && c.tranquila), ce = lista.filter((c) => !c.abierta);
    const item = (x) => `<div class="hx"><span class="note">${esc(fecha(x.en))}${x.lugar ? " · " + esc(x.lugar) : ""}</span> <b>${esc(GRUPOS[x.grupo] || x.tipo || "Registro")}</b> ${opc.st(x.clase)}${x.vigente === false ? ' <span class="st stE">anulado o reemplazado</span>' : ""}${x.local ? ' <span class="note">(en este teléfono)</span>' : ""}<br>${esc((x.texto || "").slice(0, 260))}${x.aplicacion ? `<br><b class="note">Aplicación: ${esc(x.aplicacion)}</b>` : ""}${x.grupo === "compromiso" ? `<br><span class="note">${x.resuelto ? "cumplido" : "pendiente"}${x.para ? " · para el " + esc(fecha(x.para)) : ""}</span>` : ""}</div>`;
    const una = (c) => {
      const antes = c.historia.filter((x) => x.antecedente), desp = c.historia.filter((x) => !x.antecedente);
      return `<article class="item consulta" data-consulta="${esc(c.id)}"><span><b>📩 ${esc(c.de || "Sin identificar quién consulta")}</b> <span class="note">· ${esc(CANAL[c.canal] || c.canal || "")} · ${c.escrito ? `escrita el ${esc(fecha(c.escrito))}` : `incorporada el ${esc(fecha(c.en))}`} · ${esc(c.lugar)}${(c.sectores || []).length && c.sectores.join() !== c.lugar ? " " + esc(c.sectores.join(", ")) : ""}</span></span>
        <div class="orig">${esc(c.texto || "(sin texto: foto o audio)")}</div><span>${opc.st(c.clase)}${c.solo_telefono ? ' <span class="st st0">solo en este teléfono</span>' : c.sin_cargar ? ` <span class="st st0">${c.sin_cargar} anotación(es) solo en este teléfono</span>` : ""}</span>
        ${!c.tranquila && (c.por_identificar || []).length ? `<span class="warn">Falta identificar: ${esc(c.por_identificar.join(" y "))}.</span>` : ""}
        ${c.abierta && !c.tranquila && (c.falta || []).length ? `<span class="falta-c"><b>Falta:</b> ${esc(c.falta.join(" · "))}</span>` : ""}
        <details class="more"><summary>Historia (${c.historia.length})</summary>${antes.length ? `<b class="note">Antecedentes</b>${antes.map(item).join("")}` : ""}${desp.length ? `<b class="note">Desde la consulta</b>${desp.map(item).join("")}` : ""}${c.historia.length ? "" : '<p class="note">Todavía sin anotaciones.</p>'}</details>
        ${(c.sugeridos || []).length ? `<details class="more"><summary>Antecedentes del lugar (${c.sugeridos.length})</summary>${c.sugeridos.map((x) => `<div class="hx"><span class="note">${esc(fecha(x.en))} · ${esc(x.lugar)}</span> <b>${esc({ analisis: "Análisis", recomendacion: "Recomendación", observacion: "Visita" }[x.tipo] || x.tipo)}</b> ${opc.st(x.clase)}<br>${esc(x.texto)}${x.aplicacion ? `<br><b class="note">Aplicación: ${esc(x.aplicacion)}</b>` : ""}</div>`).join("")}</details>` : ""}
        ${c.registro ? `<div class="row"><button class="b" data-consulta-reg="${esc(c.registro)}">${c.falta && c.falta.includes("responder") ? "Ver antecedentes y responder" : "Abrir"}</button></div>` : '<span class="note">Para anotar, abre este registro en el equipo donde se capturó.</span>'}</article>`;
    };
    if (!lista.length) return "";
    return `<section id="ceConsultas"><h3>Consultas abiertas (${ab.length})</h3>${ab.map(una).join("") || '<p class="note">Ninguna.</p>'}${tr.length ? `<details class="more"><summary>Respondidas, sin pendientes (${tr.length})</summary>${tr.map(una).join("")}</details>` : ""}${ce.length ? `<details class="more"><summary>Consultas cerradas (${ce.length})</summary>${ce.map(una).join("")}</details>` : ""}</section>`;
  }
  const opciones = (sel) => TIPOS.map(([g, l]) => `<optgroup label="${g}">${l.map(([v, n]) => `<option value="${v}"${v === sel ? " selected" : ""}>${n}</option>`).join("")}</optgroup>`).join("");
  return { TIPOS, MUESTRAS, NOMBRE, GRUPOS, deRegistro, juntar, html, falta, opciones, indexar, textoDe };
})();
