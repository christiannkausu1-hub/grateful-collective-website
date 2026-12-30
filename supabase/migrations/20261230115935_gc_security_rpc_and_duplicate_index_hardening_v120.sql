-- Production permissions, RPC resolution and schema-constraint hardening.
-- No customer or financial rows are deleted or rewritten.

alter table public.gc_expense_recurring
  drop constraint if exists gc_expense_recurring_frequency_v148_check;
alter table public.gc_expense_recurring
  add constraint gc_expense_recurring_frequency_v148_check
  check (frequency in ('Daily','Weekly','Monthly','Quarterly','Yearly'));

-- Retain the current bigint function used by the website, removing the stale
-- text overload that otherwise creates a duplicate RPC signature.
drop function if exists public.gc_delete_shop_credit_payment_v120(text);
revoke all on function public.gc_delete_shop_credit_payment_v120(bigint) from public, anon;
grant execute on function public.gc_delete_shop_credit_payment_v120(bigint) to authenticated;

revoke all on function public.gc_current_user_role() from public, anon;
grant execute on function public.gc_current_user_role() to authenticated;
revoke all on function public.gc_restore_audit_log(jsonb) from public, anon;
grant execute on function public.gc_restore_audit_log(jsonb) to authenticated;
revoke all on function public.gc_sync_identity_sequences() from public, anon;
grant execute on function public.gc_sync_identity_sequences() to authenticated;

-- The nightly expense processor is invoked by pg_cron as postgres. Its body processes
-- multiple accounts, so no client or service role needs direct RPC access.
revoke all on function public.gc_process_due_expenses_v148() from public, anon, authenticated, service_role;

-- These SECURITY DEFINER routines are trigger-only.
revoke all on function public.gc_lock_trade_payable_for_payment_v111() from public, anon, authenticated, service_role;
revoke all on function public.gc_track_shop_product_cost() from public, anon, authenticated, service_role;
revoke all on function public.gc_capture_record_activity() from public, anon, authenticated;

-- The app is sign-in-only: no anonymous role needs table, sequence or RPC access
-- in the exposed public schema. RLS does not replace SQL grants.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke all on all functions in schema public from anon;

-- RLS does not apply to TRUNCATE. Remove schema-maintenance and relationship privileges
-- from all client roles, while keeping ordinary authenticated CRUD under existing RLS.
revoke truncate, references, trigger on all tables in schema public from anon, authenticated;
revoke update on all sequences in schema public from authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- Future postgres-owned migrations should not reintroduce broad anonymous grants.
alter default privileges for role postgres in schema public
  revoke all on tables from anon;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon;
alter default privileges for role postgres in schema public
  revoke execute on functions from anon;
alter default privileges for role postgres in schema public
  revoke truncate, references, trigger on tables from authenticated;
alter default privileges for role postgres in schema public
  revoke update on sequences from authenticated;
alter default privileges for role postgres in schema public
  grant usage, select on sequences to authenticated;

-- Remove redundant indexes. Existing equivalents remain and have higher observed usage.
drop index if exists public.gc_trade_payable_scheduled_daily_once_uidx;
drop index if exists public.trade_payments_payable_idx;
drop index if exists public.trade_payables_user_due_idx;

notify pgrst, 'reload schema';
