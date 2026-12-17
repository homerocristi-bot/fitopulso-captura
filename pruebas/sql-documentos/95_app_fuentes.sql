-- NG-FUE-1 · E1: documentos y originales de un predio o sector, para el panel «Documentos» de la ficha.
-- Solo lectura (security invoker): ng.fuentes se ve únicamente si está vinculada a un hecho que la persona puede ver (RLS).
-- No guarda ni copia nada. `consulta` = copia de consulta privada si existe (metadatos.consulta, etapa E2); si no, null.
create or replace function public.app_fuentes(p_lugar text, p_limite int default 300)
returns table (sha256 text, nombre text, tipo text, grupo text, fecha text, ruta text, bytes bigint,
               datos int, tipos text[], lugares text[], consulta jsonb, uri text)
language sql stable security invoker set search_path = '' as $$
  with v as (
    select v.a_fuente sha, h.id hid, h.tipo htipo, h.hecho_en, coalesce(l.codigo, l.nombre, '') lcod
    from ng.vinculos v join ng.hechos h on h.id = v.de left join ng.lugares l on l.id = h.lugar_id
    where v.a_fuente is not null and h.lugar_id = any (ng.lugares_bajo(array[p_lugar])) and h.tipo <> 'anulacion'),
  a as (
    select sha, count(distinct hid)::int n, max(hecho_en) ult, array_agg(distinct htipo order by htipo) tipos,
           array_agg(distinct lcod order by lcod) filter (where lcod <> '') lug
    from v group by sha)
  select f.sha256, f.nombre, f.tipo,
    case
      when f.tipo = 'foto' then 'foto'
      when f.tipo = 'audio' then 'audio'
      when f.tipo in ('paquete', 'correcciones', 'respaldo_captura') then 'datos'
      when lower(f.nombre) like '%.pdf' and a.tipos && array['documento', 'aprobacion', 'recomendacion'] then 'informe'
      when lower(f.nombre) like '%.pdf' and 'analisis' = any (a.tipos) then 'analisis'
      when lower(f.nombre) ~ '\.(xlsx|xlsm|xls|csv)$' then 'planilla'
      when lower(f.nombre) like '%.json' then 'datos'
      else 'documento' end,
    ng.f(coalesce(a.ult, f.cubre_hasta, f.capturado_en)), f.copia, f.bytes, a.n, a.tipos, coalesce(a.lug, '{}'),
    case when jsonb_typeof(f.metadatos->'consulta') = 'object' then f.metadatos->'consulta' end, nullif(f.uri, '')
  from a join ng.fuentes f on f.sha256 = a.sha
  order by coalesce(a.ult, f.cubre_hasta, f.capturado_en) desc, f.nombre
  limit least(greatest(coalesce(p_limite, 300), 1), 1000) $$;

revoke all on function public.app_fuentes(text, int) from public, anon;
grant execute on function public.app_fuentes(text, int) to authenticated;
