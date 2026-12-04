/* Lectura por reglas de dictados de tomate. Sin dependencias: corre en el teléfono sin conexión y en Node para pruebas.
   Entrada: las fuentes de un registro (nota escrita y una transcripción por audio). Salida: borrador con ítems, cada uno
   con su frase de origen copiada textual de su fuente, y dudas explícitas. Propone; el asesor confirma. */
(function (g) {
  const CATS = ["observación", "medición", "hipótesis", "problema sanitario", "trabajo indicado", "ejecución declarada", "recomendación"];

  const LABORES = [
    ["desbrote", /desbrot|\b(elimin|sac|quit|retir|cort|limpi)\w*\s+(\w+\s+){0,2}(brotes|chupones|hijuelos|axilares)/i],
    ["envoltura (conducción de la planta en rafia, hilo o cordel)", /envolt|envolv|envuelv|enrolla|conduc\w*\s+(la\s+|las\s+)?plantas?/i],
    ["deshoje", /deshoj|\b(elimin|sac|quit|retir|cort|baj)\w*\s+(\w+\s+){0,2}hojas/i],
    ["bajada y tutorado de plantas", /tutor|\bbaj\w*\s+(las\s+)?plantas|descolg/i],
    ["reparación de estructura del invernadero", /\brepar\w*/i],
    ["cosecha", /cosech/i],
    ["despunte", /despunt|\bcap(ar|en|aron)\b/i],
    ["raleo de racimos o frutos", /ralea|raleo/i],
    ["control de malezas", /\b(elimin|sac|limpi|control)\w*\s+(\w+\s+){0,2}malezas?/i],
    ["revisión de colmenas de abejorros", /\b(abr|revis|cambi|repon)\w*\s+(\w+\s+){0,2}colmenas?/i],
    ["riego", /\breg(ar|aron|ó)\b|riego|goteo|gotero/i],
    ["aplicación fitosanitaria o nutricional", /\baplic\w+|fumig|pulveriz/i],
    ["monitoreo", /monitore|trampa|revisar|muestre/i]];

  /* Temas de tomate: qué se observó. «labor» es una sugerencia que siempre se muestra como propuesta, nunca como orden. */
  const TEMAS = [
    { t: "polilla del tomate (Tuta absoluta)", re: /polilla|tuta\b|minador|minas en (las )?hojas/i, cat: "problema sanitario", extra: (f) => /ápice|apice|punta|brote|cogollo/i.test(f) ? "en ápices" : null },
    { t: "mosquita blanca", re: /mosquita blanca|mosca blanca/i, cat: "problema sanitario" },
    { t: "enfermedad", re: /o[íi]dio|botrytis|tiz[óo]n|cancro|peca bacteriana|virus|fusarium|alternaria|nematodo/i, cat: "problema sanitario" },
    { t: "pudrición apical", re: /pudrici[óo]n apical|culo negro/i, cat: "problema sanitario" },
    { t: "polinización (abejorros)", re: /abejorro|colmena|marcaje|poliniz/i, cat: "observación",
      alerta: (f) => /poco|baj[oa]|cerrad|sin |falta|escas|no hay/i.test(f) ? "polinización deficiente: confirmar estado de las colmenas" : null,
      labor: (f) => /cerrad/i.test(f) ? "revisión de colmenas de abejorros" : null },
    { t: "injerto franqueado (raíces sobre el injerto)", re: /franque|ra[íi]ces? (sobre|encima|arriba) del? (injierto|injerto)|(injierto|injerto).*(enterrad|bajo (el )?suelo|dentro del suelo)/i, cat: "observación",
      alerta: () => "el injerto quedó en contacto con el suelo: pierde el efecto del portainjerto" },
    { t: "racimos simples", re: /racimos? simples?/i, cat: "observación" },
    { t: "aborto floral", re: /abort|flores? abortad|ca[íi]da de flores/i, cat: "observación", alerta: () => "aborto floral: revisar temperatura, polinización y carga" },
    { t: "racimos ocultos en el follaje", re: /racimos?[^.]{0,30}ocult|ocult[^.]{0,20}follaje/i, cat: "observación", labor: () => "deshoje" },
    { t: "exceso de brotes", re: /\b(muchos|muy grandes|exceso de|grandes|largos)\b[^.]{0,15}\bbrotes|\bbrotes\b[^.]{0,15}\b(grandes|largos|atrasad|atraso)/i, cat: "observación" },
    { t: "maleza", re: /maleza/i, cat: "observación", labor: () => "control de malezas" },
    { t: "estructura del invernadero dañada", re: /estructura\w*[^.]{0,30}(dañad|rot|ca[íi]d|quebrad)|(ventana|plástico|plastico|malla|techo|cortina|puerta)s?\s+(\w+\s+){0,2}(rot|dañad|rasgad|quebrad|abiert)/i, cat: "observación",
      alerta: () => "daño en la estructura: riesgo para el cultivo (temperatura, viento, plagas)", labor: () => "reparación de estructura del invernadero" },
    { t: "fruta sobremadura", re: /sobre\s*madur|sobremadur|pasad[oa]s? de madur/i, cat: "observación",
      alerta: () => "fruta sobremadura: programar cosecha", labor: () => "cosecha" },
    { t: "limpieza de pasillos", re: /pasillos?[^.]{0,25}limpi|limpi[^.]{0,25}pasillos?/i, cat: "observación" }];

  const K = [["recomendación", /recomiend|sugiero|convendr[íi]a/i],
    ["ejecución declarada", /(se |ya |ayer )?(aplic[óo]|aplicaron|regaron|desbrotaron|deshojaron|limpiaron|cosecharon|repararon|se hizo|hicieron|pasaron)\b|\bse han? \w+(ado|ido)\b/i],
    ["hipótesis", /puede ser|podr[íi]a ser|parece que|posible|quiz[áa]s|sospecho/i],
    ["trabajo indicado", /hay que|tienen que|falta hacer|aplicar|regar|desbrotar|deshojar|eliminar|sacar|bajar|revisar|monitorear|programar|mejorar/i],
    ["medición", /\d+[,.]?\d*\s*(mm|mil[íi]metros|cm|ds\/m|ms|°|grados|brix|%|kg|litros|l\/ha|ppm)|\bbrix\b|calibre|\bce\b|\bph\b|conductividad/i],
    ["problema sanitario", /plaga|hongo|daño/i]];
  const BROTES = /\b(brotes|chupones|hijuelos|axilares)\b/i;
  const VACIAS = new Set("para pero como esta este estos estas están estan sobre entre desde hasta donde cuando mucho muchos muchas poco poca algunas algunos además ademas observa observan revisando revisar presencia sector todas todos tiene tienen había habia".split(" "));

  function frases(t) {
    // también se separan dos labores unidas por «y» («falta envoltura y deshoje»)
    return t.split(/[.;\n]+|,\s*(?=(?:y|pero|no|hay|se|calibre|recomiendo|aborto|además)\s)|\s+y\s+(?=(?:el\s+|la\s+)?(?:deshoj|desbrot|envolt|envolv|cosech|repar|despunt|bajar|ralea|riego|regar))/i).map((s) => s.trim()).filter((s) => s.length > 1);
  }
  function sectorMencionado(t) {
    const num = { uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6 }; const m = t.match(/sector\s+(\d+|uno|dos|tres|cuatro|cinco|seis)/i);
    return m ? "Sector " + (num[m[1].toLowerCase()] || m[1]) : null;
  }
  function palabras(t) { return new Set((t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").match(/[a-zñ]{5,}/g) || []).filter((w) => !VACIAS.has(w)).map((w) => w.slice(0, 6))); }

  function leerFrase(f) {
    const dudas = [], temas = [], alertas = []; let cat = (K.find(([, re]) => re.test(f)) || ["observación"])[0];
    let labor = (LABORES.find(([, re]) => re.test(f)) || [null])[0];
    for (const T of TEMAS) if (T.re.test(f)) {
      const ex = T.extra && T.extra(f); temas.push(T.t + (ex ? " " + ex : ""));
      if (cat === "observación" && T.cat !== "observación") cat = T.cat;
      const al = T.alerta && T.alerta(f); if (al) alertas.push(al);
      if (!labor && T.labor) { const l = T.labor(f); if (l) labor = l; }
      if (T.duda) dudas.push(T.duda(f));
    }
    if (/\bno\b|\bsin\b/i.test(f)) dudas.push("contiene negación: confirmar sentido");
    // En tomate «brotes» casi siempre lleva a desbrote (eliminarlos). Si el dictado no lo dice, se propone y se marca la duda.
    if (BROTES.test(f) && labor !== "desbrote") {
      const m = f.match(/([a-záéíóúñ]+)\s+(?:(?:los|las|el|la|unos|unas|esos|estos|todos|todas)\s+)*(?:brotes|chupones|hijuelos|axilares)/i);
      const verbo = m && /(ar|er|ir)$/i.test(m[1]) ? m[1] : null;
      labor = "desbrote";
      dudas.push(verbo ? `no queda claro qué hacer con los brotes («${verbo}»); en tomate la labor habitual es desbrote (eliminar brotes). Confirmar`
        : "el dictado no dice qué hacer con los brotes; se propone desbrote (eliminar brotes). Confirmar");
    }
    if (labor && cat === "observación" && !temas.length) cat = "trabajo indicado";
    return { categoria: cat, texto: f, frase_origen: f, temas, alertas, labor, duda: dudas.length > 0, motivo_duda: dudas.join("; ") || null };
  }

  /* fuentes: [{id, tipo:"nota"|"audio", etiqueta, texto}] · sectorElegido: "Sector 2" */
  /* sectorDesc: descripción del sector elegido, p. ej. «Invernadero · tomate cherry · 0,4 ha» o «Aire libre · …» */
  function leer(fuentes, sectorElegido, sectorDesc) {
    fuentes = fuentes.filter((f) => f.texto && f.texto.trim());
    const items = [], dudasGenerales = [];
    for (const fu of fuentes) for (const f of frases(fu.texto)) items.push({ ...leerFrase(f), fuente: fu.id, fuente_etiqueta: fu.etiqueta });
    const menc = [...new Set(fuentes.map((f) => sectorMencionado(f.texto)).filter(Boolean))];
    const sector_mencionado = menc[0] || null;
    const sector_distinto = menc.some((s) => s.toLowerCase() !== String(sectorElegido || "").toLowerCase());
    // nota escrita vs audio: si no comparten ningún término, se marca para que el asesor confirme que ambos son de este sector
    const nota = fuentes.find((f) => f.tipo === "nota"), audios = fuentes.filter((f) => f.tipo === "audio");
    let discrepancia = null;
    if (nota && audios.length) {
      const pn = palabras(nota.texto), pa = palabras(audios.map((a) => a.texto).join(" "));
      const comunes = [...pn].filter((w) => pa.has(w));
      if (!comunes.length) { discrepancia = "La nota escrita y el audio hablan de cosas distintas. Confirma que ambos corresponden a este sector y momento."; dudasGenerales.push(discrepancia); }
    }
    if (sector_distinto) dudasGenerales.push(`El dictado menciona ${menc.join(", ")}, pero se guardó en ${sectorElegido}.`);
    // lugar nombrado que no calza con el registro: otro invernadero, o invernadero en un sector de aire libre
    const numSector = (String(sectorElegido || "").match(/\d+/) || [])[0];
    const inv = [...new Set(fuentes.flatMap((f) => [...f.texto.matchAll(/invernadero\s+(?:n[úu]mero\s+)?(\d+|uno|dos|tres|cuatro|cinco|seis)/gi)].map((m) => m[1].toLowerCase())))]
      .map((n) => ({ uno: "1", dos: "2", tres: "3", cuatro: "4", cinco: "5", seis: "6" }[n] || n));
    const otros = inv.filter((n) => n !== numSector);
    if (otros.length) dudasGenerales.push(`El dictado nombra invernadero ${otros.join(", ")}, pero el registro es del ${sectorElegido}. Confirma dónde se observó.`);
    if (/aire libre/i.test(sectorDesc || "") && fuentes.some((f) => /invernadero/i.test(f.texto)))
      dudasGenerales.push(`El dictado habla de invernadero, pero el ${sectorElegido} es de aire libre. Confirma el lugar.`);
    const lugar_distinto = otros.length > 0 || dudasGenerales.some((d) => /aire libre/.test(d));
    const nAud = audios.length;
    return {
      resumen: `Lectura automática por reglas (tomate), hecha en el teléfono. Fuentes: ${nota ? "nota escrita" : ""}${nota && nAud ? " + " : ""}${nAud ? nAud + " audio(s) transcrito(s)" : ""}. Revisa cada ítem.`,
      sector_mencionado, sector_distinto, lugar_distinto, discrepancia_nota_audio: discrepancia, dudas_generales: dudasGenerales, items
    };
  }

  /* Comprueba que cada frase de origen esté textual en su fuente y que la categoría sea válida. */
  function validar(fuentes, lec) {
    const por = new Map(fuentes.map((f) => [f.id, f.texto || ""])); const todo = fuentes.map((f) => f.texto || "").join("\n");
    lec.items = (lec.items || []).map((it) => {
      const x = { ...it, categoria: CATS.includes(it.categoria) ? it.categoria : "observación", texto: String(it.texto || ""), frase_origen: String(it.frase_origen || ""), duda: !!it.duda, motivo_duda: it.motivo_duda || null };
      const add = (m) => { x.duda = true; x.motivo_duda = (x.motivo_duda ? x.motivo_duda + "; " : "") + m; };
      if (!CATS.includes(it.categoria)) add("categoría no reconocida: " + it.categoria);
      const src = it.fuente && por.has(it.fuente) ? por.get(it.fuente) : todo;
      if (!x.frase_origen || !src.includes(x.frase_origen)) add("la frase de origen no aparece en el dictado");
      return x;
    });
    return lec;
  }

  g.FPReglas = { CATS, LABORES, TEMAS, leer, validar, frases, leerFrase };
})(typeof self !== "undefined" ? self : globalThis);
