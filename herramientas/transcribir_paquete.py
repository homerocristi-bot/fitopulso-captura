#!/usr/bin/env python3
"""Transcribe con Whisper local (sin costo) los audios originales de un paquete de FitoPulso Captura.

Uso:
  python transcribir_paquete.py respaldo.zip                 # modelo medium (faster-whisper u openai-whisper)
  python transcribir_paquete.py respaldo.zip --modelo small
  python transcribir_paquete.py respaldo.zip --motor prueba  # sin Whisper, para pruebas automáticas

Produce <respaldo>-transcrito.zip. Los originales no se tocan: cada transcripción se agrega como capa nueva
(motor, huella del texto y huella del audio de origen). Al recuperar ese paquete en la app, se preparan los borradores.
"""
import argparse, datetime, hashlib, io, json, os, sys, tempfile, zipfile

sha = lambda b: hashlib.sha256(b).hexdigest()
PROMPT = "Asesoría agronómica en tomate: desbrote, deshoje, polilla del tomate, mosquita blanca, Brix, conductividad, riego, invernadero."


def a_wav(ruta):
    """Convierte a WAV 16 kHz con ffmpeg si está disponible (PyAV no lee AMR de la grabadora del teléfono).
    La conversión es una copia de trabajo: el original del paquete no se toca."""
    import shutil, subprocess
    if not shutil.which("ffmpeg"): return ruta
    salida = ruta + ".16k.wav"
    r = subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", ruta, "-ac", "1", "-ar", "16000", salida])
    return salida if r.returncode == 0 else ruta


def cargar_motor(nombre, modelo):
    if nombre == "prueba":
        return lambda ruta: "transcripción de prueba del audio " + os.path.basename(ruta)[:12], "prueba"
    try:
        from faster_whisper import WhisperModel
        m = WhisperModel(modelo, device="cpu", compute_type="int8")
        def t(ruta):
            segs, _ = m.transcribe(ruta, language="es", initial_prompt=PROMPT, vad_filter=True)
            return " ".join(s.text.strip() for s in segs).strip()
        return t, f"faster-whisper {modelo} (PC local)"
    except ImportError:
        import whisper  # openai-whisper
        m = whisper.load_model(modelo)
        return (lambda ruta: m.transcribe(ruta, language="es", initial_prompt=PROMPT)["text"].strip()), f"whisper {modelo} (PC local)"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("paquete"); ap.add_argument("--modelo", default="medium"); ap.add_argument("--motor", default="whisper")
    ap.add_argument("--salida"); ap.add_argument("--forzar", action="store_true", help="transcribir también audios que ya tienen transcripción")
    a = ap.parse_args()
    z = zipfile.ZipFile(a.paquete)
    archivos = {i.filename: z.read(i.filename) for i in z.infolist()}
    # verificación previa: nada se transcribe de un paquete alterado
    for linea in archivos.get("SHA256SUMS", b"").decode().splitlines():
        h, _, nombre = linea.partition("  ")
        if nombre and sha(archivos[nombre]) != h:
            sys.exit(f"Paquete alterado: {nombre} no coincide con su huella. No se transcribe.")
    originales = {n.split("/")[1].split(".")[0]: n for n in archivos if n.startswith("originales/")}
    transcribir, motor = cargar_motor(a.motor, a.modelo)
    n = 0
    with tempfile.TemporaryDirectory() as tmp:
        for nombre in sorted(archivos):
            if not nombre.startswith("registros/"): continue
            r = json.loads(archivos[nombre])
            hechos = {t.get("audio_sha256") for t in r.get("transcripciones", []) if (motor in t.get("motor", "") if a.forzar else True)}
            for arc in r["original"]["archivos"]:
                if arc["tipo"] != "audio" or arc["sha256"] in hechos: continue
                ruta = os.path.join(tmp, os.path.basename(originales[arc["sha256"]]))
                with open(ruta, "wb") as f: f.write(archivos[originales[arc["sha256"]]])
                texto = transcribir(a_wav(ruta))
                if not texto: continue
                r.setdefault("transcripciones", []).append({
                    "texto": texto, "sha256": sha(texto.encode("utf-8")), "motor": motor, "audio_sha256": arc["sha256"],
                    "creado": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")})
                r["rev"] = r.get("rev", 1) + 1; n += 1
                print(f"✓ {r['sector']['n']} · {arc['sha256'][:10]}… → {texto[:80]}")
            archivos[nombre] = json.dumps(r, ensure_ascii=False, indent=1).encode("utf-8")
    man = json.loads(archivos["manifiesto.json"]); man["transcrito_con"] = motor; man["creado"] = datetime.datetime.now(datetime.timezone.utc).isoformat()
    archivos["manifiesto.json"] = json.dumps(man, ensure_ascii=False, indent=1).encode("utf-8")
    archivos.pop("SHA256SUMS", None)
    orden = ["manifiesto.json"] + sorted(k for k in archivos if k not in ("manifiesto.json", "LEEME.txt"))
    sums = "".join(f"{sha(archivos[k])}  {k}\n" for k in orden)
    salida = a.salida or a.paquete.replace(".zip", "") + "-transcrito.zip"
    with zipfile.ZipFile(salida, "w", zipfile.ZIP_STORED) as out:
        for k in orden: out.writestr(k, archivos[k])
        out.writestr("SHA256SUMS", sums)
        if "LEEME.txt" in archivos: out.writestr("LEEME.txt", archivos["LEEME.txt"])
    print(f"{n} audio(s) transcritos con {motor} → {salida}")


if __name__ == "__main__":
    main()
