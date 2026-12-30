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
