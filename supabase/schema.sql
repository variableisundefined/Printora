create extension if not exists pgcrypto;

create table if not exists public.print_orders (
  id uuid primary key default gen_random_uuid(),
  order_number text unique not null,
  original_filename text not null,
  object_key text not null,
  mime_type text not null default 'application/pdf',
  file_size_bytes bigint not null,
  page_count integer not null,
  print_settings jsonb not null,
  amount_paise integer not null check (amount_paise > 0),
  currency text not null default 'INR',
  status text not null default 'payment_pending'
    check (status in ('payment_pending','payment_review','payment_rejected','paid','queued','printing','submitted','completed','failed','cancelled')),
  upi_transaction_ref text,
  payment_verified_by text,
  payment_verified_at timestamptz,
  payment_rejection_reason text,
  agent_id text,
  agent_message text,
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  queued_at timestamptz,
  updated_at timestamptz not null default now()
);

create index if not exists print_orders_status_created_idx
  on public.print_orders(status, created_at);

create index if not exists print_orders_payment_review_idx
  on public.print_orders(status, created_at)
  where status = 'payment_review';

alter table public.print_orders enable row level security;
-- No public policies. Backend service-role key accesses this table.
-- Postgres checks table grants before RLS, so service_role needs them explicitly.
grant usage on schema public to service_role;
grant select, insert, update, delete on table public.print_orders to service_role;
