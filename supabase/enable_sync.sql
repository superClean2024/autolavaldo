-- =============================================================================
-- SUPER CLEAN AUTOLAVADO — Actualización incremental para habilitar sincronización completa
-- Ejecuta este script si YA habías ejecutado schema.sql anteriormente.
-- Es 100% seguro volver a ejecutarlo (idempotente).
-- =============================================================================

-- 1. Asegurar columna tagline en app_settings y columnas recientes en otras tablas
alter table public.app_settings
  add column if not exists tagline text not null default 'Centro de Lavado & Detailing';

alter table public.services
  add column if not exists available_for jsonb not null default '{"auto": true, "suv": true, "moto": true}'::jsonb;

alter table public.services
  add column if not exists commission_percent numeric(5, 2) not null default 40;

alter table public.operator_loans
  add column if not exists paid_amount numeric(12, 2) not null default 0;

alter table public.operator_loans
  add column if not exists payments jsonb not null default '[]'::jsonb;

alter table public.operator_settlements
  add column if not exists loan_deductions jsonb not null default '[]'::jsonb;

alter table public.orders
  add column if not exists assigned_operator_id text references public.operators (id) on delete set null;

alter table public.orders
  add column if not exists assigned_operator_name text;

-- 2. RPC segura para que Operadores incrementen used_count al aplicar un cupón
create or replace function public.increment_coupon_use(target_code text)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.role() <> 'authenticated' then
    raise exception 'No autorizado';
  end if;
  update public.coupons
  set used_count = used_count + 1
  where upper(code) = upper(target_code);
end;
$$;

grant execute on function public.increment_coupon_use(text) to authenticated;

-- 3. Habilitar Supabase Realtime para sincronización automática entre dispositivos
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'services',
    'operators',
    'operator_loans',
    'operator_settlements',
    'customers',
    'coupons',
    'orders',
    'app_settings'
  ]
  loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    exception
      when duplicate_object then null;
      when undefined_object then null;
    end;
  end loop;
end $$;
