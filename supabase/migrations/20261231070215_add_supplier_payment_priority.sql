-- Add the payment-priority field used by the supplier register.
-- Existing suppliers default to IMMEDIATE to preserve the current application
-- fallback and keep every existing supplier row valid.
ALTER TABLE public.suppliers
  ADD COLUMN IF NOT EXISTS payment_priority text NOT NULL DEFAULT 'IMMEDIATE';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'suppliers_payment_priority_check'
      AND conrelid = 'public.suppliers'::regclass
  ) THEN
    ALTER TABLE public.suppliers
      ADD CONSTRAINT suppliers_payment_priority_check
      CHECK (payment_priority IN ('IMMEDIATE', 'NON IMMEDIATE'));
  END IF;
END
$$;

NOTIFY pgrst, 'reload schema';
