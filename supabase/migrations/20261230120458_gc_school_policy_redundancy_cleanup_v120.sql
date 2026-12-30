-- The school-role policy already includes administrators, so the narrower
-- administrator-only policy adds no access and is redundant on these tables.
drop policy if exists gc_role_access on public.lunch_payments;
drop policy if exists gc_role_access on public.pupils;
drop policy if exists gc_role_access on public.school_grade_fees;
drop policy if exists gc_role_access on public.school_tests;
drop policy if exists gc_role_access on public.test_payments;
notify pgrst,'reload schema';
