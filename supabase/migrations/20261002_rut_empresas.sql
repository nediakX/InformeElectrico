-- ============================================================================
-- InfoElec – consulta de RUT de empresas (razón social, giro, domicilio)
-- Ejecutar en Supabase → SQL Editor. Idempotente.
--
-- Las tablas solo las usa la función `rut-empresa` con la clave de servicio:
-- tienen RLS activo y ninguna política, así que el navegador no puede leerlas.
-- Solo se guardan datos públicos de personas jurídicas (fuente: SII).
-- ============================================================================

begin;

-- Caché por RUT: el mismo RUT no vuelve a gastar créditos durante 30 días.
create table if not exists public.company_lookup_cache (
  rut         text primary key,            -- formato 76543210-3
  data        jsonb not null,
  fetched_at  timestamptz not null default now()
);

-- Límite diario de consultas por usuario (evita que una cuenta agote los créditos).
create table if not exists public.company_lookup_usage (
  user_id  uuid not null references auth.users (id) on delete cascade,
  day      date not null default current_date,
  count    integer not null default 0 check (count >= 0),
  primary key (user_id, day)
);

alter table public.company_lookup_cache enable row level security;
alter table public.company_lookup_usage enable row level security;
revoke all on table public.company_lookup_cache from anon, authenticated;
revoke all on table public.company_lookup_usage from anon, authenticated;

-- Suma 1 al contador del día y devuelve el total (atómico, sin carreras).
create or replace function public.bump_company_lookup_usage(p_user uuid)
returns integer
language sql
security definer
set search_path = ''
as $$
  insert into public.company_lookup_usage as u (user_id, day, count)
  values (p_user, current_date, 1)
  on conflict (user_id, day) do update set count = u.count + 1
  returning count;
$$;

revoke all on function public.bump_company_lookup_usage(uuid) from public, anon, authenticated;
grant execute on function public.bump_company_lookup_usage(uuid) to service_role;

commit;

notify pgrst, 'reload schema';
