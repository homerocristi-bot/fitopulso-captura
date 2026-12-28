# FitoPulso NG (antes «FitoPulso Captura»)

**Una sola app**: la ficha de cada predio (lo que la base FitoPulso sabe de él) y la captura en terreno sin conexión, con un único acceso.
Es la misma app instalada de siempre, en la misma dirección: se actualiza con «Actualizar», sin reinstalar y sin mover los datos del teléfono.

## App única (NG-UNI, 2026.12.17-u1)
- **Una sola elección de predio y sector** (arriba, «1. Predio y sector») gobierna la captura y la ficha del predio; elegir un sector en la ficha lo elige también para la captura.
- **Ficha del predio** (`central.js`, `analisis.js`, `respuestas.js`, traídos de la app piloto sin cambios de fondo): Inicio del día, Buscar, Ficha con paneles
  (Resumen, Análisis, Línea de tiempo; Informes y Chat previstos), hoja para el encargado por WhatsApp y lector de sus respuestas. Solo LEE la base
  (`public.app_*`, con RLS); sin señal muestra lo último consultado, con su hora.
- **Acceso único** (`sesion.js`, compilado desde `fuente-sesion/` con el cliente de sesión de Supabase, sin base local ni sincronización): misma
  sesión que la app piloto. Sin sesión la captura y el respaldo funcionan completos.
- **Ficha de predios desde la base**: con sesión y señal se arma con `app_predios()` (mismos identificadores que el registro maestro) y queda en el
  teléfono para usarla sin señal. Se conservan los nombres y descripciones de la ficha anterior por identificador; lo que ya no viene de la base queda
  «retirado» (no se elige, no se borra); los predios sintéticos (`org-…`) no se muestran. El archivo .json sigue como respaldo.
- **Escritura en la base: ninguna.** Lo capturado sigue el camino probado: teléfono → tránsito cifrado → PC → puerta única `ng.incorporar_paquete`.
- **Seguridad sin señal entre usuarios**: las consultas guardadas llevan el usuario en la clave y se borran al salir; el teléfono tiene una dueña
  (la primera persona que entra) y otra persona no puede entrar sin antes borrar los datos del teléfono (Diagnóstico).
- Pruebas: `node pruebas/union.cjs <dir-version-anterior> [salida]` (actualización sin pérdida, sin señal, acceso, ficha desde la base, seguridad,
  reversión) y, con el núcleo local montado, `sh pruebas/correr-ficha.sh <puerto_pg> pruebas/central.cjs` (también `analisis.cjs` con
  `NUCLEO_DB=ngla`, y `respuestas.cjs`).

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

- **Suelo** (`suelo.js` y `suelo-calculo.js`, 2026.12.28-u19): panel de la ficha y botón «Suelo medido» en la captura. Lee el respaldo de Medir
  (`fitopulso_ng_paquete_v1`, nunca en este repositorio), separa terreno y bolsa, compara perfiles 10/20/30 cm entre dos visitas o dos puntos, y deja
  explorar textura y sales sin tocar lo medido. La CE del agua y la normalizada quedan como «pendientes de corregir». No escribe en la base.
- **Clima** (`clima.js`, 2026.12.28-u18): panel de la ficha y botón «Clima del predio» en la captura. Pronóstico exterior de MET Norway directo desde el
  teléfono (respeta su `Expires`, queda guardado para verlo sin señal), estaciones medidas desde un archivo privado `fitopulso-clima-v1` (nunca en este
  repositorio), clima modelado de NASA POWER a pedido, y Luna: fase, distancia y savia según el modelo 4D (hipótesis rotulada). No escribe en la base ni toca los registros.

## Probar
```
python3 -m http.server 8080          # servir la app
node pruebas/e2e.cjs                 # prueba de extremo a extremo (Playwright + Chromium, micrófono y cámara simulados)
node pruebas/d2.cjs <dir-version-anterior> [salida]   # ficha, contexto por archivo y actualización sin perder datos
node pruebas/toque.cjs <dir-version-anterior> [salida]  # evento de un toque, anulación, sin GPS/señal, respaldo y recuperación
node pruebas/suelo-calculo.cjs                 # fórmulas de suelo contra resultados sintéticos del motor de FitoPocket
node pruebas/suelo.cjs <dir-version-anterior> [salida]  # panel «Suelo» con un respaldo sintético de Medir
node pruebas/clima.cjs <dir-version-anterior> [salida]  # panel «Clima» con proveedores simulados
node pruebas/medir.cjs <dir-version-anterior> [salida]  # botón «Medir con FitoPocket» (abre Chrome) y actualización con capturas pendientes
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
