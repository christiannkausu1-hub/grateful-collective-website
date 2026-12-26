THE GRATEFUL COLLECTIVE — V109 INVOICE UPDATE FIX

Files
- index.html: improved invoice edit workflow and explicit save confirmation.
- service-worker.js: updated cache version so browsers fetch the new page.
- GC_TRADE_PAYABLES_INVOICE_EDIT.sql: additive UPDATE permission/RLS policy for the signed-in owner of each invoice.

What changed
- The edit form now keeps the invoice ID in the form itself as well as in the page state.
- Existing payment history is re-read from Supabase before changing the invoice total.
- An invoice cannot be reduced below the amount already paid.
- If the revised invoice amount is lower than the old planned instalment, the planned instalment is reduced to the new total; historical payments are not changed.
- Moving the invoice date forward also moves an unchanged planned payment date forward when needed.
- The save is confirmed by reading the same invoice row back from Supabase. The editor is not cleared if the update was not confirmed.
- If Supabase reports a permission/RLS failure, the message explains the required database step.

Supabase step
1. Deploy the files in this ZIP to the same site.
2. In the same Supabase project, open SQL Editor and run GC_TRADE_PAYABLES_INVOICE_EDIT.sql once.
3. Refresh the website. Invoice updates are scoped to records whose user_id matches the signed-in user. Existing payments are not modified.

The migration does not alter existing records or payment rows. Live database permissions cannot be verified from this package build.
