-- Dedicated register for non-trade-payable and non-payroll company liabilities.
-- Existing supplier invoices and approved payroll remain in their current modules.
create table if not exists public.gc_liabilities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 180),
  liability_category text not null check (liability_category = any (array[
    'Loans & borrowings','Tax','Rent / lease','Utilities','Insurance',
    'Accrued expenses','Customer deposits','Legal obligations','Other'
  ])),
  creditor_name text not null check (length(btrim(creditor_name)) between 1 and 180),
  business_area text not null default 'Administration',
  recognition_date date not null default current_date,
  due_date date,
  original_amount numeric(14,2) not null check (original_amount > 0),
  annual_interest_rate_percent numeric(7,4) not null default 0
    check (annual_interest_rate_percent between 0 and 100),
  interest_method text not null default 'simple'
    check (interest_method in ('simple','compound')),
  interest_start_date date,
  interest_days integer not null default 0 check (interest_days between 0 and 3650),
  reference_number text,
  repayment_terms text,
  collateral_security text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint gc_liabilities_due_after_recognition
    check (due_date is null or due_date >= recognition_date),
  constraint gc_liabilities_interest_settings
    check (
      annual_interest_rate_percent = 0
      or (interest_start_date is not null and interest_days between 1 and 3650)
    ),
  constraint gc_liabilities_id_user_unique unique (id, user_id)
);

create table if not exists public.gc_liability_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  liability_id uuid not null,
  payment_date date not null default current_date,
  amount numeric(14,2) not null check (amount > 0),
  method text not null check (method = any (array['Cash','Bank','Airtel Money','MTN MoMo','Other'])),
  reference text,
  notes text,
  transaction_id uuid not null unique references public.transactions(id) on delete restrict,
  created_at timestamptz not null default now(),
  constraint gc_liability_payments_owner_fk
    foreign key (liability_id, user_id)
    references public.gc_liabilities(id, user_id) on delete restrict
);

create index if not exists gc_liabilities_user_due_idx
  on public.gc_liabilities(user_id, due_date);
create index if not exists gc_liabilities_user_recognition_idx
  on public.gc_liabilities(user_id, recognition_date desc);
create index if not exists gc_liability_payments_user_date_idx
  on public.gc_liability_payments(user_id, payment_date desc);
create index if not exists gc_liability_payments_liability_date_idx
  on public.gc_liability_payments(liability_id, payment_date, created_at);

alter table public.gc_liabilities enable row level security;
alter table public.gc_liability_payments enable row level security;

drop policy if exists gc_liabilities_admin_all_v1 on public.gc_liabilities;
create policy gc_liabilities_admin_all_v1
  on public.gc_liabilities
  for all to authenticated
  using (
    user_id = (select auth.uid())
    and (select public.gc_current_user_role()) = 'administrator'
  )
  with check (
    user_id = (select auth.uid())
    and (select public.gc_current_user_role()) = 'administrator'
  );

drop policy if exists gc_liability_payments_admin_all_v1 on public.gc_liability_payments;
create policy gc_liability_payments_admin_all_v1
  on public.gc_liability_payments
  for all to authenticated
  using (
    user_id = (select auth.uid())
    and (select public.gc_current_user_role()) = 'administrator'
    and exists (
      select 1 from public.gc_liabilities l
      where l.id = liability_id and l.user_id = (select auth.uid())
    )
  )
  with check (
    user_id = (select auth.uid())
    and (select public.gc_current_user_role()) = 'administrator'
    and exists (
      select 1 from public.gc_liabilities l
      where l.id = liability_id and l.user_id = (select auth.uid())
    )
  );

grant select, insert, update, delete on public.gc_liabilities to authenticated;
grant select, insert, update, delete on public.gc_liability_payments to authenticated;

-- Record the cash payment and its company-negative transaction atomically.
-- The liability balance is recomputed server-side under a row lock before accepting a payment.
create or replace function public.gc_record_liability_payment_v1(
  p_liability_id uuid,
  p_payment_date date,
  p_amount numeric,
  p_method text,
  p_reference text default null,
  p_notes text default null
)
returns table(payment_id uuid, transaction_id uuid)
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_liability public.gc_liabilities%rowtype;
  v_payment record;
  v_day date;
  v_start date;
  v_last date;
  v_principal numeric := 0;
  v_interest numeric := 0;
  v_base numeric := 0;
  v_to_interest numeric := 0;
  v_to_principal numeric := 0;
  v_left numeric := 0;
  v_balance numeric := 0;
  v_paid_before numeric := 0;
  v_latest_payment_date date;
  v_rate_daily numeric := 0;
  v_transaction_id uuid;
  v_payment_id uuid;
begin
  if v_actor is null then
    raise exception 'Sign in before recording a liability payment.';
  end if;
  if (select public.gc_current_user_role()) <> 'administrator' then
    raise exception 'Administrator access is required to record liability payments.';
  end if;
  if p_payment_date is null or p_payment_date > current_date then
    raise exception 'Enter a valid payment date that is not in the future.';
  end if;
  if p_amount is null or p_amount <= 0 or round(p_amount, 2) <> p_amount then
    raise exception 'Enter a positive payment amount with no more than two decimal places.';
  end if;
  if p_method is null or p_method <> all (array['Cash','Bank','Airtel Money','MTN MoMo','Other']) then
    raise exception 'Choose a valid payment method.';
  end if;

  select l.* into v_liability
  from public.gc_liabilities l
  where l.id = p_liability_id and l.user_id = v_actor
  for update;

  if not found then
    raise exception 'The selected liability could not be found.';
  end if;
  if p_payment_date < v_liability.recognition_date then
    raise exception 'A payment cannot be dated before the liability was recognised.';
  end if;

  select max(p.payment_date) into v_latest_payment_date
  from public.gc_liability_payments p
  where p.liability_id = v_liability.id and p.user_id = v_actor;
  if v_latest_payment_date is not null and p_payment_date < v_latest_payment_date then
    raise exception 'Record payments in date order. The latest recorded payment date is %.', v_latest_payment_date;
  end if;

  select coalesce(sum(p.amount), 0) into v_paid_before
  from public.gc_liability_payments p
  where p.liability_id = v_liability.id
    and p.user_id = v_actor
    and p.payment_date < v_liability.recognition_date;

  v_principal := greatest(0, v_liability.original_amount - v_paid_before);
  v_start := null;
  v_last := null;

  if v_liability.annual_interest_rate_percent > 0
     and v_liability.interest_days > 0
     and v_liability.interest_start_date is not null then
    v_start := greatest(v_liability.recognition_date, v_liability.interest_start_date);
    v_last := least(current_date, v_start + (v_liability.interest_days - 1));
    v_rate_daily := v_liability.annual_interest_rate_percent / 365.0;

    -- Payments before interest begins reduce principal first.
    for v_payment in
      select p.amount
      from public.gc_liability_payments p
      where p.liability_id = v_liability.id
        and p.user_id = v_actor
        and p.payment_date >= v_liability.recognition_date
        and p.payment_date < v_start
        and p.payment_date <= current_date
      order by p.payment_date, p.created_at, p.id
    loop
      v_principal := greatest(0, v_principal - v_payment.amount);
    end loop;

    -- Accrue daily interest, then apply payments dated on that day to interest first.
    if v_last >= v_start then
      for v_day in
        select gs.day_value::date
        from pg_catalog.generate_series(v_start::timestamp, v_last::timestamp, interval '1 day') as gs(day_value)
      loop
        v_base := case
          when v_liability.interest_method = 'compound' then v_principal + v_interest
          else v_principal
        end;
        v_interest := v_interest + greatest(0, v_base * v_rate_daily / 100.0);

        for v_payment in
          select p.amount
          from public.gc_liability_payments p
          where p.liability_id = v_liability.id
            and p.user_id = v_actor
            and p.payment_date = v_day
          order by p.created_at, p.id
        loop
          v_left := v_payment.amount;
          v_to_interest := least(v_interest, v_left);
          v_interest := greatest(0, v_interest - v_to_interest);
          v_left := greatest(0, v_left - v_to_interest);
          v_to_principal := least(v_principal, v_left);
          v_principal := greatest(0, v_principal - v_to_principal);
        end loop;
      end loop;
    end if;

    -- Payments after the agreed accrual window reduce the remaining balance.
    for v_payment in
      select p.amount
      from public.gc_liability_payments p
      where p.liability_id = v_liability.id
        and p.user_id = v_actor
        and p.payment_date > v_last
        and p.payment_date <= current_date
      order by p.payment_date, p.created_at, p.id
    loop
      v_left := v_payment.amount;
      v_to_interest := least(v_interest, v_left);
      v_interest := greatest(0, v_interest - v_to_interest);
      v_left := greatest(0, v_left - v_to_interest);
      v_to_principal := least(v_principal, v_left);
      v_principal := greatest(0, v_principal - v_to_principal);
    end loop;
  else
    select coalesce(sum(p.amount), 0) into v_paid_before
    from public.gc_liability_payments p
    where p.liability_id = v_liability.id
      and p.user_id = v_actor
      and p.payment_date <= current_date;
    v_principal := greatest(0, v_liability.original_amount - v_paid_before);
  end if;

  v_balance := round(v_principal + v_interest, 2);
  if round(p_amount, 2) > v_balance then
    raise exception 'Payment exceeds the current outstanding balance of %.', v_balance;
  end if;

  insert into public.transactions (
    user_id, date, type, area, category, description, amount, method, notes, expense_frequency
  ) values (
    v_actor,
    p_payment_date,
    'Expense',
    'Other',
    'Liability repayment',
    'Liability repayment - ' || v_liability.title,
    round(p_amount, 2),
    p_method,
    nullif(btrim(concat_ws(' · ', nullif(btrim(p_reference), ''), nullif(btrim(p_notes), ''))), ''),
    'One-time'
  )
  returning id into v_transaction_id;

  insert into public.gc_liability_payments (
    user_id, liability_id, payment_date, amount, method, reference, notes, transaction_id
  ) values (
    v_actor,
    v_liability.id,
    p_payment_date,
    round(p_amount, 2),
    p_method,
    nullif(btrim(p_reference), ''),
    nullif(btrim(p_notes), ''),
    v_transaction_id
  )
  returning id into v_payment_id;

  return query select v_payment_id, v_transaction_id;
end;
$function$;

revoke all on function public.gc_record_liability_payment_v1(uuid, date, numeric, text, text, text) from public;
revoke all on function public.gc_record_liability_payment_v1(uuid, date, numeric, text, text, text) from anon;
grant execute on function public.gc_record_liability_payment_v1(uuid, date, numeric, text, text, text) to authenticated;