/* Cálculos de suelo de la ficha (instrucción 0012). Solo fórmulas: no lee ni guarda nada. Corre en el teléfono sin señal y en Node para pruebas.
   Son las mismas del motor de FitoPocket FW05-C3, según la referencia NG-FP-8 del buzón, y pruebas/suelo-calculo.cjs las compara con sus resultados.
   - Saxton y Rawls 2006 por textura. Orientan, no miden: el modelo erra unos ±5 puntos en capacidad de campo (CC) y ±2 en marchitez (PMP).
   - La CE del agua del suelo y la CE normalizada NO están aquí: su cálculo en el equipo tiene un error conocido (usa un SP sacado de la porosidad
     y no el de pasta saturada, NG-FP-8 §6.4). Quedan pendientes hasta que FitoPocket lo corrija y se compare con laboratorio.
   Unidades: humedad (h) en fracción del volumen, densidad en g/cm³, materia orgánica (mo) en %. */
(function (g) {
  "use strict";
  const VERSION = "NG suelo 1 (según FitoPocket FW05-C3 · d940b1ec)", ERROR_CC = 0.05, ERROR_PMP = 0.02;
  const TEXTURAS = [["arena", "Arena", 92, 3], ["areFra", "Arenoso franco", 82, 6], ["fraAre", "Franco arenoso", 65, 10], ["franco", "Franco", 40, 20], ["fraLim", "Franco limoso", 20, 15], ["limo", "Limoso", 7, 6],
    ["fraArcAre", "Franco arcillo arenoso", 60, 27], ["fraArc", "Franco arcilloso", 33, 33], ["fraArcLim", "Franco arcillo limoso", 10, 34], ["arcAre", "Arcillo arenoso", 52, 42], ["arcLim", "Arcillo limoso", 7, 46], ["arcilla", "Arcilloso", 22, 58]]
    .map(([id, nombre, arena, arcilla]) => ({ id, nombre, arena, arcilla }));

  /* Suelo a partir de arena y arcilla (%), materia orgánica y, si se midió, densidad aparente. */
  function suelo(arena, arcilla, mo = 2, dap = null) {
    const S = arena / 100, C = arcilla / 100, M = mo;
    const a = -0.024 * S + 0.487 * C + 0.006 * M + 0.005 * S * M - 0.013 * C * M + 0.068 * S * C + 0.031;
    const b = -0.251 * S + 0.195 * C + 0.011 * M + 0.006 * S * M - 0.027 * C * M + 0.452 * S * C + 0.299;
    const d = 0.278 * S + 0.034 * C + 0.022 * M - 0.018 * S * M - 0.027 * C * M - 0.584 * S * C + 0.078;
    let pmp = a + 0.14 * a - 0.02, cc = b + 1.283 * b * b - 0.374 * b - 0.015;
    const sat = cc + (d + 0.636 * d - 0.107) - 0.097 * S + 0.043, normal = (1 - sat) * 2.65;
    const dpart = 1 / ((M / 100) / 1.4 + (1 - M / 100) / 2.65), rb = dap || normal, phi = 1 - rb / dpart;
    if (dap) cc -= 0.2 * (sat - (1 - rb / 2.65));
    pmp = Math.max(0.005, Math.min(pmp, cc - 0.02)); cc = Math.max(0.02, Math.min(cc, phi - 0.02));
    if (pmp > cc - 0.01) pmp = Math.max(0.005, cc - 0.01);
    return { arena, arcilla, pmp, cc, phi, dap: rb, dpart };
  }

  /* Agua disponible: 0 = PMP, 1 = CC. No se recorta: sobre 1 es excedente y bajo 0 es déficit. El rango usa el error del modelo;
     es null si la textura retiene tan poca agua que ese error se come toda la escala. */
  const disponible = (h, pmp, cc) => (h - pmp) / (cc - pmp);
  function agua(h, s) {
    const esquinas = [-1, 1].flatMap((i) => [-1, 1].map((j) => [Math.max(0, s.pmp + i * ERROR_PMP), s.cc + j * ERROR_CC])), fiable = esquinas.every(([p, c]) => c - p > 0.03), v = esquinas.map(([p, c]) => disponible(h, p, c));
    return { disponible: disponible(h, s.pmp, s.cc), rango: fiable ? [Math.min(...v), Math.max(...v)] : null, aire: s.phi - Math.min(h, s.phi), sobreCC: Math.max(0, h - s.cc), bajoPMP: Math.max(0, s.pmp - h), sobrePoros: h > s.phi };
  }

  g.FPSueloCalculo = { VERSION, TEXTURAS, suelo, agua };
  if (typeof module !== "undefined") module.exports = g.FPSueloCalculo;
})(typeof window !== "undefined" ? window : globalThis);
