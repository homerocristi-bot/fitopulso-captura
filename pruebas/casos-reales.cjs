// Casos reales de la prueba en el teléfono del director (NG-PFM-5), transcritos con Whisper medium. Sin audio ni foto.
// Uso: node pruebas/casos-reales.cjs
require("../reglas.js"); const R = globalThis.FPReglas;
let ok = 0, n = 0; const check = (c, nombre, det = "") => { n++; if (c) ok++; console.log(`${c ? "PASA" : "FALLA"} · ${nombre}${det ? " · " + det : ""}`); };
const S4 = [
  "Se observa algunas presencias de polillas en los ápices.",
  "Presencia de maleza en los pasillos.",
  "Racimos simples y flores abortadas.",
  "El injierto está franqueándose. Se observa raíces sobre el injierto dentro del suelo.",
  "Muchos brotes, racimos, ocultos en el follaje, aborto floral."].map((t, i) => ({ id: "a" + (i + 1), tipo: "audio", etiqueta: "audio " + (i + 1), texto: t }));
const l4 = R.validar(S4, R.leer(S4, "Sector 4"));
const temas4 = l4.items.flatMap((i) => i.temas);
console.log("Sector 4:", JSON.stringify(l4.items.map((i) => [i.fuente, i.categoria, i.temas.join("|"), i.labor, i.duda ? i.motivo_duda : ""]), null, 0));
check(new Set(l4.items.map((i) => i.fuente)).size === 5, "Sector 4: el borrador usa los 5 audios, no solo el último");
check(temas4.includes("polilla del tomate (Tuta absoluta) en ápices") && l4.items.some((i) => i.categoria === "problema sanitario"), "Polilla en ápices → Tuta absoluta, problema sanitario");
check(temas4.includes("maleza") && l4.items.some((i) => i.labor === "control de malezas"), "Maleza → control de malezas (propuesta)");
check(temas4.includes("racimos simples"), "Racimos simples reconocidos");
check(temas4.filter((t) => t === "aborto floral").length >= 2, "Aborto floral reconocido en «flores abortadas» y «aborto floral»");
check(temas4.includes("injerto franqueado (raíces sobre el injerto)") && l4.items.some((i) => i.alertas.length && /injerto/.test(i.alertas[0])), "Injerto franqueado / raíces sobre el injerto, con alerta");
check(temas4.includes("racimos ocultos en el follaje"), "Racimos ocultos en el follaje reconocidos");
check(l4.items.some((i) => i.labor === "desbrote" && i.duda), "«Muchos brotes» → desbrote propuesto con duda");
check(l4.items.every((i) => !i.duda || !/frase de origen/.test(i.motivo_duda)), "Todas las frases de origen están textuales en su audio");
const S1 = [{ id: "nota", tipo: "nota", etiqueta: "nota escrita", texto: "Se observa brotes muy grandes atraso" },
  { id: "a1", tipo: "audio", etiqueta: "audio 1", texto: "Revisando las flores se observa poco marcaje del abejorro, además las colmenas están cerradas." }];
const l1 = R.validar(S1, R.leer(S1, "Sector 1"));
console.log("Sector 1:", JSON.stringify(l1.items.map((i) => [i.fuente, i.categoria, i.temas.join("|"), i.labor, i.alertas.join("|"), i.duda ? i.motivo_duda : ""])), "|", l1.discrepancia_nota_audio);
check(l1.items.some((i) => i.fuente === "nota") && l1.items.some((i) => i.fuente === "a1"), "Sector 1: combina nota escrita y audio");
check(l1.items.some((i) => i.temas.includes("polinización (abejorros)") && i.alertas.some((a) => /deficiente/.test(a))), "Poco marcaje del abejorro → polinización deficiente");
check(l1.items.some((i) => i.labor === "revisión de colmenas de abejorros"), "Colmenas cerradas → revisar colmenas (propuesta)");
check(!!l1.discrepancia_nota_audio, "Nota (brotes) y audio (abejorro) distintos → duda marcada");
check(l1.items.some((i) => i.fuente === "nota" && i.labor === "desbrote" && i.duda), "Nota «brotes muy grandes atraso» → desbrote con duda");
const S2 = [{ id: "nota", tipo: "nota", etiqueta: "nota", texto: "Hay que eliminar brotes en el sector 2" }, { id: "a1", tipo: "audio", etiqueta: "audio", texto: "En el sector 2 hay que eliminar los brotes y bajar plantas" }];
const l2 = R.leer(S2, "Sector 2");
check(!l2.discrepancia_nota_audio, "Nota y audio que dicen lo mismo → sin duda de discrepancia");
const S3 = [{ id: "a1", tipo: "audio", etiqueta: "audio", texto: "Hay que mejorar los brotes" }];
const it3 = R.leer(S3, "Sector 1").items[0];
check(it3.labor === "desbrote" && /«mejorar»/.test(it3.motivo_duda), "«mejorar los brotes» → desbrote con duda del verbo");
// ---- cuarto paquete (2026-12-04 01:37 UTC): 7 dictados nuevos, Whisper medium ----
const S4b = ["Nuevamente los brotes siguen creciendo", "Los pasillos se han limpiado. Buen trabajo", "Se detectaron estructuras del invernadero dañadas. Hay que reparar", "Presencia de oídio en el cultivo"]
  .map((t, i) => ({ id: "b" + (i + 1), tipo: "audio", etiqueta: "audio " + (i + 1), texto: t }));
const l4b = R.validar(S4b, R.leer(S4b, "Sector 4", "Aire libre · tomate industrial · 2,0 ha"));
console.log("Sector 4 (b):", JSON.stringify(l4b.items.map((i) => [i.categoria, i.temas.join("|"), i.labor, i.duda ? i.motivo_duda : ""])), "|", l4b.dudas_generales.join(" / "));
check(new Set(l4b.items.map((i) => i.fuente)).size === 4, "Sector 4 (b): usa los 4 audios");
check(l4b.items.some((i) => /brotes siguen/.test(i.texto) && i.labor === "desbrote" && i.duda), "«brotes siguen creciendo» → desbrote con duda");
check(l4b.items.some((i) => /pasillos se han limpiado/.test(i.texto) && i.categoria === "ejecución declarada"), "«los pasillos se han limpiado» → ejecución declarada");
check(l4b.items.some((i) => i.temas.includes("estructura del invernadero dañada") && i.labor === "reparación de estructura del invernadero"), "Estructuras del invernadero dañadas → propone reparación");
check(l4b.items.some((i) => /oídio/.test(i.texto) && i.categoria === "problema sanitario"), "Oídio → problema sanitario");
check(l4b.lugar_distinto && l4b.dudas_generales.some((d) => /aire libre/.test(d)), "Habla de invernadero en un sector de aire libre → duda");
const S2c = ["Invernadero 4 con ventanas rotas", "Falta envoltura y deshoje", "Tomates cherry sobre maduros"]
  .map((t, i) => ({ id: "c" + (i + 1), tipo: "audio", etiqueta: "audio " + (i + 1), texto: t }));
const l2c = R.validar(S2c, R.leer(S2c, "Sector 2", "Invernadero · tomate cherry · 0,4 ha"));
console.log("Sector 2 cherry:", JSON.stringify(l2c.items.map((i) => [i.categoria, i.temas.join("|"), i.labor, i.duda ? i.motivo_duda : ""])), "|", l2c.dudas_generales.join(" / "));
check(l2c.items.some((i) => /ventanas rotas/.test(i.texto) && i.labor === "reparación de estructura del invernadero" && i.alertas.length), "«ventanas rotas» → propone reparación, con alerta");
check(l2c.items.some((i) => /sobre maduros/.test(i.texto) && i.labor === "cosecha"), "«sobre maduros» → propone cosecha");
// «envoltura» = conducir/enrollar la planta de tomate en rafia, hilo o cordel (aclaración del director, 2026-12-04)
check(l2c.items.some((i) => /envoltura/.test(i.texto) && /^envoltura/.test(i.labor) && i.categoria === "trabajo indicado" && !i.duda), "«falta envoltura» → labor de envoltura (conducción en rafia), sin duda");
check(l2c.items.some((i) => i.texto === "deshoje" && i.labor === "deshoje"), "«… y deshoje» → segunda labor separada: deshoje");
check(R.leerFrase("Hay que envolver las plantas en la rafia").labor.startsWith("envoltura"), "«envolver las plantas en la rafia» → envoltura");
check(l2c.lugar_distinto && l2c.dudas_generales.some((d) => /invernadero 4/.test(d)), "Nombra invernadero 4 estando en el sector 2 → duda");
const S3ok = [{ id: "x", tipo: "audio", etiqueta: "audio", texto: "Invernadero 3 con buena cuaja" }];
check(!R.leer(S3ok, "Sector 3", "Invernadero · tomate injertado · 0,6 ha").lugar_distinto, "Invernadero 3 en el sector 3 → sin duda de lugar");
console.log(`\n${ok}/${n} casos reales pasaron`);
process.exit(ok === n ? 0 : 1);
