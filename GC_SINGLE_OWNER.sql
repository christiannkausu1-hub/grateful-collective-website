-- Run in the Supabase SQL editor after reviewing the existing administrator.
-- This migration changes access grants, not Auth accounts or business records.
-- It requires exactly one existing administrator and aborts otherwise.
begin;

lock table public.gc_user_roles in exclusive mode;
do $$
begin
  if (select count(*) from public.gc_user_roles where role::text = 'administrator') <> 1 then
    raise exception 'Exactly one existing administrator is required. No changes made.';
  end if;
  if exists (select 1 from public.gc_user_roles where role::text is distinct from 'administrator')
     and (
       exists (select 1 from pg_constraint where contype = 'f' and confrelid = 'public.gc_user_roles'::regclass)
       or exists (select 1 from pg_trigger where tgrelid = 'public.gc_user_roles'::regclass and not tgisinternal)
     ) then
    raise exception 'Role rows have dependent references or triggers. Review them before removing former assignments.';
  end if;
end $$;

-- Keep a private copy of former role assignments for recovery.
create schema if not exists gc_single_owner_private;
revoke all on schema gc_single_owner_private from public, anon, authenticated;
create table if not exists gc_single_owner_private.former_roles (
  user_id text primary key,
  role_record jsonb not null,
  archived_at timestamptz not null default now()
);
revoke all on gc_single_owner_private.former_roles from public, anon, authenticated;
insert into gc_single_owner_private.former_roles (user_id, role_record)
select user_id::text, to_jsonb(r)
from public.gc_user_roles r
where role::text is distinct from 'administrator'
on conflict (user_id) do nothing;
delete from public.gc_user_roles where role::text is distinct from 'administrator';

-- Preserve the existing administrator row for compatibility with existing
-- policies. Client sessions can no longer assign roles.
alter table public.gc_user_roles drop constraint if exists gc_single_owner_role_check;
alter table public.gc_user_roles add constraint gc_single_owner_role_check
  check (role is not null and role::text = 'administrator');
create unique index if not exists gc_single_owner_role_unique
  on public.gc_user_roles ((true));
revoke insert, update, delete, truncate on public.gc_user_roles from public, anon, authenticated;

create or replace function public.gc_is_single_owner()
returns boolean language sql stable security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1 from public.gc_user_roles
    where user_id = auth.uid() and role::text = 'administrator'
  );
$$;
revoke all on function public.gc_is_single_owner() from public;
grant execute on function public.gc_is_single_owner() to anon, authenticated;

-- Restrict the application's public tables in addition to their existing
-- policies. The gc_ prefix and the listed tables belong to this application.
-- Existing RLS policies still determine which records the owner may access.
do $$
declare t record;
begin
  for t in
    select tablename, rowsecurity from pg_tables
    where schemaname = 'public'
      and (left(tablename, 3) = 'gc_' or tablename in (
        'transactions', 'rental_units', 'rental_payments', 'suppliers',
        'trade_payables', 'trade_payable_payments', 'workers', 'payroll_records',
        'pupils', 'school_tests', 'test_payments', 'lunch_payments', 'school_grade_fees',
        'school_attendance', 'trade_receivables', 'trade_receivable_payments'
      ))
  loop
    execute format('alter table public.%I enable row level security', t.tablename);
    if not t.rowsecurity then
      -- Preserve access for the owner to tables that previously had no RLS.
      execute format('drop policy if exists gc_single_owner_access on public.%I', t.tablename);
      execute format(
        'create policy gc_single_owner_access on public.%I for all to authenticated using (public.gc_is_single_owner()) with check (public.gc_is_single_owner())',
        t.tablename
      );
    end if;
    execute format('drop policy if exists gc_single_owner_only on public.%I', t.tablename);
    execute format(
      'create policy gc_single_owner_only on public.%I as restrictive for all to public using (public.gc_is_single_owner()) with check (public.gc_is_single_owner())',
      t.tablename
    );
  end loop;
end $$;

-- Restrict the audit restore RPC, which runs with definer privileges.
create or replace function public.gc_restore_audit_log(p_rows jsonb)
returns integer language plpgsql security definer set search_path=public,pg_temp as $$
declare v_uid uuid:=auth.uid(); r jsonb; n integer:=0; v_table text; v_record text; v_action text; v_changed timestamptz;
begin
 if v_uid is null then raise exception 'Authentication required'; end if;
 if not public.gc_is_single_owner() then raise exception 'Owner access required'; end if;
 if jsonb_typeof(p_rows)<>'array' then raise exception 'Audit backup must be a JSON array'; end if;
 if jsonb_array_length(p_rows)>5000 then raise exception 'Audit restore is limited to 5,000 entries per request'; end if;
 for r in select value from jsonb_array_elements(p_rows) loop
  if (r->>'user_id')::uuid is distinct from v_uid then raise exception 'Audit entry owner mismatch'; end if;
  v_table:=nullif(trim(r->>'table_name'),''); v_record:=r->>'record_id'; v_action:=r->>'action';
  v_changed:=coalesce((r->>'changed_at')::timestamptz,now());
  if v_table is null or length(v_table)>128 or v_action is null or v_action not in ('INSERT','UPDATE','DELETE') then raise exception 'Audit entry has invalid required fields'; end if;
  if not exists(select 1 from public.gc_audit_log a where a.user_id=v_uid and a.table_name=v_table
    and a.record_id is not distinct from v_record and a.action=v_action and a.changed_at=v_changed
    and a.old_values is not distinct from r->'old_values' and a.new_values is not distinct from r->'new_values') then
   insert into public.gc_audit_log(user_id,table_name,record_id,action,old_values,new_values,changed_at,changed_by)
   values(v_uid,v_table,v_record,v_action,r->'old_values',r->'new_values',v_changed,v_uid);
   n:=n+1;
  end if;
 end loop;
 return n;
end; $$;

commit;
