begin;
-- Datos SINTÉTICOS para probar app_fuentes / panel Documentos (sobre datos_prueba.sql de NG-INT-3).
insert into ng.fuentes (sha256, nombre, tipo, copia, bytes, metadatos) values
 ('aaaa000000000000000000000000000000000000000000000000000000000001','Informe de visita 09-12.pdf','documento','OneDrive/Documentos/FitoPulso_NG/informes_agronomicos/2026-12-09_jornada/Prueba/Informe de visita 09-12.pdf',210000,'{}'),
 ('aaaa000000000000000000000000000000000000000000000000000000000002','suelo_S2_lab.pdf','documento','OneDrive/Documentos/FitoPulso_NG/analisis/Prueba/suelo_S2_lab.pdf',90000,'{}'),
 ('aaaa000000000000000000000000000000000000000000000000000000000003','Analisis prueba.xlsx','documento','OneDrive/Documentos/FitoPulso_NG/analisis/Prueba/Analisis prueba.xlsx',40000,'{}'),
 ('aaaa000000000000000000000000000000000000000000000000000000000004','foto_S2.jpg','foto','OneDrive/Documentos/FitoPulso_NG/captura/Prueba/foto_S2.jpg',3100000,
   '{"consulta":{"ruta":"org-t/aaaa0004.jpg","sha256":"bbbb000000000000000000000000000000000000000000000000000000000004","bytes":180000,"reducida":true}}'),
 ('aaaa000000000000000000000000000000000000000000000000000000000005','dictado-S7.webm','audio','OneDrive/Documentos/FitoPulso_NG/captura/Prueba/dictado-S7.webm',60000,'{}'),
 ('aaaa000000000000000000000000000000000000000000000000000000000006','paquete_prueba.json','paquete','OneDrive/Documentos/FitoPulso_NG/informes_agronomicos/Prueba/paquete_prueba.json',8000,'{}'),
 ('ffff000000000000000000000000000000000000000000000000000000000009','Informe ajeno.pdf','documento','OneDrive/Documentos/FitoPulso_NG/ajeno/Informe ajeno.pdf',100,'{}');
insert into ng.hechos (id, org_id, lugar_id, tipo, naturaleza, hecho_en, recibido, autor, origen, datos, texto) values
 ('h-an-s2','org-t','s2','analisis','original','2026-11-25','2026-11-26','u-ase','persona','{"clase":"suelo"}','Análisis de suelo S2');
insert into ng.vinculos (de, relacion, a_fuente, autor) values
 ('h-doc','evidencia','aaaa000000000000000000000000000000000000000000000000000000000001','u-ase'),
 ('h-rec1','evidencia','aaaa000000000000000000000000000000000000000000000000000000000001','u-ase'),
 ('h-an-s2','evidencia','aaaa000000000000000000000000000000000000000000000000000000000002','u-ase'),
 ('h-an-s2','evidencia','aaaa000000000000000000000000000000000000000000000000000000000003','u-ase'),
 ('h-obs-nuevo','evidencia','aaaa000000000000000000000000000000000000000000000000000000000004','u-enc'),
 ('h-obs-viejo','evidencia','aaaa000000000000000000000000000000000000000000000000000000000005','u-ase'),
 ('h-rec1','evidencia','aaaa000000000000000000000000000000000000000000000000000000000006','u-ase'),
 ('h-x','evidencia','ffff000000000000000000000000000000000000000000000000000000000009','u-x');
commit;
