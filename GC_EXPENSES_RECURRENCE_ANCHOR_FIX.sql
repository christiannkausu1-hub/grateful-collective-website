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
