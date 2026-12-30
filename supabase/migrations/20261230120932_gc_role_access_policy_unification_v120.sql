-- Collapse duplicate permissive ALL policies into one equivalent OR policy per table.
-- The old policy conditions are preserved verbatim in the new OR expressions.

drop policy if exists gc_role_school_access on public.lunch_payments;
drop policy if exists owner_access_lunch_payments on public.lunch_payments;
create policy gc_unified_access_v120 on public.lunch_payments
 for all to authenticated
 using (
   (select public.gc_current_user_role()) = any(array['administrator','school_staff']::text[])
   or user_id=(select auth.uid())
 )
 with check (
   (select public.gc_current_user_role()) = any(array['administrator','school_staff']::text[])
   or user_id=(select auth.uid())
 );

drop policy if exists gc_role_access on public.payroll_records;
drop policy if exists owner_access_payroll_records on public.payroll_records;
create policy gc_unified_access_v120 on public.payroll_records
 for all to authenticated
 using (
   (select public.gc_current_user_role())='administrator'
   or user_id=(select auth.uid())
 )
 with check (
   (select public.gc_current_user_role())='administrator'
   or user_id=(select auth.uid())
 );

drop policy if exists gc_role_school_access on public.pupils;
drop policy if exists owner_access_pupils on public.pupils;
create policy gc_unified_access_v120 on public.pupils
 for all to authenticated
 using (
   (select public.gc_current_user_role()) = any(array['administrator','school_staff']::text[])
   or user_id=(select auth.uid())
 )
 with check (
   (select public.gc_current_user_role()) = any(array['administrator','school_staff']::text[])
   or user_id=(select auth.uid())
 );

drop policy if exists "Users manage own rental payments" on public.rental_payments;
drop policy if exists gc_role_access on public.rental_payments;
create policy gc_unified_access_v120 on public.rental_payments
 for all to authenticated
 using (
   (select public.gc_current_user_role())='administrator'
   or (
     (select auth.uid())=user_id
     and exists (
       select 1 from public.rental_units ru
       where ru.id=rental_payments.rental_unit_id
         and ru.user_id=(select auth.uid())
     )
   )
 )
 with check (
   (select public.gc_current_user_role())='administrator'
   or (
     (select auth.uid())=user_id
     and exists (
       select 1 from public.rental_units ru
       where ru.id=rental_payments.rental_unit_id
         and ru.user_id=(select auth.uid())
     )
   )
 );

drop policy if exists "Users manage own rental units" on public.rental_units;
drop policy if exists gc_role_access on public.rental_units;
create policy gc_unified_access_v120 on public.rental_units
 for all to authenticated
 using (
   (select public.gc_current_user_role())='administrator'
   or (select auth.uid())=user_id
 )
 with check (
   (select public.gc_current_user_role())='administrator'
   or (select auth.uid())=user_id
 );

drop policy if exists gc_role_school_access on public.school_tests;
drop policy if exists owner_access_school_tests on public.school_tests;
create policy gc_unified_access_v120 on public.school_tests
 for all to authenticated
 using (
   (select public.gc_current_user_role()) = any(array['administrator','school_staff']::text[])
   or user_id=(select auth.uid())
 )
 with check (
   (select public.gc_current_user_role()) = any(array['administrator','school_staff']::text[])
   or user_id=(select auth.uid())
 );

drop policy if exists "Users manage own suppliers" on public.suppliers;
drop policy if exists gc_role_access on public.suppliers;
create policy gc_unified_access_v120 on public.suppliers
 for all to authenticated
 using (
   (select public.gc_current_user_role())='administrator'
   or (select auth.uid())=user_id
 )
 with check (
   (select public.gc_current_user_role())='administrator'
   or (select auth.uid())=user_id
 );

drop policy if exists gc_role_school_access on public.test_payments;
drop policy if exists owner_access_test_payments on public.test_payments;
create policy gc_unified_access_v120 on public.test_payments
 for all to authenticated
 using (
   (select public.gc_current_user_role()) = any(array['administrator','school_staff']::text[])
   or user_id=(select auth.uid())
 )
 with check (
   (select public.gc_current_user_role()) = any(array['administrator','school_staff']::text[])
   or user_id=(select auth.uid())
 );

drop policy if exists "Users manage own transactions" on public.transactions;
drop policy if exists gc_role_access on public.transactions;
create policy gc_unified_access_v120 on public.transactions
 for all to authenticated
 using (
   (select public.gc_current_user_role())='administrator'
   or (select auth.uid())=user_id
 )
 with check (
   (select public.gc_current_user_role())='administrator'
   or (select auth.uid())=user_id
 );

drop policy if exists gc_role_access on public.workers;
drop policy if exists owner_access_workers on public.workers;
create policy gc_unified_access_v120 on public.workers
 for all to authenticated
 using (
   (select public.gc_current_user_role())='administrator'
   or (select auth.uid())=user_id
 )
 with check (
   (select public.gc_current_user_role())='administrator'
   or (select auth.uid())=user_id
 );

notify pgrst,'reload schema';
