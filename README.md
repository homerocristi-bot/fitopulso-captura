# FitoPulso Captura

App web instalable (PWA) para capturar en terreno **sin conexión**: dictado con audio original, fotos, nota escrita y GPS,
por predio y sector, con borrador estructurado para revisar.

Este repositorio es público: **no contiene predios ni datos reales**. Los predios reales llegan al teléfono en un archivo de ficha
(`fitopulso-ficha-v1`, generado desde las identidades canónicas del núcleo) que se carga una vez en la app y queda solo en el teléfono.

## Qué hace
- Graba audio directo con el micrófono (MediaRecorder) y, si el teléfono lo permite, muestra texto en vivo. El audio original se guarda siempre.
- Fotos con la cámara del sistema o dentro de la app, de la galería o recibidas (WhatsApp, correo).
- Contexto por archivo (2026.12.10-1): cada dictado y foto tomada en la app guarda su hora, GPS y precisión de ese momento y el predio/sector
  elegido entonces. A una foto importada no se le asigna el GPS del momento de incorporarla; se conserva lo que trae su EXIF.
  Sin GPS se guarda igual, rotulado «sin GPS».
- Toque (2026.12.11-1): un botón bajo Dictar/Foto («Revisé trampa» por defecto) registra un evento con un toque: acción, hora, GPS y
  predio/sector elegidos en ese momento, sin texto ni conexión. Un toque por error se anula con una capa nueva (no se borra).
  La ficha de predios puede traer otras acciones (`acciones: [{id, n}]`, máximo 6).
- Guarda cada original en IndexedDB direccionado por su huella SHA-256, lo relee y verifica antes de confirmar.
- Borrador por reglas (cultivo: tomate) hecho en el teléfono, sin conexión; las dudas quedan marcadas. Transcripciones, lecturas y revisiones son capas nuevas: el original no se modifica.
- Respaldo: paquete .zip con originales intactos, registros y `SHA256SUMS` (verificable con `sha256sum -c`). Recuperación desde paquete con verificación de cada huella; un paquete alterado se rechaza.
- Respaldo automático cifrado (2026.12.11-2, NG-RES-2): con el teléfono vinculado una vez (enlace `#vincular=…`), los registros nuevos
  se empaquetan solos, se cifran en el teléfono con el certificado público de respaldos (formato FPC2: RSA-4096 + AES-256 + HMAC)
  y se suben a un tránsito cuando hay señal; sin señal quedan en cola. El PC del Director los baja, verifica y descifra
  (`herramientas/descifrar_fpc2.sh`, openssl) y recién entonces se borran del tránsito. La app muestra cuántos ya están verificados en el PC.
- Sincronización opcional con un servidor que cumple el contrato de `sync.js` (referencia: `servidor/servidor-prueba.mjs`).
- Transcripción con Whisper local en un PC: `herramientas/transcribir_paquete.py` agrega la transcripción al paquete y la app la reimporta.

## Probar
```
python3 -m http.server 8080          # servir la app
node pruebas/e2e.cjs                 # prueba de extremo a extremo (Playwright + Chromium, micrófono y cámara simulados)
node pruebas/d2.cjs <dir-version-anterior> [salida]   # ficha, contexto por archivo y actualización sin perder datos
node pruebas/toque.cjs <dir-version-anterior> [salida]  # evento de un toque, anulación, sin GPS/señal, respaldo y recuperación
node pruebas/transito.cjs [salida]   # respaldo automático cifrado con clave y tránsito de prueba
node pruebas/casos-reales.cjs        # reglas de tomate con los dictados reales transcritos (sin audio ni foto)
node pruebas/franja.cjs [salida]     # franja fija con predio y sector arriba, botón fijo «Guardar en el teléfono» abajo
node pruebas/jornada.cjs [salida]    # sin predio por defecto, aviso si el GPS no coincide con el predio, pantalla de la jornada + historial
```

## Control automático de pruebas

`.github/workflows/pruebas.yml` corre todas las pruebas anteriores en GitHub Actions en cada rama y pull request
(la versión anterior para las pruebas de actualización se toma de `main`). Un cambio pasa a `main` —que publica la app— solo con ese control en verde.

## Jornada (2026.12.15-1)

- **Sin predio por defecto.** Al abrir la app en un día nuevo, o al cargar una ficha, no hay predio elegido; sin elegirlo no se guarda ni se registra un toque. Dentro del mismo día la elección se mantiene.
- **Aviso de lugar.** Antes de guardar, si el GPS del momento está a más de 20 km de donde se ha registrado antes ese predio (mediana de los GPS de sus registros, o `ubicacion` de la ficha si la trae), la app pregunta: guardar en el predio sugerido, guardar igual (queda anotado en `captura.aviso_lugar`) o elegir otro. Sin GPS o sin historia del predio no avisa; «Otro predio» nunca avisa.
- **Pantalla de la jornada.** «Registros» muestra solo los de hoy; los anteriores quedan en «Jornadas anteriores», cerrado y agrupado por día, y se dibujan solo al abrirlo.

## Franja y botón fijos (2026.12.16-1)

- **Franja arriba, siempre a la vista**: «Trabajando en <predio> · <sector>». Sin predio elegido va en color de aviso. Al tocarla vuelve a «1. Predio y sector».
- **Botón fijo de abajo = «Guardar en el teléfono»** (con el número de archivos de la captura en curso). Lleva la vista al mensaje del guardado, donde aparecen los avisos de predio o GPS. «Respaldar pendientes» pasó a «4. Respaldo y recuperación», porque el envío es automático.
