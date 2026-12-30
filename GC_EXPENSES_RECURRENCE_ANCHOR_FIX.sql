-- THE GRATEFUL COLLECTIVE: recurring-expense calendar anchor repair.
-- Apply after GC_EXPENSES_UPGRADE.sql.
-- Adds the calendar-day anchor required by the monthly/yearly recurrence generator.
-- Existing templates keep their current next_due_date; that date becomes their new anchor.
-- Review existing month-end templates if their original intended day was 29, 30 or 31.

alter table public.gc_expense_recurring
 add column if not exists recurrence_anchor_date date;

update public.gc_expense_recurring
set recurrence_anchor_date=next_due_date
where frequency in ('Monthly','Yearly')
  and recurrence_anchor_date is null
  and next_due_date is not null;

comment on column public.gc_expense_recurring.recurrence_anchor_date is
 'Calendar anchor date used to preserve the intended day of month for monthly and yearly recurrence generation. Existing templates are backfilled from their current next_due_date.';
