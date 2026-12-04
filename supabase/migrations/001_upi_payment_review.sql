-- Run this migration if you already created print_orders using the earlier Razorpay starter schema.
alter table public.print_orders
  add column if not exists upi_transaction_ref text,
  add column if not exists payment_verified_by text,
  add column if not exists payment_verified_at timestamptz,
  add column if not exists payment_rejection_reason text;

alter table public.print_orders
  drop constraint if exists print_orders_status_check;

alter table public.print_orders
  add constraint print_orders_status_check
  check (status in (
    'payment_pending','payment_review','payment_rejected','paid','queued',
    'printing','submitted','completed','failed','cancelled'
  ));

create index if not exists print_orders_payment_review_idx
  on public.print_orders(status, created_at)
  where status = 'payment_review';

-- The backend uses a Supabase secret key, which maps to the service_role
-- Postgres role. Postgres checks table grants before RLS, so grant access
-- explicitly or the API will fail with "permission denied for table".
grant usage on schema public to service_role;
grant select, insert, update, delete on table public.print_orders to service_role;
