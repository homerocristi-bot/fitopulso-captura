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
console.log(`\n${ok}/${n} casos reales pasaron`);
process.exit(ok === n ? 0 : 1);
