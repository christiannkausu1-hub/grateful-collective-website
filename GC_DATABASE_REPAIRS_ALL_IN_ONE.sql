-- THE GRATEFUL COLLECTIVE: combined database repair script.
-- Run this ONE file in Supabase SQL Editor after the prerequisite migrations listed below.
-- Required first: GC_EXPENSES_UPGRADE.sql, GC_SHOPS_UPGRADE.sql,
-- GC_SHOPS_ATOMIC_OPERATIONS.sql, and GC_PAYABLES_UPGRADE.sql.
-- This script checks prerequisites before making changes. If anything is missing, it
-- stops with a message naming the missing table or column; apply the prerequisite file(s)
-- and run this combined script again.

do $gc_repair_preflight$
begin
 if to_regclass('public.gc_expense_recurring') is null then
  raise exception 'Missing public.gc_expense_recurring. Apply GC_EXPENSES_UPGRADE.sql first.';
 end if;
 if not exists(select 1 from information_schema.columns where table_schema='public' and table_name='gc_expense_recurring' and column_name='frequency')
   or not exists(select 1 from information_schema.columns where table_schema='public' and table_name='gc_expense_recurring' and column_name='next_due_date') then
  raise exception 'Recurring-expense table is incomplete. Reapply/check GC_EXPENSES_UPGRADE.sql.';
 end if;

 if to_regclass('public.gc_user_roles') is null then
  raise exception 'Missing public.gc_user_roles. Apply the core Supabase migration first.';
 end if;
 if to_regclass('public.gc_shop_customer_payments') is null
   or to_regclass('public.gc_shop_sales') is null
   or to_regclass('public.gc_shop_refunds') is null then
  raise exception 'Missing shop tables. Apply GC_SHOPS_UPGRADE.sql and GC_SHOPS_ATOMIC_OPERATIONS.sql first.';
 end if;
 if not exists(select 1 from information_schema.columns where table_schema='public' and table_name='gc_shop_customer_payments' and column_name='accounting_transaction_id')
   or not exists(select 1 from information_schema.columns where table_schema='public' and table_name='gc_shop_refunds' and column_name='customer_payment_id')
   or not exists(select 1 from information_schema.columns where table_schema='public' and table_name='gc_shop_refunds' and column_name='accounting_transaction_id') then
  raise exception 'Shop payment/refund links are missing. Apply GC_SHOPS_ATOMIC_OPERATIONS.sql first.';
 end if;
 if to_regclass('public.transactions') is null then
  raise exception 'Missing public.transactions. Apply the core Supabase migration first.';
 end if;

 if to_regclass('public.trade_payables') is null
   or to_regclass('public.trade_payable_payments') is null then
  raise exception 'Missing supplier payable tables. Apply GC_PAYABLES_UPGRADE.sql first.';
 end if;
 if not exists(select 1 from information_schema.columns where table_schema='public' and table_name='trade_payables' and column_name='notes')
   or not exists(select 1 from information_schema.columns where table_schema='public' and table_name='trade_payable_payments' and column_name='method')
   or not exists(select 1 from information_schema.columns where table_schema='public' and table_name='trade_payable_payments' and column_name='reference') then
  raise exception 'Supplier payable tables are incomplete. Check GC_PAYABLES_UPGRADE.sql.';
 end if;
end;
$gc_repair_preflight$;

-- REPAIR 1/3: recurring expense date anchors and daily frequency

-- THE GRATEFUL COLLECTIVE: recurring-expense calendar and frequency repair.
-- Apply after GC_EXPENSES_UPGRADE.sql.
-- Adds the calendar-day anchor required by monthly/yearly/quarterly recurrence generation.
-- Also aligns the database frequency check with the Daily option already exposed by the form.
-- Existing templates keep their current next_due_date; that date becomes their new anchor.
-- Review existing month-end templates if their original intended day was 29, 30 or 31.

do $$
declare
 v_definition text;
begin
 select pg_get_constraintdef(oid) into v_definition
 from pg_constraint
 where conrelid='public.gc_expense_recurring'::regclass
   and conname='gc_expense_recurring_frequency_check'
   and contype='c';

 if v_definition is null then
  alter table public.gc_expense_recurring
   add constraint gc_expense_recurring_frequency_check
   check(frequency in ('Daily','Weekly','Monthly','Quarterly','Yearly'));
 elsif v_definition not ilike '%Daily%' or v_definition not ilike '%Quarterly%' then
  alter table public.gc_expense_recurring
   drop constraint gc_expense_recurring_frequency_check;
  alter table public.gc_expense_recurring
   add constraint gc_expense_recurring_frequency_check
   check(frequency in ('Daily','Weekly','Monthly','Quarterly','Yearly'));
 end if;
end $$;

alter table public.gc_expense_recurring
 add column if not exists recurrence_anchor_date date;

update public.gc_expense_recurring
set recurrence_anchor_date=next_due_date
where frequency in ('Monthly','Quarterly','Yearly')
  and recurrence_anchor_date is null
  and next_due_date is not null;

comment on column public.gc_expense_recurring.recurrence_anchor_date is
 'Calendar anchor date used to preserve the intended day of month for monthly, quarterly and yearly recurrence generation. Existing templates are backfilled from their current next_due_date.';


-- REPAIR 2/3: shop credit-payment deletion

-- THE GRATEFUL COLLECTIVE: isolated shop credit-payment deletion repair.
-- Apply after GC_SHOPS_UPGRADE.sql and GC_SHOPS_ATOMIC_OPERATIONS.sql are installed.
-- This file changes no existing records and does not require rerunning the full shop migration.

create or replace function public.gc_delete_shop_credit_payment_v120(p_payment_id bigint)
returns boolean
language plpgsql
security definer
set search_path=public,pg_temp
as $gc_shop_credit_delete$
declare
 v_uid uuid:=auth.uid();
 v_role text;
 v_payment public.gc_shop_customer_payments%rowtype;
 v_sale public.gc_shop_sales%rowtype;
 v_transaction_id uuid;
 v_deleted_transaction_id uuid;
 v_match_count bigint:=0;
 v_existing_payment_total numeric(12,2):=0;
 v_remaining_payment_total numeric(12,2):=0;
 v_initial_paid numeric(12,2):=0;
begin
 if v_uid is null then raise exception 'Authentication required'; end if;

 select role into v_role from public.gc_user_roles where user_id=v_uid limit 1;
 if v_role is distinct from 'administrator' then
  raise exception 'Administrator access is required';
 end if;

 select * into v_payment
 from public.gc_shop_customer_payments
 where id=p_payment_id and user_id=v_uid
 for update;
 if not found then raise exception 'Shop credit payment not found or access denied'; end if;

 select * into v_sale
 from public.gc_shop_sales
 where id=v_payment.sale_id and user_id=v_uid
 for update;
 if not found then raise exception 'The linked shop sale could not be found'; end if;
 if lower(coalesce(v_sale.payment_method,''))<>'credit' then
  raise exception 'This payment is not linked to a credit sale';
 end if;
 if v_sale.status<>'COMPLETED' then
  raise exception 'Credit payments for cancelled or refunded sales cannot be deleted; reconcile the refund record instead';
 end if;
 if exists(
  select 1 from public.gc_shop_refunds
  where user_id=v_uid and customer_payment_id=v_payment.id
 ) then
  raise exception 'This credit payment already has a refund record and cannot be deleted';
 end if;

 -- Preserve any historical deposit stored on the sale itself, separately from later instalments.
 select coalesce(sum(amount),0) into v_existing_payment_total
 from public.gc_shop_customer_payments
 where user_id=v_uid and sale_id=v_sale.id;
 v_initial_paid:=greatest(0,coalesce(v_sale.amount_paid,0)-v_existing_payment_total);

 if v_payment.accounting_transaction_id is not null then
  if exists(
   select 1 from public.gc_shop_customer_payments
   where user_id=v_uid and id<>v_payment.id
     and accounting_transaction_id=v_payment.accounting_transaction_id
  ) or exists(
   select 1 from public.gc_shop_refunds
   where user_id=v_uid and accounting_transaction_id=v_payment.accounting_transaction_id
  ) then
   raise exception 'The linked income transaction is shared by another shop record; no records were changed';
  end if;

  delete from public.transactions
  where id=v_payment.accounting_transaction_id and user_id=v_uid
  returning id into v_deleted_transaction_id;
  if v_deleted_transaction_id is null then
   raise exception 'The linked shop-income transaction is missing; the credit payment was left unchanged';
  end if;
 else
  -- Legacy rows may predate accounting_transaction_id. Delete only an exact, unique match.
  select count(*),(array_agg(t.id))[1]
  into v_match_count,v_transaction_id
  from public.transactions t
  where t.user_id=v_uid
    and t.type='Income'
    and t.area='Shop'
    and t.category=v_sale.shop||' | Credit sale payment'
    and t.date=v_payment.payment_date
    and t.amount=v_payment.amount
    and t.method=v_payment.payment_method
    and t.description='Credit payment for '||v_sale.receipt_number||' — '||coalesce(v_sale.customer_name,'Customer');

  if v_match_count>1 then
   raise exception 'More than one possible linked shop-income transaction was found; reconcile this payment manually';
  elsif v_match_count=1 then
   delete from public.transactions
   where id=v_transaction_id and user_id=v_uid
   returning id into v_deleted_transaction_id;
   if v_deleted_transaction_id is null then
    raise exception 'The matched shop-income transaction could not be deleted; no payment was removed';
   end if;
  end if;
 end if;

 delete from public.gc_shop_customer_payments
 where id=v_payment.id and user_id=v_uid;
 if not found then raise exception 'The shop credit payment could not be deleted'; end if;

 select coalesce(sum(amount),0) into v_remaining_payment_total
 from public.gc_shop_customer_payments
 where user_id=v_uid and sale_id=v_sale.id;

 update public.gc_shop_sales
 set amount_paid=round(v_initial_paid+v_remaining_payment_total,2)
 where id=v_sale.id and user_id=v_uid;
 if not found then raise exception 'The sale paid total could not be recalculated'; end if;

 return true;
end;
$gc_shop_credit_delete$;

revoke all on function public.gc_delete_shop_credit_payment_v120(bigint) from public;
grant execute on function public.gc_delete_shop_credit_payment_v120(bigint) to authenticated;


-- REPAIR 3/3: automatic daily supplier repayments with concurrent-write protection

-- THE GRATEFUL COLLECTIVE: automatic daily supplier repayments.
-- Run once after the core finance tables and GC_PAYABLES_UPGRADE.sql exist.
-- This migration is additive. It does not change existing payment rows or invoice terms.
-- The website invokes gc_apply_daily_payable_repayments_v111 on administrator sign-in
-- and on local-date rollover. It records ledger entries only; it does not move real bank funds.

alter table public.trade_payable_payments
 add column if not exists payment_source text not null default 'manual';
alter table public.trade_payable_payments
 add column if not exists scheduled_date date;

create index if not exists gc_trade_payable_payments_schedule_date_idx
 on public.trade_payable_payments(user_id,payable_id,(coalesce(scheduled_date,payment_date)));

-- Serialize manual payment entries and automatic daily catch-up on the same invoice.
-- The daily function already holds this invoice row lock; manual inserts take it here
-- before commit, so the next processor sees any payment entered for that date.
create or replace function public.gc_lock_trade_payable_for_payment_v111()
returns trigger
language plpgsql
security definer
set search_path=public,pg_temp
as $gc_payable_payment_lock$
begin
 if auth.uid() is null or new.user_id is distinct from auth.uid() then
  raise exception 'Payment owner does not match the authenticated account';
 end if;
 if tg_op='UPDATE' and (
   old.user_id is distinct from new.user_id
   or old.payable_id is distinct from new.payable_id
 ) then
  raise exception 'A supplier payment cannot be moved to another account or invoice';
 end if;
 perform 1 from public.trade_payables
 where id=new.payable_id and user_id=new.user_id
 for update;
 if not found then raise exception 'Supplier invoice not found or access denied'; end if;
 return new;
end;
$gc_payable_payment_lock$;

revoke all on function public.gc_lock_trade_payable_for_payment_v111() from public;

drop trigger if exists gc_lock_trade_payable_for_payment_v111 on public.trade_payable_payments;
create trigger gc_lock_trade_payable_for_payment_v111
before insert or update on public.trade_payable_payments
for each row execute function public.gc_lock_trade_payable_for_payment_v111();

-- A database-level backstop: at most one automatic row can exist per invoice/date.
create unique index if not exists gc_trade_payable_scheduled_daily_once_uidx
 on public.trade_payable_payments(user_id,payable_id,scheduled_date)
 where payment_source='scheduled_daily' and scheduled_date is not null;

create or replace function public.gc_apply_daily_payable_repayments_v111(p_as_of date)
returns integer
language plpgsql
security definer
set search_path=public,pg_temp
as $$
declare
 v_uid uuid:=auth.uid();
 v_role text;
 v_invoice record;
 v_meta jsonb;
 v_marker text:='[[GC_INVOICE_META_V1]]';
 v_marker_pos integer;
 v_parse_ok boolean;
 v_repayment_start date;
 v_channel_start date;
 v_start date;
 v_loop_start date;
 v_accrual_start date;
 v_accrual_days integer;
 v_rate numeric;
 v_daily_amount numeric;
 v_channel text;
 v_accrual_method text;
 v_day date;
 v_principal numeric;
 v_interest numeric;
 v_base numeric;
 v_remaining numeric;
 v_to_interest numeric;
 v_to_principal numeric;
 v_payment_amount numeric;
 v_payment record;
 v_day_has_payment boolean;
 v_created integer:=0;
begin
 if v_uid is null then raise exception 'Authentication required'; end if;
 if p_as_of is null then raise exception 'A processing date is required'; end if;
 if p_as_of>(now() at time zone 'Africa/Lusaka')::date then
  raise exception 'Automatic supplier repayments can only be processed through the current Zambia date';
 end if;

 select role into v_role from public.gc_user_roles where user_id=v_uid limit 1;
 if v_role is distinct from 'administrator' then
  raise exception 'Administrator access is required for automatic supplier repayments';
 end if;

 -- Lock each invoice while its dates are processed. Concurrent tabs therefore cannot
 -- create the same daily entry twice for one invoice.
 for v_invoice in
  select id,amount,invoice_date,notes
  from public.trade_payables
  where user_id=v_uid
  order by id
  for update
 loop
  v_marker_pos:=strpos(coalesce(v_invoice.notes,''),v_marker);
  if v_marker_pos=0 then continue; end if;

  begin
   v_meta:=substring(v_invoice.notes from v_marker_pos+char_length(v_marker))::jsonb;
  exception when others then
   continue;
  end;
  if jsonb_typeof(v_meta)<>'object' then continue; end if;
  if lower(coalesce(v_meta->>'repayment_type',''))<>'daily' then continue; end if;

  v_repayment_start:=null;
  v_channel_start:=null;
  v_accrual_start:=null;
  v_accrual_days:=0;
  v_rate:=0;
  v_daily_amount:=null;
  v_channel:='';
  v_accrual_method:='simple';
  v_parse_ok:=true;
  begin
   v_repayment_start:=nullif(v_meta->>'repayment_date','')::date;
   v_channel_start:=nullif(v_meta->>'repayment_channel_start_date','')::date;
   v_daily_amount:=nullif(v_meta->>'repayment_amount','')::numeric;
   v_channel:=trim(coalesce(v_meta->>'repayment_channel',''));
   v_accrual_start:=nullif(v_meta->>'accrual_start_date','')::date;
   v_rate:=coalesce(nullif(v_meta->>'daily_rate_percent','')::numeric,0);
   v_accrual_days:=coalesce(nullif(v_meta->>'accrual_days','')::integer,0);
   v_accrual_method:=case when lower(coalesce(v_meta->>'accrual_method',''))='compound' then 'compound' else 'simple' end;
  exception when others then
   v_parse_ok:=false;
  end;
  if not v_parse_ok then continue; end if;

  if v_repayment_start is null or v_repayment_start<coalesce(v_invoice.invoice_date,v_repayment_start)
    or v_daily_amount is null or v_daily_amount<=0 or v_daily_amount<>round(v_daily_amount,2)
    or v_channel not in ('Cash','Bank','Airtel Money','MTN MoMo')
    or v_rate<0 or v_rate>100 or v_accrual_days<0 or v_accrual_days>3650 then
   continue;
  end if;
  if v_rate>0 and (v_accrual_days<1 or v_accrual_start is null or v_accrual_start<coalesce(v_invoice.invoice_date,v_accrual_start)) then
   continue;
  end if;

  -- Match the website's rule: a newly selected account starts on its saved channel-start
  -- date; earlier days are not retroactively assigned to that channel.
  v_start:=greatest(v_repayment_start,coalesce(v_channel_start,v_repayment_start));
  if p_as_of<v_start then continue; end if;
  v_loop_start:=v_start;
  if v_rate>0 and v_accrual_days>0 then
   v_loop_start:=least(v_loop_start,v_accrual_start);
  end if;
  -- Guard against an unbounded replay caused by malformed or very old schedules.
  if p_as_of-v_loop_start>3650 then continue; end if;

  v_principal:=greatest(0,round(coalesce(v_invoice.amount,0),2));
  v_interest:=0;

  -- Payments before the simulation start reduce principal before interest begins.
  for v_payment in
   select pp.amount
   from public.trade_payable_payments pp
   where pp.user_id=v_uid and pp.payable_id=v_invoice.id
     and coalesce(pp.scheduled_date,pp.payment_date)<v_loop_start
     and pp.amount>0
   order by coalesce(pp.scheduled_date,pp.payment_date),pp.id
  loop
   v_remaining:=greatest(0,coalesce(v_payment.amount,0));
   v_to_interest:=least(v_interest,v_remaining);
   v_interest:=greatest(0,v_interest-v_to_interest);
   v_remaining:=greatest(0,v_remaining-v_to_interest);
   v_to_principal:=least(v_principal,v_remaining);
   v_principal:=greatest(0,v_principal-v_to_principal);
  end loop;

  v_day:=v_loop_start;
  while v_day<=p_as_of loop
   -- Interest accrues at the start of each eligible day, before that day's payments,
   -- matching the website's simple/compound daily-increase calculation.
   if v_rate>0 and v_accrual_days>0 and v_day>=v_accrual_start
     and v_day<v_accrual_start+v_accrual_days then
    v_base:=case when v_accrual_method='compound' then v_principal+v_interest else v_principal end;
    v_interest:=v_interest+greatest(0,v_base*v_rate/100);
   end if;

   -- Apply existing manual or scheduled payments for this date first. A recorded
   -- payment of any source satisfies the day's planned repayment and prevents a
   -- second automatic deduction on the same date.
   for v_payment in
    select pp.amount
    from public.trade_payable_payments pp
    where pp.user_id=v_uid and pp.payable_id=v_invoice.id
      and coalesce(pp.scheduled_date,pp.payment_date)=v_day
      and pp.amount>0
    order by pp.id
   loop
    v_remaining:=greatest(0,coalesce(v_payment.amount,0));
    v_to_interest:=least(v_interest,v_remaining);
    v_interest:=greatest(0,v_interest-v_to_interest);
    v_remaining:=greatest(0,v_remaining-v_to_interest);
    v_to_principal:=least(v_principal,v_remaining);
    v_principal:=greatest(0,v_principal-v_to_principal);
   end loop;

   if v_day>=v_start and v_principal+v_interest>0.005 then
    select exists(
     select 1 from public.trade_payable_payments pp
     where pp.user_id=v_uid and pp.payable_id=v_invoice.id
       and coalesce(pp.scheduled_date,pp.payment_date)=v_day
        and pp.amount>0
    ) into v_day_has_payment;

    if not v_day_has_payment then
     v_payment_amount:=round(least(v_daily_amount,v_principal+v_interest),2);
     if v_payment_amount>0 then
      insert into public.trade_payable_payments(
       user_id,payable_id,payment_date,amount,method,reference,payment_source,scheduled_date
      ) values(
       v_uid,v_invoice.id,v_day,v_payment_amount,v_channel,
       'Automatic daily repayment', 'scheduled_daily',v_day
      );

      v_created:=v_created+1;
      v_remaining:=v_payment_amount;
      v_to_interest:=least(v_interest,v_remaining);
      v_interest:=greatest(0,v_interest-v_to_interest);
      v_remaining:=greatest(0,v_remaining-v_to_interest);
      v_to_principal:=least(v_principal,v_remaining);
      v_principal:=greatest(0,v_principal-v_to_principal);
     end if;
    end if;
   end if;

   if v_principal+v_interest<=0.005 then exit; end if;
   v_day:=v_day+1;
  end loop;
 end loop;

 return v_created;
end;
$$;

revoke all on function public.gc_apply_daily_payable_repayments_v111(date) from public;
grant execute on function public.gc_apply_daily_payable_repayments_v111(date) to authenticated;


-- Combined database repair script complete.
