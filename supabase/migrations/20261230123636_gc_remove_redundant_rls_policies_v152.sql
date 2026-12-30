-- Remove permissive policies that cannot add access beyond existing restrictive policies.
-- gc_audit_log and gc_transfers are restricted to administrators; their matching
-- administrator permissive policies already cover every operation.
DROP POLICY IF EXISTS gc_audit_read_own ON public.gc_audit_log;
DROP POLICY IF EXISTS gc_transfers_own_all ON public.gc_transfers;

-- school_grade_fees is restrictively limited to administrators and school_staff;
-- the matching role policy already grants those rows for every operation.
DROP POLICY IF EXISTS school_grade_fees_delete_own ON public.school_grade_fees;
DROP POLICY IF EXISTS school_grade_fees_insert_own ON public.school_grade_fees;
DROP POLICY IF EXISTS school_grade_fees_select_own ON public.school_grade_fees;
DROP POLICY IF EXISTS school_grade_fees_update_own ON public.school_grade_fees;

-- These permissive DELETE policies duplicate the identical restrictive guard.
-- Removing them does not weaken the admin/owner delete conditions.
DROP POLICY IF EXISTS gc_payment_delete_admin_v120 ON public.lunch_payments;
DROP POLICY IF EXISTS gc_payment_delete_admin_v120 ON public.payroll_records;
DROP POLICY IF EXISTS gc_payment_delete_admin_v120 ON public.rental_payments;
DROP POLICY IF EXISTS gc_payment_delete_admin_v120 ON public.test_payments;
DROP POLICY IF EXISTS gc_payment_delete_admin_v120 ON public.trade_receivable_payments;
DROP POLICY IF EXISTS gc_payment_delete_admin_v120 ON public.transactions;

NOTIFY pgrst, 'reload schema';
