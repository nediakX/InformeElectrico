-- ============================================================================
-- InfoElec – plantillas de cotización, registro de envíos por correo y
-- avisos de calibración. Ejecutar en Supabase → SQL Editor. Idempotente.
-- (Las firmas de clientes no necesitan tablas: se guardan dentro del informe
--  y de la cotización, y la imagen en Storage.)
-- ============================================================================

begin;

-- 1) Plantillas de cotización propias de cada usuario --------------------------
create table if not exists public.quote_templates (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 120),
  description text not null default '',
  lines       jsonb not null default '[]'::jsonb,
  scope       jsonb not null default '[]'::jsonb,
  exclusions  jsonb not null default '[]'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists quote_templates_user_id_idx on public.quote_templates (user_id);

drop trigger if exists quote_templates_touch_updated_at on public.quote_templates;
create trigger quote_templates_touch_updated_at before update on public.quote_templates
  for each row execute function public.touch_updated_at();   -- definida en 20261001_mejoras.sql

alter table public.quote_templates enable row level security;
revoke all on table public.quote_templates from anon;
grant select, insert, update, delete on table public.quote_templates to authenticated;

drop policy if exists "quote_templates_own" on public.quote_templates;
create policy "quote_templates_own" on public.quote_templates for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 2) Registro de documentos enviados por correo ---------------------------------
-- Lo escribe solo la función send-document (clave de servicio); cada usuario
-- puede leer únicamente sus propios envíos.
create table if not exists public.document_sends (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  kind         text not null check (kind in ('informe', 'cotizacion')),
  report_id    uuid references public.reports (id) on delete set null,
  quote_id     uuid references public.quotes (id) on delete set null,
  recipients   text[] not null,
  subject      text not null,
  filename     text not null,
  provider_id  text,
  sent_at      timestamptz not null default now()
);
create index if not exists document_sends_user_idx on public.document_sends (user_id, sent_at desc);
create index if not exists document_sends_report_idx on public.document_sends (report_id);
create index if not exists document_sends_quote_idx on public.document_sends (quote_id);

alter table public.document_sends enable row level security;
revoke all on table public.document_sends from anon, authenticated;
grant select on table public.document_sends to authenticated;

drop policy if exists "document_sends_select_own" on public.document_sends;
create policy "document_sends_select_own" on public.document_sends for select to authenticated
  using ((select auth.uid()) = user_id);

-- 3) Avisos de calibración: recuerda a qué fecha de calibración ya se avisó ------
alter table public.instruments add column if not exists calibration_reminder_for date;

commit;

notify pgrst, 'reload schema';

-- ============================================================================
-- 4) Programación diaria del aviso de calibración (ejecutar APARTE, una vez,
--    después de desplegar la función calibration-reminders).
--
--    a) Database → Extensions: activar pg_cron y pg_net.
--    b) Guardar en Vault el secreto compartido con la función (el mismo valor
--       que el secret CRON_SECRET de Edge Functions). Reemplaza el texto:
--
--       select vault.create_secret('ESCRIBE-AQUI-UN-SECRETO-LARGO', 'cron_secret');
--
--    c) Programar la ejecución diaria a las 08:00 de Chile (12:00 UTC):
--
--       select cron.schedule(
--         'calibration-reminders',
--         '0 12 * * *',
--         $$
--         select net.http_post(
--           url     := 'https://hjvpkxqghgwqgbbbiduq.supabase.co/functions/v1/calibration-reminders',
--           headers := jsonb_build_object(
--             'Content-Type', 'application/json',
--             'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
--           ),
--           body    := '{}'::jsonb
--         );
--         $$
--       );
-- ============================================================================
