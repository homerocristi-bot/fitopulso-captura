-- NG-ENT-1 etapa 1 · Análisis SINTÉTICOS para probar el panel «Análisis» de la ficha (sobre ngl de NG-INT-3:
-- org-t/pd-t con sectores s1, s2, s7, s10; org-x/pd-x ajeno). Se cargan en una copia aparte (ngla) para no cambiar
-- los conteos de las demás pruebas. Incluye: serie de suelo en S1 (evolución), corrección confirmada con su valor
-- original, año deducido, valor dudoso, análisis de todo el predio, submuestra y un análisis de otra organización.
insert into ng.fuentes (sha256, nombre, tipo, copia) values (repeat('a',64), 'informe_lab_sintetico.pdf', 'documento', 'analisis/x.pdf') on conflict do nothing;
insert into ng.hechos (id, org_id, lugar_id, tipo, etapa, naturaleza, hecho_en, autor, origen, datos, texto) values
 ('an-s1-a', 'org-t','s1','analisis',null,'original','2025-10-02T12:00Z','asesor','instrumento',
   '{"clase":"suelo","muestreado_en":"2025-10-02","parametros":{"pH":{"valor":7.4,"unidad":""},"CE":{"valor":1.2,"unidad":"dS/m"},"NO3":{"valor":80,"unidad":"ppm"}}}','suelo S1 oct'),
 ('an-s1-b', 'org-t','s1','analisis',null,'original','2026-04-15T12:00Z','asesor','instrumento',
   '{"clase":"suelo","muestreado_en_deducido":"2026-04-15","anio_confirmado":false,"tiempo":{"referido_en":"2026-04-15T12:00:00Z","certeza":"deducido","expresion":"15-abr"},"parametros":{"pH":{"valor":7.2,"unidad":""},"CE":{"valor":0.9,"unidad":"dS/m"},"NO3":{"valor":120,"unidad":"ppm"}}}','suelo S1 abr'),
 ('an-s1-c', 'org-t','s1','analisis',null,'original','2026-11-24T12:00Z','asesor','instrumento',
   '{"clase":"suelo","muestreado_en":"2026-11-24","parametros":{"pH":{"valor":71,"unidad":""},"CE":{"valor":0.6,"unidad":"dS/m"},"NO3":{"valor":95,"unidad":"ppm"}}}','suelo S1 nov con error'),
 ('an-s1-c:rev', 'org-t','s1','analisis',null,'original','2026-11-24T12:00Z','asesor','persona',
   '{"clase":"suelo","muestreado_en":"2026-11-24","parametros":{"pH":{"valor":7.1,"unidad":""},"CE":{"valor":0.6,"unidad":"dS/m"},"NO3":{"valor":95,"unidad":"ppm"}},"correccion":{"corrige":"an-s1-c","motivo":"coma omitida","cambios":[{"parametro":"pH","valor_original":71,"valor_corregido":7.1}]}}','corrección'),
 ('an-s2-lam', 'org-t','s2','analisis',null,'original','2026-03-10T12:00Z','asesor','instrumento',
   '{"clase":"savia_lam","muestreado_en_deducido":"2026-03-10","anio_confirmado":false,"tiempo":{"referido_en":"2026-03-10T12:00:00Z","certeza":"deducido","expresion":"10-mar"},"parametros":{"NO3":{"valor":13.11,"unidad":"ppm"},"K":{"valor":3200,"unidad":"ppm"}}}','lámina S2'),
 ('an-s2-lam:dudoso', 'org-t','s2','interpretacion',null,'interpretacion','2026-12-16T01:20Z','asesor','persona',
   '{"clase":"calidad_dato","estado":"dudoso","parametros":["NO3"],"motivo":"fuera de rango"}','dudoso'),
 ('an-s7-m2', 'org-t','s7','analisis',null,'original','2026-05-05T12:00Z','asesor','instrumento',
   '{"clase":"savia_ecp","muestreado_en":"2026-05-05","submuestra":{"n":2,"texto":"variedad B"},"parametros":{"NO3":{"valor":900,"unidad":"ppm"},"K":{"valor":4100,"unidad":"ppm"},"Brix":{"valor":5.2,"unidad":"°Bx"}}}','pecíolo S7 m2'),
 ('an-agua', 'org-t','pd-t','analisis',null,'original','2026-02-01T12:00Z','asesor','instrumento',
   '{"clase":"agua","muestreado_en":"2026-02-01","parametros":{"CE":{"valor":1.1,"unidad":"dS/m"},"Cl":{"valor":180,"unidad":"ppm"}}}','agua predio'),
 ('an-x', 'org-x','pd-x','analisis',null,'original','2026-02-01T12:00Z','asesor','instrumento',
   '{"clase":"suelo","muestreado_en":"2026-02-01","parametros":{"pH":{"valor":6,"unidad":""}}}','ajeno');
insert into ng.vinculos (de, relacion, a_hecho, autor) values
 ('an-s1-c:rev','reemplaza','an-s1-c','asesor'), ('an-s1-c:rev','se_basa_en','an-s1-c','asesor'), ('an-s2-lam:dudoso','se_basa_en','an-s2-lam','asesor');
insert into ng.vinculos (de, relacion, a_fuente, autor) values ('an-s1-a','evidencia',repeat('a',64),'asesor');
