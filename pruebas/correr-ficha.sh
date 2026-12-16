#!/bin/sh
# Ficha del predio dentro de la app (pantallas del asesor, análisis, respuestas del encargado) contra el núcleo simulado:
# funciones REALES en un Postgres local (núcleo ng reconstruido + datos sintéticos) con la RLS de cada usuario.
# Uso: sh pruebas/correr-ficha.sh <puerto_pg> [prueba.cjs]   (NUCLEO_DB=ngla para análisis)
set -e; D=$(cd "$(dirname "$0")/.." && pwd); T=$(mktemp -d)
cp -r "$D"/. "$T"/; cp "$D/pruebas/fake-sesion.js" "$T/sesion.js"
node "$D/pruebas/mock-nucleo.mjs" "$1" >/dev/null 2>&1 & M2=$!
(cd "$T" && python3 -m http.server 8090 >/dev/null 2>&1) & M3=$!
sleep 1.5; set +e; node "${2:-$D/pruebas/central.cjs}"; R=$?
kill $M2 $M3 2>/dev/null; rm -rf "$T"; exit $R
