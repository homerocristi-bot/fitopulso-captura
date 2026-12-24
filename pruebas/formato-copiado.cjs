// Encabezados con que los teléfonos copian los mensajes de WhatsApp (datos FICTICIOS). Uso: node pruebas/formato-copiado.cjs
global.window = {}; const fs = require("fs"), path = require("path"); (0, eval)(fs.readFileSync(path.join(__dirname, "..", "flujo.js"), "utf8")); const F = global.window.FPFlujo;
let n = 0, f = 0; const ok = (c, m, d) => { n++; if (!c) f++; console.log((c ? "OK    " : "FALLA ") + n + " " + m + (!c ? " -> " + JSON.stringify(d) : "")); };
const AHORA = new Date(2026, 11, 24, 12, 0), local = (en) => { const d = new Date(en); return [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()].join("/"); };
const N = "Beto Ficticio Parcela";
for (const [h, cuando] of [["[22-12 08:33]", "2026/12/22/8/33"], ["[22-12-2026 08:33]", "2026/12/22/8/33"], ["[22-12, 08:33]", "2026/12/22/8/33"], ["[22/12 08:33]", "2026/12/22/8/33"], ["[22.12.26, 08:33]", "2026/12/22/8/33"],
  ["[22/12, 08:33]", "2026/12/22/8/33"], ["[08:33, 22/12/2026]", "2026/12/22/8/33"], ["[8:33 p. m., 22/12/2026]", "2026/12/22/20/33"], ["[22-12 8:33 p. m.]", "2026/12/22/20/33"], ["[30-12 08:33]", "2025/12/30/8/33"]]) {
  const x = F.leer(`${h} ${N}: Buenos. Dias\n${h} ${N}: La planta viene delgada\nsegunda línea: 5-3 cajas`, null, AHORA);
  ok(x.mensajes.length === 2 && x.autores.join() === N && local(x.mensajes[0].en) === cuando && x.limpio === "Buenos. Dias\nLa planta viene delgada\nsegunda línea: 5-3 cajas", `«${h} Nombre: …»: dos mensajes, quién escribe, fecha y texto completo`, x);
}
for (const t of ["La planta viene delgada", "Sector [1-3 10:20] raleo", "[1-3] Notas: raleo", "[ver 22-12 08:33] Nota: algo"]) ok(!F.leer(t, null, AHORA).mensajes.length && F.leer(t, null, AHORA).limpio === t, `«${t}» no se toma por un encabezado`, F.leer(t, null, AHORA));
const mezcla = F.leer(`Le reenvío esto\n[22-12 08:33] ${N}: hola`, null, AHORA); ok(!mezcla.mensajes.length && !mezcla.autores.length, "con texto propio antes del encabezado no se atribuye nada a nadie", mezcla);
// el caso real: la primera consulta se guardó sin reconocer y el nombre se puso a mano en «¿Quién escribe?»
const P = [{ id: "pq", nombre: "Quillay ficticio", sectores: [] }, { id: "pr", nombre: "Raulí ficticio", sectores: [] }];
const reg = { id: "a", creado: "2026-12-24T13:00:00.000Z", predio: { id: "pq" }, original: { texto: "x", archivos: [], recibido: { canal: "whatsapp", de: "" } }, contactos: [{ nombre: " beto ficticio  PARCELA ", rol: "" }] };
let r = F.reconocer(`[24-12 09:10] ${N}: ya regué`, [reg], P); ok(r.conocido && r.predio && r.predio.id === "pq" && !r.falta.length, "la próxima vez reconoce contacto y predio sin preguntar", r);
r = F.reconocer("[24-12 09:10] Otra Persona: ya regué", [reg], P); ok(!r.conocido && !r.predio && r.nombre === "Otra Persona" && r.falta.join() === "predio", "otra persona no hereda el predio: se pregunta", r);
r = F.reconocer(`[24-12 09:10] ${N}: en Raulí ficticio ya regué`, [reg], P); ok(!r.predio && r.falta.includes("predio"), "si nombra otro predio, se pregunta", r);
console.log(`${n - f}/${n}`); process.exit(f ? 1 : 0);
