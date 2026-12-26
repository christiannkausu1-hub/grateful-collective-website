-- THE GRATEFUL COLLECTIVE: allow an authenticated account to edit only its own supplier invoices.
-- Additive and non-destructive: this does not alter or delete invoice/payment records.
-- Run once in Supabase SQL Editor if invoice edits are blocked by table permissions or RLS.

BEGIN;

GRANT UPDATE ON TABLE public.trade_payables TO authenticated;

DROP POLICY IF EXISTS gc_trade_payables_update_own_v109 ON public.trade_payables;
CREATE POLICY gc_trade_payables_update_own_v109
ON public.trade_payables
FOR UPDATE
TO authenticated
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid());

COMMIT;
