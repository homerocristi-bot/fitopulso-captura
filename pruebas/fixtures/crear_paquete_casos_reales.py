#!/usr/bin/env python3
"""Paquete de prueba fijo con los casos reales de NG-PFM-5: textos transcritos por Whisper medium de los dictados del director,
con audio SINTÉTICO (tonos) en lugar de su voz y sin la foto. Uso: python3 crear_paquete_casos_reales.py salida.zip"""
import hashlib, json, math, struct, sys, zipfile
sha = lambda b: hashlib.sha256(b).hexdigest()

def wav(seed, segundos=2):
    sr = 8000; n = sr * segundos
    data = b"".join(struct.pack("<h", int(8000 * math.sin(i / sr * 2 * math.pi * (300 + 37 * seed)))) for i in range(n))
    return b"RIFF" + struct.pack("<I", 36 + len(data)) + b"WAVEfmt " + struct.pack("<IHHIIHH", 16, 1, 1, sr, sr * 2, 2, 16) + b"data" + struct.pack("<I", len(data)) + data

T = "2026-12-03T23:3{}:00.000Z"
casos = [
    ("caso-s4", "p-tilos", {"id": "s4", "n": "Sector 4", "d": "Aire libre · tomate industrial · 2,0 ha"}, "", [
        "Se observa algunas presencias de polillas en los ápices.",
        "Presencia de maleza en los pasillos.",
        "Racimos simples y flores abortadas.",
        "El injierto está franqueándose. Se observa raíces sobre el injierto dentro del suelo.",
        "Muchos brotes, racimos, ocultos en el follaje, aborto floral."]),
    ("caso-s1", "p-tilos", {"id": "s1", "n": "Sector 1", "d": "Invernadero · tomate larga vida · 0,5 ha"}, "Se observa brotes muy grandes atraso", [
        "Revisando las flores se observa poco marcaje del abejorro, además las colmenas están cerradas."])]
archivos, regs = {}, []
for k, (rid, pid, sector, nota, textos) in enumerate(casos):
    arcs, trans = [], []
    for i, t in enumerate(textos):
        b = wav(k * 10 + i); h = sha(b); archivos[f"originales/{h}.wav"] = b
        arcs.append({"sha256": h, "tipo": "audio", "mime": "audio/wav", "nombre": f"dictado-{i+1}.wav", "bytes": len(b), "grabado_en_app": True})
        trans.append({"texto": t, "sha256": sha(t.encode()), "motor": "faster-whisper medium (PC local)", "audio_sha256": h, "creado": T.format(5 + k)})
    regs.append({"esquema": "fitopulso-captura/registro-v1", "id": rid, "rev": 2, "creado": T.format(4 + k), "modificado": T.format(5 + k), "dispositivo": "tel-prueba",
                 "predio": {"id": pid, "nombre": "Agrícola Los Tilos (sintético)"}, "sector": sector, "ubicacion": None,
                 "original": {"texto": nota, "sha256_texto": sha(nota.encode()), "archivos": arcs},
                 "transcripciones": trans, "lecturas": [], "revisiones": [], "sync": {}})
for r in regs: archivos[f"registros/{r['id']}.json"] = json.dumps(r, ensure_ascii=False, indent=1).encode()
man = {"formato": "fitopulso-paquete-v1", "app": "fixture NG-PFM-5", "creado": "2026-12-03T23:40:00Z", "registros": [{"id": r["id"], "rev": r["rev"]} for r in regs], "datos": "textos reales transcritos; audio sintético; sin foto"}
orden = ["manifiesto.json"] + sorted(archivos); archivos["manifiesto.json"] = json.dumps(man, ensure_ascii=False).encode()
with zipfile.ZipFile(sys.argv[1], "w", zipfile.ZIP_STORED) as z:
    for k in orden: z.writestr(k, archivos[k])
    z.writestr("SHA256SUMS", "".join(f"{sha(archivos[k])}  {k}\n" for k in orden))
print("ok", sys.argv[1])
