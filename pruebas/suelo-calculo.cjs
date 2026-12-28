// Cálculos de suelo (instrucción 0012) contra los resultados del motor real de FitoPocket FW05-C3 (NG-FP-8, datos sintéticos).
// Uso: node pruebas/suelo-calculo.cjs     (solo lo que la ficha usa: PMP, CC, poros, agua disponible y aire)
const fs = require("fs"), path = require("path"), C = require("../suelo-calculo.js");
let ok = 0, mal = 0; const check = (c, n, det = "") => { if (c) ok++; else mal++; console.log(`${c ? "PASA" : "FALLA"} · ${n}${det !== "" ? " · " + det : ""}`); };
const tex = Object.fromEntries(C.TEXTURAS.map((t) => [t.id, C.suelo(t.arena, t.arcilla)]));
const filas = fs.readFileSync(path.join(__dirname, "datos", "motor-fitopocket-fw05c3.csv"), "utf8").trim().split("\n").map((l) => l.split(";"));
const igual = (a, b) => { a = Number(a); return (Number.isNaN(a) && Number.isNaN(b)) || Math.abs(a - b) <= 2e-6 * Math.max(1, Math.abs(a)); };
const grupos = {}; let valores = 0;
for (const f of filas) { // SUELO;textura;arena;limo;arcilla;PMP;CC;poros;densidad aparente;densidad de partículas  ·  grupo;textura;humedad;agua disponible;aire
  const [g, id] = f, s = /^dap_/.test(id) ? C.suelo(40, 25, 3, +id.slice(4) || null) : tex[id]; let ref, mio;
  if (g === "SUELO") { ref = f.slice(5); mio = [s.pmp, s.cc, s.phi, s.dap, s.dpart]; }
  else { const a = s ? C.agua(+f[2], s) : { disponible: NaN, aire: 0.47 - Math.min(+f[2], 0.47) }; ref = f.slice(3); mio = [a.disponible, a.aire]; }
  const malos = ref.filter((x, i) => !igual(x, mio[i])).length; valores += ref.length;
  grupos[g] = grupos[g] || { n: 0, malos: 0 }; grupos[g].n++; grupos[g].malos += malos; if (malos) console.log("  difiere", f.join(";"), mio);
}
for (const [g, x] of Object.entries(grupos)) check(!x.malos, `${g}: igual al motor del equipo`, `${x.n} casos`);
check(filas.length === 41, "se compararon todos los casos que usa la ficha", `${valores} valores`);
// Caso de aceptación: la misma humedad, 25 %, en tres texturas
const p = (id) => Math.round(100 * C.agua(0.25, tex[id]).disponible);
check(p("franco") === 83 && p("arcilla") === -79 && p("arena") === 491, "25 % de humedad: franco 83 %, arcilloso −79 % y arena 491 %, sin recortar", [p("franco"), p("arcilla"), p("arena")].join(" / "));
check(C.agua(0.25, tex.arena).rango === null, "en arena el error del modelo no deja dar un rango"); const r = C.agua(0.25, tex.franco).rango; check(r[0] < 0.6 && r[1] > 1.2, "en franco el rango es ancho y se entrega", r.map((x) => Math.round(100 * x)).join(" a "));
check(C.agua(0.6, tex.franco).sobrePoros && C.agua(0.6, tex.franco).aire === 0, "una humedad mayor que los poros queda señalada");
check(!C.sales && !C.simular && !("sp" in tex.franco), "la CE del agua, la normalizada y su simulación no están en la app hasta que se corrijan");
console.log(`\n${ok} de ${ok + mal} pruebas pasan`); process.exit(mal ? 1 : 0);
