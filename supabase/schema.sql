-- =============================================================================
-- SUPER CLEAN AUTOLAVADO — Esquema PostgreSQL listo para Supabase
-- Ejecuta este script en el SQL Editor de tu proyecto Supabase.
-- =============================================================================

create extension if not exists "pgcrypto";

-- 1. Perfiles y roles (vinculado a auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  role text not null default 'operador' check (role in ('operador', 'administrador')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Catálogo de servicios y precios por tipo de vehículo
create table if not exists public.services (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  description text not null default '',
  duration_min integer not null default 30,
  prices jsonb not null default '{"auto": 25000, "suv": 35000, "moto": 15000}'::jsonb,
  available_for jsonb not null default '{"auto": true, "suv": true, "moto": true}'::jsonb,
  commission_percent numeric(5, 2) not null default 40,
  active boolean not null default true,
  is_basic_reward_eligible boolean not null default false,
  created_at timestamptz not null default now()
);

-- 2.1 Operadores / personal de lavado
create table if not exists public.operators (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  phone text not null default '',
  specialty text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 2.2 Préstamos / adelantos de operadores
create table if not exists public.operator_loans (
  id text primary key default gen_random_uuid()::text,
  operator_id text not null references public.operators (id) on delete cascade,
  operator_name text not null,
  amount numeric(12, 2) not null check (amount > 0),
  paid_amount numeric(12, 2) not null default 0 check (paid_amount >= 0),
  payments jsonb not null default '[]'::jsonb,
  reason text not null default '',
  date timestamptz not null default now(),
  status text not null default 'pendiente' check (status in ('pendiente', 'descontado')),
  settled_at timestamptz,
  settlement_id text,
  created_by_role text not null default 'operador' check (created_by_role in ('operador', 'administrador')),
  created_at timestamptz not null default now()
);

-- 2.3 Liquidaciones de operadores
create table if not exists public.operator_settlements (
  id text primary key default gen_random_uuid()::text,
  operator_id text not null references public.operators (id) on delete cascade,
  operator_name text not null,
  period_start timestamptz not null,
  period_end timestamptz not null,
  services_count integer not null default 0,
  gross_services_total numeric(12, 2) not null default 0,
  commission_total numeric(12, 2) not null default 0,
  loans_deducted numeric(12, 2) not null default 0,
  loan_ids jsonb not null default '[]'::jsonb,
  loan_deductions jsonb not null default '[]'::jsonb,
  net_payable numeric(12, 2) not null default 0,
  service_percentages jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- 3. Clientes / Fidelización por placa
create table if not exists public.customers (
  plate text primary key,
  name text not null,
  phone text not null,
  vehicle_type text not null check (vehicle_type in ('auto', 'suv', 'moto')),
  paid_visits integer not null default 0,
  redeemed_rewards integer not null default 0,
  total_spent numeric(12, 2) not null default 0,
  last_visit_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

-- 4. Cupones y promociones
create table if not exists public.coupons (
  id text primary key default gen_random_uuid()::text,
  code text unique not null,
  description text not null default '',
  discount_type text not null check (discount_type in ('percent', 'fixed')),
  discount_value numeric(12, 2) not null check (discount_value > 0),
  min_amount numeric(12, 2) not null default 0,
  max_uses integer,
  used_count integer not null default 0,
  expires_at date,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 5. Órdenes / Registros de lavado
create table if not exists public.orders (
  id text primary key,
  plate text not null references public.customers (plate) on update cascade,
  customer_name text not null,
  customer_phone text not null,
  vehicle_type text not null check (vehicle_type in ('auto', 'suv', 'moto')),
  items jsonb not null default '[]'::jsonb,
  subtotal numeric(12, 2) not null default 0,
  coupon_code text,
  coupon_discount numeric(12, 2) not null default 0,
  loyalty_redeemed boolean not null default false,
  loyalty_discount numeric(12, 2) not null default 0,
  total numeric(12, 2) not null default 0,
  payment_method text not null check (payment_method in ('efectivo', 'transferencia', 'tarjeta')),
  status text not null default 'en_espera' check (status in ('en_espera', 'lavando', 'listo', 'entregado')),
  assigned_operator_id text references public.operators (id) on delete set null,
  assigned_operator_name text,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  delivered_at timestamptz
);

create index if not exists idx_orders_created_at on public.orders (created_at desc);
create index if not exists idx_orders_status on public.orders (status);
create index if not exists idx_orders_plate on public.orders (plate);

-- 6. Configuración global del negocio
create table if not exists public.app_settings (
  id integer primary key default 1 check (id = 1),
  business_name text not null default 'Super Clean Autolavado',
  tagline text not null default 'Car Wash & Detailing',
  country_code text not null default '57',
  currency_code text not null default 'COP',
  currency_locale text not null default 'es-CO',
  whatsapp_template text not null,
  loyalty_visits_required integer not null default 5,
  loyalty_reward_type text not null default 'free_basic' check (loyalty_reward_type in ('free_basic', 'percent', 'fixed')),
  loyalty_reward_value numeric(12, 2) not null default 100,
  updated_at timestamptz not null default now()
);

-- =============================================================================
-- Row Level Security (RLS)
-- Activa estas políticas cuando conectes Supabase Auth en producción.
-- =============================================================================
alter table public.profiles enable row level security;
alter table public.services enable row level security;
alter table public.operators enable row level security;
alter table public.operator_loans enable row level security;
alter table public.operator_settlements enable row level security;
alter table public.customers enable row level security;
alter table public.coupons enable row level security;
alter table public.orders enable row level security;
alter table public.app_settings enable row level security;

-- Helper para verificar si el usuario actual es administrador
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'administrador'
  );
$$;

-- Políticas de perfiles
create policy "Usuarios ven su perfil" on public.profiles
  for select using (auth.uid() = id or public.is_admin());

-- Servicios: todos los autenticados leen; solo admin modifica
create policy "Autenticados leen servicios" on public.services
  for select using (auth.role() = 'authenticated');
create policy "Admin gestiona servicios" on public.services
  for all using (public.is_admin()) with check (public.is_admin());

-- Operadores: todos los autenticados leen; solo admin modifica
create policy "Autenticados leen operadores" on public.operators
  for select using (auth.role() = 'authenticated');
create policy "Admin gestiona operadores" on public.operators
  for all using (public.is_admin()) with check (public.is_admin());

-- Préstamos: autenticados leen/crean; solo admin actualiza/elimina
create policy "Autenticados leen prestamos" on public.operator_loans
  for select using (auth.role() = 'authenticated');
create policy "Autenticados registran prestamos" on public.operator_loans
  for insert with check (auth.role() = 'authenticated');
create policy "Admin actualiza prestamos" on public.operator_loans
  for update using (public.is_admin());
create policy "Admin elimina prestamos" on public.operator_loans
  for delete using (public.is_admin());

-- Liquidaciones: solo admin
create policy "Admin gestiona liquidaciones" on public.operator_settlements
  for all using (public.is_admin()) with check (public.is_admin());

-- Clientes: autenticados leen/crean/actualizan; solo admin borra
create policy "Autenticados gestionan clientes" on public.customers
  for select using (auth.role() = 'authenticated');
create policy "Autenticados insertan clientes" on public.customers
  for insert with check (auth.role() = 'authenticated');
create policy "Autenticados actualizan clientes" on public.customers
  for update using (auth.role() = 'authenticated');
create policy "Admin elimina clientes" on public.customers
  for delete using (public.is_admin());

-- Cupones: autenticados leen; solo admin crea/edita/elimina
create policy "Autenticados leen cupones" on public.coupons
  for select using (auth.role() = 'authenticated');
create policy "Admin gestiona cupones" on public.coupons
  for all using (public.is_admin()) with check (public.is_admin());

-- Órdenes: autenticados leen/crean/actualizan; solo admin elimina
create policy "Autenticados leen ordenes" on public.orders
  for select using (auth.role() = 'authenticated');
create policy "Autenticados crean ordenes" on public.orders
  for insert with check (auth.role() = 'authenticated');
create policy "Autenticados actualizan ordenes" on public.orders
  for update using (auth.role() = 'authenticated');
create policy "Admin elimina ordenes" on public.orders
  for delete using (public.is_admin());

-- Configuración: todos leen; solo admin actualiza
create policy "Autenticados leen config" on public.app_settings
  for select using (auth.role() = 'authenticated');
create policy "Admin actualiza config" on public.app_settings
  for all using (public.is_admin()) with check (public.is_admin());

-- Trigger automático para crear perfil al registrarse un usuario en auth.users
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)),
    'operador'
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- RPC segura para que Operadores puedan incrementar el uso de un cupón al registrar una orden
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

-- Habilitar Supabase Realtime en todas las tablas operativas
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
