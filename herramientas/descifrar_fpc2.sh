#!/usr/bin/env bash
# Descifra un .fpc (FPC2) con openssl (Git Bash en Windows trae openssl). Uso: descifrar_fpc2.sh clave.pem entrada.fpc salida
set -euo pipefail
K="$1"; IN="$2"; OUT="$3"; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
N=$(stat -c %s "$IN")
[ "$(head -c 4 "$IN")" = FPC2 ] || { echo "no es FPC2"; exit 1; }
dd if="$IN" of="$T/wk" bs=1 skip=4 count=512 status=none
dd if="$IN" of="$T/iv" bs=1 skip=516 count=16 status=none
tail -c 32 "$IN" > "$T/tag"
openssl pkeyutl -decrypt -inkey "$K" -pkeyopt rsa_padding_mode:oaep -pkeyopt rsa_oaep_md:sha256 -pkeyopt rsa_mgf1_md:sha256 -in "$T/wk" -out "$T/k"
KE=$(head -c 32 "$T/k" | od -An -tx1 -v | tr -d ' \n'); KM=$(tail -c 32 "$T/k" | od -An -tx1 -v | tr -d ' \n'); IV=$(od -An -tx1 -v "$T/iv" | tr -d ' \n')
head -c $((N-32)) "$IN" | tail -c +517 > "$T/mac_in"; printf 'FPC2' | cat - "$T/mac_in" > "$T/m"
CALC=$(openssl dgst -sha256 -mac HMAC -macopt hexkey:$KM -binary "$T/m" | od -An -tx1 -v | tr -d ' \n'); TAG=$(od -An -tx1 -v "$T/tag" | tr -d ' \n')
[ "$CALC" = "$TAG" ] || { echo "AUTENTICACIÓN FALLIDA: archivo alterado o clave equivocada"; exit 2; }
tail -c +17 "$T/mac_in" > "$T/ct"   # mac_in = iv(16) + ct
openssl enc -d -aes-256-cbc -K "$KE" -iv "$IV" -in "$T/ct" -out "$OUT"
echo "descifrado OK"
