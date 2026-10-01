-- ============================================================================
-- InfoElec – mejoras de octubre 2026
-- Ejecutar una vez en Supabase → SQL Editor. Es idempotente (se puede re-ejecutar).
-- La app funciona sin esta migración (guarda localmente lo que falte), pero
-- con ella todo queda sincronizado en la nube y protegido con RLS.
--
-- Cómo aplicarla: Supabase → SQL Editor → New query → pegar TODO este archivo → Run.
-- Al terminar debe decir "Success. No rows returned". Luego recarga la app: lo que
-- estaba guardado solo en el dispositivo (cotizaciones, objetivo, alcance, etc.)
-- se sube automáticamente a la nube.
-- ============================================================================

begin;

-- 1) Informes: objetivo, alcance, nivel de tensión y datos técnicos -----------
alter table public.reports add column if not exists objective text;
alter table public.reports add column if not exists scope text;
alter table public.reports add column if not exists voltage_level text;
alter table public.reports add column if not exists details jsonb not null default '{}'::jsonb;

alter table public.reports drop constraint if exists reports_voltage_level_check;
alter table public.reports add constraint reports_voltage_level_check
  check (voltage_level is null or voltage_level in ('Baja tensión', 'Media tensión', 'Alta tensión'));

-- 2) Instrumentos: número de serie --------------------------------------------
alter table public.instruments add column if not exists serial_number text;

-- 3) Cotizaciones -------------------------------------------------------------
create table if not exists public.quotes (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  report_id   uuid not null references public.reports (id) on delete cascade,
  status      text not null default 'borrador' check (status in ('borrador', 'enviada', 'aceptada', 'rechazada')),
  data        jsonb not null,
  total       numeric(16, 0) not null default 0 check (total >= 0),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists quotes_user_id_idx on public.quotes (user_id);
create index if not exists quotes_report_id_idx on public.quotes (report_id);

-- Número de cotización único por usuario (evita duplicar el correlativo).
create unique index if not exists quotes_user_number_uidx on public.quotes (user_id, ((data ->> 'number')));

create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists quotes_touch_updated_at on public.quotes;
create trigger quotes_touch_updated_at before update on public.quotes
  for each row execute function public.touch_updated_at();

alter table public.quotes enable row level security;

-- Solo usuarios autenticados acceden a la tabla (siempre filtrado por RLS).
revoke all on table public.quotes from anon;
grant select, insert, update, delete on table public.quotes to authenticated;

drop policy if exists "quotes_select_own" on public.quotes;
create policy "quotes_select_own" on public.quotes for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "quotes_insert_own" on public.quotes;
create policy "quotes_insert_own" on public.quotes for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.reports r where r.id = report_id and r.user_id = (select auth.uid()))
  );

drop policy if exists "quotes_update_own" on public.quotes;
create policy "quotes_update_own" on public.quotes for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "quotes_delete_own" on public.quotes;
create policy "quotes_delete_own" on public.quotes for delete to authenticated
  using ((select auth.uid()) = user_id);

-- 4) Eliminación de cuenta (la usa "Mi perfil → Seguridad") -------------------
-- Borra los datos y el usuario autenticado. (Supabase no permite borrar
-- archivos de Storage por SQL; las fotos de la carpeta <uid>/ quedan huérfanas
-- y pueden limpiarse desde el panel de Storage si se desea.)
create or replace function public.delete_user()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'No autenticado';
  end if;
  delete from public.quotes where user_id = uid;
  delete from public.reports where user_id = uid;
  delete from public.instruments where user_id = uid;
  delete from public.profiles where id = uid;
  delete from auth.users where id = uid;
end;
$$;

revoke all on function public.delete_user() from public, anon;
grant execute on function public.delete_user() to authenticated;

-- 5) Storage: cada usuario solo escribe/borra en su carpeta -------------------
-- (Las URLs públicas siguen funcionando para que los informes muestren las fotos.)
drop policy if exists "report_photos_insert_own" on storage.objects;
create policy "report_photos_insert_own" on storage.objects for insert to authenticated
  with check (bucket_id = 'report-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "report_photos_update_own" on storage.objects;
create policy "report_photos_update_own" on storage.objects for update to authenticated
  using (bucket_id = 'report-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "report_photos_delete_own" on storage.objects;
create policy "report_photos_delete_own" on storage.objects for delete to authenticated
  using (bucket_id = 'report-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Límite de tamaño y tipos permitidos del bucket (las fotos se comprimen en el navegador).
update storage.buckets
   set file_size_limit = 10485760,
       allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif']
 where id = 'report-photos';

commit;

-- La API de Supabase (PostgREST) debe recargar el esquema para ver las columnas
-- y la tabla nuevas de inmediato.
notify pgrst, 'reload schema';

-- 6) Verificación recomendada --------------------------------------------------
-- Confirma que RLS está activo en todas las tablas de la app:
--   select relname, relrowsecurity from pg_class
--   where relname in ('reports', 'profiles', 'instruments', 'quotes');
