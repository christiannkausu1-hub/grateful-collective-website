-- Align the expense ledger with the website: auto_pay is a tracking flag only.
-- The nightly job creates Pending recurring entries; it never posts transactions
-- or changes an expense to Approved/Paid. Manual approval/mark-paid remains in the UI.

alter table public.gc_expense_management
  drop constraint if exists gc_expense_management_frequency_v148_check;
alter table public.gc_expense_management
  add constraint gc_expense_management_frequency_v148_check
  check (frequency in ('One-time','Daily','Weekly','Monthly','Quarterly','Yearly'));

create or replace function public.gc_process_due_expenses_v148()
returns integer
language plpgsql
security definer
set search_path=pg_catalog,public,pg_temp
as $gc_pending_expense_generator$
declare
  v_today date := (now() at time zone 'Africa/Lusaka')::date;
  r public.gc_expense_recurring%rowtype;
  v_anchor date;
  v_next date;
  v_target_month date;
  v_last_day date;
  v_inserted integer;
  v_created integer := 0;
begin
  for r in
    select *
    from public.gc_expense_recurring
    where active=true
      and next_due_date<=v_today
    order by next_due_date,id
    for update skip locked
  loop
    v_anchor:=coalesce(r.recurrence_anchor_date,r.next_due_date);

    while r.next_due_date<=v_today
      and (r.end_date is null or r.next_due_date<=r.end_date)
    loop
      insert into public.gc_expense_management(
        user_id,expense_date,business_area,category,description,amount,
        supplier,invoice_reference,payment_method,due_date,frequency,auto_pay,
        status,notes,recurring_id,approved_by,approved_at
      ) values (
        r.user_id,
        r.next_due_date,
        r.business_area,
        r.category,
        r.description,
        r.amount,
        r.supplier,
        case
          when nullif(r.invoice_reference_prefix,'') is null then null
          else r.invoice_reference_prefix||'-'||r.next_due_date::text
        end,
        r.payment_method,
        r.next_due_date,
        r.frequency,
        r.auto_pay,
        'Pending',
        r.notes,
        r.id,
        null,
        null
      )
      on conflict (recurring_id,expense_date)
        where recurring_id is not null
      do nothing;

      get diagnostics v_inserted = row_count;
      v_created:=v_created+v_inserted;

      case r.frequency
        when 'Daily' then
          v_next:=r.next_due_date+1;
        when 'Weekly' then
          v_next:=r.next_due_date+7;
        when 'Monthly' then
          v_target_month:=(date_trunc('month',r.next_due_date)+interval '1 month')::date;
          v_last_day:=(v_target_month+interval '1 month - 1 day')::date;
          v_next:=v_target_month
            + least(extract(day from v_anchor)::integer,
                    extract(day from v_last_day)::integer)-1;
        when 'Quarterly' then
          v_target_month:=(date_trunc('month',r.next_due_date)+interval '3 months')::date;
          v_last_day:=(v_target_month+interval '1 month - 1 day')::date;
          v_next:=v_target_month
            + least(extract(day from v_anchor)::integer,
                    extract(day from v_last_day)::integer)-1;
        when 'Yearly' then
          v_target_month:=make_date(
            extract(year from r.next_due_date)::integer+1,
            extract(month from v_anchor)::integer,
            1
          );
          v_last_day:=(v_target_month+interval '1 month - 1 day')::date;
          v_next:=v_target_month
            + least(extract(day from v_anchor)::integer,
                    extract(day from v_last_day)::integer)-1;
        else
          v_next:=null;
      end case;

      exit when v_next is null;
      r.next_due_date:=v_next;
    end loop;

    update public.gc_expense_recurring
    set recurrence_anchor_date=v_anchor,
        next_due_date=r.next_due_date,
        active=(r.end_date is null or r.next_due_date<=r.end_date)
    where id=r.id and user_id=r.user_id;
  end loop;

  return v_created;
end;
$gc_pending_expense_generator$;

revoke all on function public.gc_process_due_expenses_v148() from public,anon,authenticated,service_role;
notify pgrst,'reload schema';
