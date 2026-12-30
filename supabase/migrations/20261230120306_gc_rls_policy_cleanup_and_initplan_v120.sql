-- Remove redundant permissive RLS policies while retaining the existing restrictive
-- role scopes and the single policy that actually grants each allowed operation.
drop policy if exists gc_payment_delete_admin_v120 on public.gc_shop_customer_payments;
drop policy if exists gc_payment_delete_admin_v120 on public.trade_payable_payments;
drop policy if exists gc_role_access on public.gc_shop_products;
drop policy if exists gc_shop_products_own_all on public.gc_shop_products;
drop policy if exists gc_role_access on public.gc_shop_movements;
drop policy if exists gc_shop_movements_own_all on public.gc_shop_movements;
drop policy if exists gc_reconciliation_own_all on public.gc_reconciliation;
drop policy if exists "Users manage own trade payable payments" on public.trade_payable_payments;
drop policy if exists "Users manage own trade payables" on public.trade_payables;
drop policy if exists "Users can update own trade payable invoices" on public.trade_payables;
drop policy if exists gc_trade_payables_update_own_v119 on public.trade_payables;

-- The recurrence-anchor function is trigger-only. Set a fixed path and remove direct
-- client EXECUTE grants; the trigger keeps working as before.
alter function public.gc_set_expense_recurring_anchor_v149()
  set search_path=pg_catalog,public,pg_temp;
revoke all on function public.gc_set_expense_recurring_anchor_v149()
  from public,anon,authenticated,service_role;

-- Cache authentication and no-argument role helpers once per policy statement rather than
-- recomputing them for every candidate row. The policy logic itself is unchanged.
do $gc_rls_initplan_optimization$
declare
  p record;
  v_using text;
  v_check text;
  v_using_sql text;
  v_check_sql text;
begin
  for p in
    select *
    from pg_policies
    where schemaname='public'
      and (
        coalesce(qual,'') ilike '%auth.uid()%'
        or coalesce(with_check,'') ilike '%auth.uid()%'
        or coalesce(qual,'') ilike '%gc_current_user_role()%'
        or coalesce(with_check,'') ilike '%gc_current_user_role()%'
        or coalesce(qual,'') ilike '%gc_payment_delete_is_admin_v120()%'
        or coalesce(with_check,'') ilike '%gc_payment_delete_is_admin_v120()%'
        or coalesce(qual,'') ilike '%gc_record_activity_is_admin()%'
        or coalesce(with_check,'') ilike '%gc_record_activity_is_admin()%'
      )
  loop
    v_using:=p.qual;
    v_check:=p.with_check;

    if v_using is not null then
      v_using:=replace(v_using,'auth.uid()','(select auth.uid())');
      v_using:=replace(v_using,'gc_current_user_role()','(select public.gc_current_user_role())');
      v_using:=replace(v_using,'gc_payment_delete_is_admin_v120()','(select public.gc_payment_delete_is_admin_v120())');
      v_using:=replace(v_using,'gc_record_activity_is_admin()','(select public.gc_record_activity_is_admin())');
    end if;
    if v_check is not null then
      v_check:=replace(v_check,'auth.uid()','(select auth.uid())');
      v_check:=replace(v_check,'gc_current_user_role()','(select public.gc_current_user_role())');
      v_check:=replace(v_check,'gc_payment_delete_is_admin_v120()','(select public.gc_payment_delete_is_admin_v120())');
      v_check:=replace(v_check,'gc_record_activity_is_admin()','(select public.gc_record_activity_is_admin())');
    end if;

    v_using_sql:=case when p.qual is not null then format(' USING (%s)',v_using) else '' end;
    v_check_sql:=case when p.with_check is not null then format(' WITH CHECK (%s)',v_check) else '' end;

    execute format('ALTER POLICY %I ON %I.%I%s%s',
      p.policyname,p.schemaname,p.tablename,v_using_sql,v_check_sql);
  end loop;
end;
$gc_rls_initplan_optimization$;

notify pgrst,'reload schema';
