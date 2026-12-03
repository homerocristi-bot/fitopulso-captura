# FitoPulso Captura (demo PFM-1, tramo 3)

App web instalable (PWA) para capturar en terreno **sin conexión**: dictado con audio original, fotos, nota escrita y GPS,
por predio y sector, con borrador estructurado para revisar. **Solo datos sintéticos.**

## Qué hace
- Graba audio directo con el micrófono (MediaRecorder) y, si el teléfono lo permite, muestra texto en vivo. El audio original se guarda siempre.
- Fotos con la cámara del sistema o dentro de la app.
- Guarda cada original en IndexedDB direccionado por su huella SHA-256, lo relee y verifica antes de confirmar.
- Borrador por reglas (cultivo: tomate) hecho en el teléfono, sin conexión; las dudas quedan marcadas. Transcripciones, lecturas y revisiones son capas nuevas: el original no se modifica.
- Respaldo: paquete .zip con originales intactos, registros y `SHA256SUMS` (verificable con `sha256sum -c`). Recuperación desde paquete con verificación de cada huella; un paquete alterado se rechaza.
- Sincronización opcional con un servidor que cumple el contrato de `sync.js` (referencia: `servidor/servidor-prueba.mjs`).
- Transcripción con Whisper local en un PC: `herramientas/transcribir_paquete.py` agrega la transcripción al paquete y la app la reimporta.

## Probar
```
python3 -m http.server 8080          # servir la app
node pruebas/e2e.cjs                 # prueba de extremo a extremo (Playwright + Chromium, micrófono y cámara simulados)
node pruebas/casos-reales.cjs        # reglas de tomate con los dictados reales transcritos (sin audio ni foto)
```
