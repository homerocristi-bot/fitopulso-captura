"""Reglas del cálculo diario de herramientas/resumen_medido.py, con una estación inventada. Uso: python3 pruebas/resumen_medido.py"""
import sys, os, math
from datetime import date, timedelta
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "herramientas"))
import resumen_medido as M
EST = {"codigo": "000000", "lat": -33.0, "lon": -71.0}; D = date(2027, 1, 10); mal = 0
def check(c, n, det=""):
    global mal; mal += not c; print("PASA" if c else "FALLA", "·", n, det)
def filas(d=D, quita=(), marca={}):
    out = {}
    for i, t in enumerate(M.horas_dia(d)):
        if i in quita: continue
        r = 1000 * math.sin(math.pi * (i - 28) / 52) if 28 <= i <= 80 else 0
        out[t] = {"temp_c": f"{20 + i % 7}", "hr_pct": "60", "radiacion_wm2": f"{r:.3f}", "marcas": marca.get(i, "")}
    return out
dia = lambda **k: M.dia(D, filas(**k), EST)
base = dia(); check(base[1:4] == [26, 20, 60.0] and base[5:] == [96, 0], "día completo", base)
check(abs(base[4] - 2 * 52 * 900 / math.pi * 1000 / 1e6) < 0.1, "radiación integrada igual a la teórica", base[4])
check(len(M.horas_dia(date(2026, 9, 6))) == 92 and len(M.horas_dia(date(2026, 4, 4))) == 100, "92 y 100 lecturas en los cambios de hora")
x = M.dia(date(2026, 9, 6), filas(date(2026, 9, 6)), EST); check(x[1] is not None and x[5] == 92, "el día de 92 lecturas está completo")
x = dia(quita=range(0, 4)); check(None not in x[1:5], "hueco de 4 de noche: todo vale", x)
x = dia(quita=range(0, 5)); check(x[1:3] == [None, None] and x[3] is not None and x[4] is not None, "hueco de 5 de noche: solo cae la temperatura", x)
x = dia(quita=range(50, 52)); check(x[4] is not None and abs(x[4] - base[4]) < 0.1, "hueco de 2 de día: la radiación vale y casi no cambia", x[4])
x = dia(quita=range(50, 53)); check(x[4] is None and x[1] is not None, "hueco de 3 de día: solo cae la radiación", x)
x = dia(quita=range(2, 92, 9)); check(x[1:5] == [None] * 4 or len(range(2, 92, 9)) < 10, "más de 10 % faltante: nada vale", x)
x = dia(marca={50: "radiacion_wm2:fuera_de_rango"}); check(x[1:4] == base[1:4] and abs(x[4] - base[4]) < 0.1 and x[6] == 1, "una marca excluye solo su variable", x)
x = dia(marca={50: "viento_kt:salto"}); check(x[1:5] == base[1:5] and x[6] == 0, "una marca de viento no cuenta")
x = dia(marca={i: "temp_c:salto" for i in range(40, 45)}); check(x[1] is None and x[3] == 60 and x[4] == base[4], "las marcas cuentan como faltantes de su variable", x)
sol = [i for i, t in enumerate(M.horas_dia(D)) if M.de_dia(t, -33, -71)]; check(25 <= sol[0] <= 28 and 82 <= sol[-1] <= 85, "sol en enero a 33° S: de 6:45 a 21 h", (sol[0] / 4, sol[-1] / 4))
p, e = {"lat": -33.0, "lon": -71.0}, {**EST, "lat": -33.02, "predio_ng": "pred_b"}; niv = lambda aj: M.enlace(e, p, {"estaciones": {"000000": aj}})["medido"][0]["nivel"]
check(niv({"desnivel_m": -20, "mismo_valle": True}) == "cerca" and niv({"desnivel_m": -120, "mismo_valle": True}) == "lejos" and niv({"desnivel_m": -20}) == "lejos", "«cerca» exige distancia, desnivel y valle declarados")
check(M.enlace(e, p, {"cerca": {"km": {c: 1 for c in M.COLS}}, "estaciones": {"000000": {"desnivel_m": 0, "mismo_valle": True}}})["medido"][0]["nivel"] == "lejos", "el criterio se cambia por configuración")
print(f"\n{mal} fallan"); sys.exit(bool(mal))
