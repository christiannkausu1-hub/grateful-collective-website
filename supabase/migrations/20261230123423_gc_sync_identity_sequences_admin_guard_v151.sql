-- Restrict global identity-sequence maintenance to administrators.
-- This RPC is called after the signed-in backup-restore workflow. The previous
-- version allowed any authenticated user to reset sequences across all accounts.
CREATE OR REPLACE FUNCTION public.gc_sync_identity_sequences()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  t text;
  seq_name text;
  max_id bigint;
  synced integer := 0;
  v_uid uuid := auth.uid();
  v_role text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT lower(btrim(role::text))
    INTO v_role
  FROM public.gc_user_roles
  WHERE user_id = v_uid
  LIMIT 1;

  IF v_role IS DISTINCT FROM 'administrator' THEN
    RAISE EXCEPTION 'Administrator access is required to synchronize identity sequences';
  END IF;

  FOREACH t IN ARRAY ARRAY[
    'transactions','rental_units','rental_payments','suppliers','trade_payables','trade_payable_payments',
    'workers','payroll_records','pupils','lunch_payments','school_tests','test_payments','school_grade_fees',
    'gc_transfers','gc_reconciliation','gc_shop_products','gc_shop_movements','gc_shop_customers',
    'gc_shop_sales','gc_shop_sale_items','gc_shop_customer_payments','gc_expense_management',
    'gc_expense_recurring','gc_petty_cash','gc_expense_budgets','gc_fixed_assets',
    'gc_payroll_advances','gc_payroll_leave','gc_payroll_attendance','gc_teacher_napsa_returns','gc_audit_log'
  ] LOOP
    seq_name := NULL;
    IF to_regclass(format('public.%I', t)) IS NOT NULL THEN
      seq_name := pg_get_serial_sequence(format('public.%I', t), 'id');
    END IF;

    IF seq_name IS NOT NULL THEN
      EXECUTE format('SELECT max(id)::bigint FROM public.%I', t) INTO max_id;
      PERFORM setval(seq_name::regclass, coalesce(max_id, 1), max_id IS NOT NULL);
      synced := synced + 1;
    END IF;
  END LOOP;

  RETURN synced;
END;
$function$;
