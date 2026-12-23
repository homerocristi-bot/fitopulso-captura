-- NG-FUE-1 · E2 · versión ADITIVA (reemplaza a 96_copias_consulta.sql, que no se aplicó).
-- Solo CREA objetos nuevos. No borra, no reemplaza ni quita permisos a nada existente:
--   sin DROP, sin CREATE OR REPLACE, sin UPDATE/DELETE de datos. app_fuentes (E1) queda igual.
-- Únicos REVOKE: sobre las funciones NUEVAS de este mismo archivo, para que no queden abiertas a todos (en PostgreSQL toda
-- función nueva nace ejecutable por PUBLIC; el privilegio por defecto del esquema public no lo impide). No afecta nada existente.
-- Si algún objeto ya existiera, la sentencia falla y la transacción entera se deshace (no sobrescribe).
-- En ng las tablas nuevas no tienen permisos salvo GRANT explícito.
begin;

-- 1. Registro de copias de consulta (solo agregar). Cada copia tiene SU huella y apunta a su original en ng.fuentes.
create table ng.copias_consulta (
  id bigint generated always as identity primary key,
  sha_original text not null references ng.fuentes (sha256),
  sha_copia text not null check (sha_copia ~ '^[0-9a-f]{64}$'),
  bucket text not null default 'consulta',
  ruta text not null,
  bytes bigint not null check (bytes > 0),
  reducida boolean not null default false,
  mime text,
  temporal_hasta timestamptz,             -- null = permanente (PDF aprobados); con fecha = original pedido a demanda
  creado timestamptz not null default now(),
  autor text not null default 'pc');
create index copias_consulta_original on ng.copias_consulta (sha_original, creado desc);
create index copias_consulta_ruta on ng.copias_consulta (bucket, ruta);
create trigger solo_agregar before delete or update on ng.copias_consulta for each row execute function ng.rechazar();
create trigger sin_truncate before truncate on ng.copias_consulta for each statement execute function ng.rechazar();
alter table ng.copias_consulta enable row level security;
-- ver una copia = poder ver su original (la RLS de ng.fuentes sigue los vínculos hasta los hechos visibles)
create policy ver on ng.copias_consulta for select to authenticated
  using (exists (select 1 from ng.fuentes f where f.sha256 = copias_consulta.sha_original));
grant select on ng.copias_consulta to authenticated;   -- solo lectura; nadie con sesión puede escribir

-- 2. Contenedor privado (sin enlaces públicos) y regla de lectura: solo copias registradas, vigentes y de originales visibles.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('consulta', 'consulta', false, 20971520, array['application/pdf']);   -- por ahora solo PDF aprobados
create policy consulta_leer on storage.objects for select to authenticated using (
  bucket_id = 'consulta' and exists (select 1 from ng.copias_consulta c
    where c.bucket = 'consulta' and c.ruta = storage.objects.name and (c.temporal_hasta is null or c.temporal_hasta > now())));

-- 3. Lectura para la app (security invoker, RLS de quien entra): copia de consulta vigente de cada original del lugar.
create function public.app_copias_consulta(p_lugar text)
returns table (sha_original text, consulta jsonb)
language sql stable security invoker set search_path = '' as $$
  select distinct on (c.sha_original) c.sha_original,
         jsonb_build_object('bucket', c.bucket, 'ruta', c.ruta, 'sha256', c.sha_copia, 'bytes', c.bytes, 'reducida', c.reducida, 'hasta', ng.f(c.temporal_hasta))
  from ng.copias_consulta c
  where (c.temporal_hasta is null or c.temporal_hasta > now())
    and exists (select 1 from ng.vinculos v join ng.hechos h on h.id = v.de
                where v.a_fuente = c.sha_original and h.lugar_id = any (ng.lugares_bajo(array[p_lugar])))
  order by c.sha_original, c.creado desc $$;
revoke execute on function public.app_copias_consulta(text) from public, anon;
grant execute on function public.app_copias_consulta(text) to authenticated;

-- 4. Funciones SOLO para la función de subida «consulta» (clave de servicio). Nadie con sesión las puede ejecutar.
create function public.consulta_pendientes(p_limite int default 1)
returns table (sha256 text, nombre text, ruta text, bytes bigint)
language sql stable security definer set search_path = '' as $$
  -- PDF de informes APROBADOS (vinculados a un hecho documento/aprobación), con ruta completa en OneDrive, sin copia permanente.
  select f.sha256, f.nombre, f.copia, f.bytes from ng.fuentes f
  where lower(f.nombre) like '%.pdf' and f.copia like 'OneDrive/Documentos/%' and right(f.copia, 1) <> '/'
    and exists (select 1 from ng.vinculos v join ng.hechos h on h.id = v.de where v.a_fuente = f.sha256 and h.tipo in ('documento', 'aprobacion'))
    and not exists (select 1 from ng.copias_consulta c where c.sha_original = f.sha256 and c.temporal_hasta is null)
  order by f.capturado_en desc limit least(greatest(coalesce(p_limite, 1), 1), 200) $$;
create function public.consulta_original_existe(p_sha text) returns boolean
language sql stable security definer set search_path = '' as $$ select exists (select 1 from ng.fuentes where sha256 = p_sha) $$;
create function public.consulta_registrar(p_sha_original text, p_sha_copia text, p_ruta text, p_bytes bigint,
  p_reducida boolean, p_mime text, p_temporal_hasta timestamptz) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if p_temporal_hasta is null and exists (select 1 from ng.copias_consulta where sha_original = p_sha_original and ruta = p_ruta and temporal_hasta is null) then
    return 'ya_registrada'; end if;   -- sin duplicados
  insert into ng.copias_consulta (sha_original, sha_copia, bucket, ruta, bytes, reducida, mime, temporal_hasta, autor)
  values (p_sha_original, p_sha_copia, 'consulta', p_ruta, p_bytes, coalesce(p_reducida, false), p_mime, p_temporal_hasta, 'pc');
  return 'registrada';
end $$;
revoke execute on function public.consulta_pendientes(int), public.consulta_original_existe(text),
  public.consulta_registrar(text, text, text, bigint, boolean, text, timestamptz) from public, anon, authenticated;
grant execute on function public.consulta_pendientes(int), public.consulta_original_existe(text),
  public.consulta_registrar(text, text, text, bigint, boolean, text, timestamptz) to service_role;

commit;
