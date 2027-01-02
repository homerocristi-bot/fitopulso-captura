#!/usr/bin/env python3
"""Resumen de estaciones (fitopulso-estacion-v1) y enlace de cada predio con su estación, para el panel Clima de la ficha.
Solo LEE la carpeta clima/ del repositorio privado. Uso: python3 -I resumen_medido.py <carpeta clima> <salida.json> [--ahora AAAA-MM-DDTHH:MMZ] [--config ajustes.json]
Este código es público y no lleva datos; la SALIDA sí son datos reales de clientes: nunca a un repositorio ni a una página pública.
ajustes.json (privado, opcional): {"cerca": {...como CERCA}, "estaciones": {"<código>": {"desnivel_m": -10, "mismo_valle": true, "nota": "…"}}, "puntos": {"<punto>": {"estado", "procedencia", "ubicacion"}}}

Lecturas: últimos 4 días cada 15 minutos, con sus marcas. Días: 35, en hora de Chile, de 00:00 a 23:45; el día en curso no sale y todos se
recalculan en cada envío. Reglas de FitoClima (FC-DMC-3, 02-01-2027), por variable; si una no cumple, solo esa va en null:
  - 90 % de las lecturas esperadas del día (96, o 92 y 100 en los cambios de hora); un valor marcado cuenta como faltante solo de su variable;
  - temperatura: ningún hueco de más de 4 lecturas seguidas; radiación: ninguno de más de 2 entre la salida y la puesta del sol;
  - radiación del día (MJ/m²): integrada por trapecios entre lecturas válidas. Es una estimación a partir de valores instantáneos;
  - «marcadas» cuenta lecturas con alguna marca de temperatura, humedad o radiación, no de viento u otras."""
import argparse, csv, glob, json, math
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo
CL = ZoneInfo("America/Santiago"); U = timezone.utc
COLS = ["temp_c", "hr_pct", "radiacion_wm2"]
num = lambda s: float(s) if s not in ("", None) else None
ts = lambda s: datetime.fromisoformat(s.replace("Z", "+00:00"))
iso = lambda t: t.strftime("%Y-%m-%dT%H:%MZ")
marcada = lambda r, c: any(x.split(":")[0].strip() == c for x in r["marcas"].replace("|", ";").replace(",", ";").replace(" ", ";").split(";"))
VALIDAS, HUECO_TEMP, HUECO_RAD, DIAS, PASO = 0.9, 4, 2, 35, timedelta(minutes=15)
# Propuesta de FitoClima, SIN aprobar por el director. «mismo_valle» no se puede calcular: se declara en los ajustes.
CERCA = {"km": {"temp_c": 5, "hr_pct": 5, "radiacion_wm2": 15}, "desnivel_m": 100, "texto": "«Cerca»: hasta 5 km (15 km para el total diario de radiación), 100 m de desnivel y mismo valle; criterio provisional, sin aprobar"}
def km(a, b):
    r = math.pi / 180; h = math.sin((b["lat"]-a["lat"])*r/2)**2 + math.cos(a["lat"]*r)*math.cos(b["lat"]*r)*math.sin((b["lon"]-a["lon"])*r/2)**2
    return 12742 * math.asin(math.sqrt(h))
def de_dia(t, lat, lon):
    """El sol está sobre el horizonte (declinación y ecuación del tiempo simplificadas: error de pocos minutos)."""
    n = t.timetuple().tm_yday; b = 2 * math.pi * (n - 81) / 364; dec = 0.409 * math.sin(2 * math.pi * n / 365 - 1.39)
    ec = 9.87 * math.sin(2 * b) - 7.53 * math.cos(b) - 1.5 * math.sin(b); hs = (t.hour * 60 + t.minute + 4 * lon + ec) / 60 - 12
    la = math.radians(lat); return math.sin(la) * math.sin(dec) + math.cos(la) * math.cos(dec) * math.cos(math.radians(15 * hs)) > 0
def horas_dia(d):
    """Las horas UTC de 00:00 a 23:45 de un día de Chile: 96, o 92 y 100 en los cambios de hora."""
    n = d + timedelta(days=1); a, b = (datetime(x.year, x.month, x.day, tzinfo=CL).astimezone(U) for x in (d, n))
    return [a + PASO * i for i in range(int((b - a) / PASO))]
def hueco(faltan):
    m = s = 0
    for f in faltan: s = s + 1 if f else 0; m = max(m, s)
    return m
def dia(d, filas, est):
    """[día, máxima, mínima, humedad media, radiación en MJ/m², lecturas, marcadas]"""
    hs = horas_dia(d); rs = [filas.get(t) for t in hs]
    V = {c: [num(r[c]) if r and not marcada(r, c) else None for r in rs] for c in COLS}
    sirve = {c: sum(x is not None for x in V[c]) >= VALIDAS * len(hs) for c in COLS}
    T, H, R = (V[c] for c in COLS); val = lambda xs: [x for x in xs if x is not None]
    if hueco([x is None for x in T]) > HUECO_TEMP: sirve["temp_c"] = False
    if hueco([x is None and de_dia(t, est["lat"], est["lon"]) for t, x in zip(hs, R)]) > HUECO_RAD: sirve["radiacion_wm2"] = False
    p = [(t, x) for t, x in zip(hs, R) if x is not None]
    rad = sum((u[0] - t[0]).total_seconds() * (t[1] + u[1]) / 2 for t, u in zip(p, p[1:])) / 1e6
    return [str(d), max(val(T)) if sirve["temp_c"] else None, min(val(T)) if sirve["temp_c"] else None, round(sum(val(H)) / len(val(H)), 1) if sirve["hr_pct"] else None,
            round(rad, 1) if sirve["radiacion_wm2"] else None, sum(r is not None for r in rs), sum(bool(r) and any(marcada(r, c) for c in COLS) for r in rs)]
def resumen(clima, est, ahora):
    filas = {}
    for f in sorted(glob.glob(str(clima / "datos/dmc" / est["codigo"] / "20*" / "*.csv"))):
        for r in csv.DictReader(open(f, encoding="utf8")):
            if r["naturaleza"] != "observacion_exterior" or r["estacion"] != est["codigo"]: raise SystemExit("fila que no es observación exterior de la estación")
            filas[ts(r["momento_utc"])] = r
    filas = {t: filas[t] for t in sorted(filas) if t <= ahora}
    if not filas: raise SystemExit("sin lecturas")
    desc = [r["descargado_utc"] for r in csv.DictReader(open(clima / "datos/dmc/indice.csv", encoding="utf8")) if r["estacion"] == est["codigo"] and r["http"] == "200" and not r["error"]]
    lect = [[iso(t), *(num(r[c]) for c in COLS), r["marcas"]] for t, r in filas.items() if t > ahora - timedelta(days=4)]
    hoy = ahora.astimezone(CL).date(); dias = [dia(hoy - timedelta(days=i), filas, est) for i in range(DIAS, 0, -1)]
    while dias and dias[0][1:5] == [None] * 4: dias.pop(0)  # antes de que empiece la historia; un día sin datos en medio sí queda, vacío
    return {"formato": "fitopulso-estacion-v1", "naturaleza": "observacion_exterior", "codigo": est["codigo"], "nombre": est["nombre"], "fuente": "Dirección Meteorológica de Chile (DMC)",
        "descargado_utc": max(desc), "campos": ["t", *COLS, "marcas"], "lecturas": lect, "campos_dia": ["dia", "tmax_c", "tmin_c", "hr_pct", "rad_mj", "lecturas", "marcadas"], "dias": dias}
def enlace(est, punto, aj):
    """Hoy sale de estaciones.json (una estación, un predio). El formato ya admite varios predios por estación y varias estaciones por predio."""
    d, e, c = km(punto, est), aj.get("estaciones", {}).get(est["codigo"], {}), {**CERCA, **aj.get("cerca", {})}; dz = e.get("desnivel_m"); pu = aj.get("puntos", {}).get(punto.get("id"), {})
    cerca = d <= min(c["km"][v] for v in COLS) and dz is not None and abs(dz) <= c["desnivel_m"] and e.get("mismo_valle") is True
    return {"predio_id": est["predio_ng"], "punto": {"lat": punto["lat"], "lon": punto["lon"], "estado": pu.get("estado", "provisional"), "procedencia": pu.get("procedencia", "mediana de GPS del teléfono")},
        "medido": [{"estacion": est["codigo"], "variables": COLS, "km": round(d, 1), "nivel": "cerca" if cerca else "lejos", "criterio": c["texto"], "ubicacion": pu.get("ubicacion", "según un punto GPS provisional del predio"), "desnivel_m": dz, "nota": e.get("nota")}]}
if __name__ == "__main__":
    q = argparse.ArgumentParser(); q.add_argument("clima", type=Path); q.add_argument("salida"); q.add_argument("--ahora", type=ts, default=datetime.now(U)); q.add_argument("--config"); q = q.parse_args()
    lee = lambda f: json.load(open(f, encoding="utf8")); aj = lee(q.config) if q.config else {}
    pts = {p["id"]: p for p in lee(q.clima / "config/puntos.json")["puntos"]}; ests = lee(q.clima / "config/estaciones.json")["estaciones"]
    json.dump({"formato": "fitopulso-clima-v1", "generado": iso(q.ahora), "estaciones": [resumen(q.clima, e, q.ahora) for e in ests], "predios": [enlace(e, pts[e["punto_relacionado"]], aj) for e in ests]}, open(q.salida, "w", encoding="utf8"), ensure_ascii=False, separators=(",", ":"))
