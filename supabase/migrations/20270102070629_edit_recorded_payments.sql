-- Edit recorded payments and their linked accounting entries in one transaction.
create or replace function public.gc_validate_payment_history_v1(
 p_principal numeric, p_start date, p_days integer, p_daily_rate numeric,
 p_compound boolean, p_rows jsonb
) returns void language plpgsql security invoker set search_path=public,pg_temp as $validate$
declare
 principal numeric:=p_principal; interest numeric:=0; cursor_day date:=p_start;
 last_day date; r jsonb; pay_day date; left_amount numeric; part numeric; base numeric;
begin
 if p_days>3651 or p_days<0 or p_daily_rate<0 then raise exception 'Invalid accrual terms'; end if;
 if p_start is not null and p_days>0 then last_day:=p_start+(p_days-1); end if;
 for r in select value from jsonb_array_elements(p_rows)
          order by (value->>'date')::date, coalesce(value->>'created',''),value->>'id'
 loop
  pay_day:=(r->>'date')::date; left_amount:=(r->>'amount')::numeric;
  if pay_day is null or left_amount is null or left_amount<=0 then raise exception 'Invalid payment history'; end if;
  if cursor_day is not null and last_day is not null and p_daily_rate>0 then
   while cursor_day<=pay_day and cursor_day<=last_day loop
    base:=case when p_compound then principal+interest else principal end;
    interest:=interest+greatest(0,base*p_daily_rate/100);
    cursor_day:=cursor_day+1;
   end loop;
  end if;
  if left_amount>round(principal+interest,2) then raise exception 'This change would make a payment exceed the outstanding balance on %',pay_day; end if;
  part:=least(interest,left_amount); interest:=greatest(0,interest-part);
  principal:=greatest(0,principal-greatest(0,left_amount-part));
 end loop;
end;
$validate$;

create or replace function public.gc_update_recorded_payment_v1(
 p_kind text,p_id text,p_date date,p_amount numeric,p_method text,
 p_reference text default null,p_notes text default null
) returns boolean language plpgsql security invoker set search_path=public,pg_temp as $edit$
declare
 uid uuid:=auth.uid(); tbl text; row_data jsonb; parent_data jsonb; parent_id text;
 tx_id uuid; hist jsonb; meta jsonb:='{}'; marker text:='[[GC_INVOICE_META_V1]]';
 start_day date; days_count integer:=0; rate numeric:=0; compound boolean:=false;
 principal numeric; other_paid numeric; sale_paid numeric; initial_paid numeric; sale_total numeric;
 old_amount numeric; old_date date; changed boolean; linked_count bigint; tx_count bigint;
begin
 if uid is null or (select public.gc_current_user_role()) is distinct from 'administrator' then
  raise exception 'Administrator access is required';
 end if;
 if p_date is null or p_date>current_date or p_amount is null or p_amount<=0 or p_amount<>round(p_amount,2) then
  raise exception 'Enter a valid date no later than today and a positive amount with at most two decimal places';
 end if;
 if p_kind<>'test' and (p_method is null or p_method not in ('Cash','Bank','Airtel Money','MTN MoMo','Other')) then
  raise exception 'Choose a valid payment method';
 end if;
 if length(coalesce(p_reference,''))>300 or length(coalesce(p_notes,''))>300 then raise exception 'Reference and notes must be at most 300 characters'; end if;
 tbl:=case p_kind when 'rent' then 'rental_payments' when 'supplier' then 'trade_payable_payments'
 when 'receivable' then 'trade_receivable_payments' when 'shop' then 'gc_shop_customer_payments'
 when 'liability' then 'gc_liability_payments' when 'test' then 'test_payments' else null end;
 if tbl is null then raise exception 'Unsupported payment type'; end if;
 execute format('select to_jsonb(t) from public.%I t where id::text=$1 and user_id=$2 for update',tbl)
 into row_data using p_id,uid;
 if row_data is null then raise exception 'Payment not found or access denied'; end if;
 old_amount:=coalesce((row_data->>'amount')::numeric,(row_data->>'amount_paid')::numeric);
 old_date:=(row_data->>'payment_date')::date;
 changed:=old_amount is distinct from p_amount or old_date is distinct from p_date;
 if p_kind='supplier' and row_data->>'payment_source'='scheduled_daily' then
  raise exception 'Automatic repayments are protected. Change the repayment plan instead';
 end if;
 if p_kind='rent' then
  select to_jsonb(t) into parent_data from public.rental_units t
   where id=(row_data->>'rental_unit_id')::uuid and user_id=uid for update;
  if parent_data is null then raise exception 'Rental unit not found'; end if;
  if p_date<(row_data->>'period_start')::date then raise exception 'Payment cannot precede the rental period'; end if;
  if changed then
   select coalesce(sum(amount),0) into other_paid from public.rental_payments
    where user_id=uid and rental_unit_id=(row_data->>'rental_unit_id')::uuid
     and period_start=(row_data->>'period_start')::date and id::text<>p_id;
   if p_amount+other_paid>(parent_data->>'monthly_rent')::numeric then raise exception 'Payment exceeds the rent for this period'; end if;
  end if;
  tx_id:=(row_data->>'transaction_id')::uuid;
  update public.rental_payments set payment_date=p_date,amount=p_amount,method=p_method,
   notes=nullif(btrim(p_notes),'') where id=p_id::uuid and user_id=uid;
 elsif p_kind in ('supplier','receivable','liability') then
  if p_kind='supplier' then
   parent_id:=row_data->>'payable_id';
   select to_jsonb(t) into parent_data from public.trade_payables t where id=parent_id::uuid and user_id=uid for update;
  elsif p_kind='receivable' then
   parent_id:=row_data->>'receivable_id';
   select to_jsonb(t) into parent_data from public.trade_receivables t where id=parent_id::uuid and user_id=uid for update;
  else
   parent_id:=row_data->>'liability_id';
   select to_jsonb(t) into parent_data from public.gc_liabilities t where id=parent_id::uuid and user_id=uid for update;
  end if;
  if parent_data is null then raise exception 'Linked invoice or liability not found'; end if;
  if p_kind='liability' then
   principal:=(parent_data->>'original_amount')::numeric;
   start_day:=greatest((parent_data->>'recognition_date')::date,(parent_data->>'interest_start_date')::date);
   days_count:=coalesce((parent_data->>'interest_days')::integer,0);
   rate:=coalesce((parent_data->>'annual_interest_rate_percent')::numeric,0)/365;
   compound:=parent_data->>'interest_method'='compound';
   if p_date<(parent_data->>'recognition_date')::date then raise exception 'Payment cannot precede liability recognition'; end if;
   select jsonb_agg(jsonb_build_object('id',id,'date',case when id::text=p_id then p_date else payment_date end,
    'amount',case when id::text=p_id then p_amount else amount end,'created',created_at))
   into hist from public.gc_liability_payments where user_id=uid and liability_id=parent_id::uuid;
  elsif p_kind='receivable' then
   principal:=(parent_data->>'amount')::numeric; start_day:=(parent_data->>'accrual_start_date')::date;
   days_count:=coalesce((parent_data->>'accrual_days')::integer,0);
   rate:=coalesce((parent_data->>'daily_rate_percent')::numeric,0);
   compound:=parent_data->>'accrual_method'='compound';
   if p_date<(parent_data->>'invoice_date')::date then raise exception 'Payment cannot precede the invoice'; end if;
   select jsonb_agg(jsonb_build_object('id',id,'date',case when id::text=p_id then p_date else payment_date end,
    'amount',case when id::text=p_id then p_amount else amount end,'created',created_at))
   into hist from public.trade_receivable_payments where user_id=uid and receivable_id=parent_id::uuid;
  else
   principal:=(parent_data->>'amount')::numeric;
   if position(marker in coalesce(parent_data->>'notes',''))>0 then
    begin meta:=split_part(parent_data->>'notes',marker,2)::jsonb;
    exception when others then raise exception 'Invoice accrual details could not be read'; end;
   end if;
   start_day:=(meta->>'accrual_start_date')::date; days_count:=coalesce((meta->>'accrual_days')::integer,0);
   rate:=coalesce((meta->>'daily_rate_percent')::numeric,0); compound:=meta->>'accrual_method'='compound';
   if p_date<(parent_data->>'invoice_date')::date then raise exception 'Payment cannot precede the invoice'; end if;
   select jsonb_agg(jsonb_build_object('id',id,'date',case when id::text=p_id then p_date else payment_date end,
    'amount',case when id::text=p_id then p_amount else amount end,'created',created_at))
   into hist from public.trade_payable_payments where user_id=uid and payable_id=parent_id::uuid;
  end if;
  if changed then perform public.gc_validate_payment_history_v1(principal,start_day,days_count,rate,compound,coalesce(hist,'[]')); end if;
  tx_id:=nullif(row_data->>'transaction_id','')::uuid;
  if p_kind='supplier' then
   update public.trade_payable_payments set payment_date=p_date,amount=p_amount,method=p_method,reference=nullif(btrim(p_reference),'') where id=p_id::uuid and user_id=uid;
  elsif p_kind='receivable' then
   update public.trade_receivable_payments set payment_date=p_date,amount=p_amount,method=p_method,reference=nullif(btrim(p_reference),'') where id=p_id::uuid and user_id=uid;
  else
   update public.gc_liability_payments set payment_date=p_date,amount=p_amount,method=p_method,reference=nullif(btrim(p_reference),''),notes=nullif(btrim(p_notes),'') where id=p_id::uuid and user_id=uid;
  end if;
 elsif p_kind='shop' then
  select to_jsonb(s) into parent_data from public.gc_shop_sales s where id=(row_data->>'sale_id')::bigint and user_id=uid for update;
  if parent_data is null or parent_data->>'status'<>'COMPLETED' or lower(parent_data->>'payment_method')<>'credit' then
   raise exception 'Only completed credit sales can be edited';
  end if;
  if p_date<(parent_data->>'sale_date')::date then raise exception 'Payment cannot precede the sale'; end if;
  if exists(select 1 from public.gc_shop_refunds where user_id=uid and customer_payment_id=p_id::bigint) then raise exception 'This payment has a refund and cannot be edited'; end if;
  select coalesce(sum(amount),0) into other_paid from public.gc_shop_customer_payments where user_id=uid and sale_id=(row_data->>'sale_id')::bigint;
  sale_paid:=(parent_data->>'amount_paid')::numeric; sale_total:=(parent_data->>'total')::numeric;
  initial_paid:=greatest(0,sale_paid-other_paid);
  if initial_paid+other_paid-old_amount+p_amount>sale_total then raise exception 'Payment exceeds the sale balance'; end if;
  tx_id:=(row_data->>'accounting_transaction_id')::uuid;
  if tx_id is null then raise exception 'This legacy payment has no linked income transaction. Reconcile it before editing'; end if;
  if exists(select 1 from public.gc_shop_customer_payments where user_id=uid and id<>p_id::bigint and accounting_transaction_id=tx_id)
   or exists(select 1 from public.gc_shop_refunds where user_id=uid and accounting_transaction_id=tx_id) then
   raise exception 'The linked transaction is shared and cannot be edited';
  end if;
  update public.gc_shop_customer_payments set payment_date=p_date,amount=p_amount,payment_method=p_method,notes=nullif(btrim(p_notes),'') where id=p_id::bigint and user_id=uid;
  update public.gc_shop_sales set amount_paid=round(initial_paid+other_paid-old_amount+p_amount,2) where id=(row_data->>'sale_id')::bigint and user_id=uid;
  update public.gc_shop_customer_payments p set balance_after=round(sale_total-initial_paid-x.running,2)
  from (select id,sum(amount) over(order by payment_date,created_at,id rows unbounded preceding) running
   from public.gc_shop_customer_payments where user_id=uid and sale_id=(row_data->>'sale_id')::bigint) x
  where p.id=x.id and p.user_id=uid;
 elsif p_kind='test' then
  update public.test_payments set payment_date=p_date,amount_paid=p_amount where id=p_id::bigint and user_id=uid;
 end if;
 if tx_id is not null then
  update public.transactions set date=p_date,amount=p_amount,method=p_method,
   notes=case when p_kind='liability' then nullif(btrim(concat_ws(' · ',nullif(btrim(p_reference),''),nullif(btrim(p_notes),''))),'')
    when p_kind='receivable' then coalesce(nullif(btrim(p_reference),''),'Receivable ID: '||parent_id)
    else nullif(btrim(p_notes),'') end
  where id=tx_id and user_id=uid;
  if not found then raise exception 'Linked accounting transaction not found. No changes were saved'; end if;
 end if;
 return true;
end;
$edit$;
revoke all on function public.gc_validate_payment_history_v1(numeric,date,integer,numeric,boolean,jsonb) from public;
revoke all on function public.gc_update_recorded_payment_v1(text,text,date,numeric,text,text,text) from public;
grant execute on function public.gc_validate_payment_history_v1(numeric,date,integer,numeric,boolean,jsonb) to authenticated;
grant execute on function public.gc_update_recorded_payment_v1(text,text,date,numeric,text,text,text) to authenticated;
