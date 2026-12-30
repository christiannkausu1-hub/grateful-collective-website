-- Consolidate user-role SELECT authorization while preserving admin-only writes.
-- Administrators retain full role management. Signed-in users may read only
-- their own role; non-administrators cannot create, modify, or delete roles.
DROP POLICY IF EXISTS "Administrators manage user roles" ON public.gc_user_roles;
DROP POLICY IF EXISTS "Users can view their own role" ON public.gc_user_roles;

CREATE POLICY gc_user_roles_select_v153
ON public.gc_user_roles
FOR SELECT
TO authenticated
USING (
  (SELECT public.gc_current_user_role()) = 'administrator'
  OR user_id = (SELECT auth.uid())
);

CREATE POLICY gc_user_roles_insert_admin_v153
ON public.gc_user_roles
FOR INSERT
TO authenticated
WITH CHECK (
  (SELECT public.gc_current_user_role()) = 'administrator'
);

CREATE POLICY gc_user_roles_update_admin_v153
ON public.gc_user_roles
FOR UPDATE
TO authenticated
USING (
  (SELECT public.gc_current_user_role()) = 'administrator'
)
WITH CHECK (
  (SELECT public.gc_current_user_role()) = 'administrator'
);

CREATE POLICY gc_user_roles_delete_admin_v153
ON public.gc_user_roles
FOR DELETE
TO authenticated
USING (
  (SELECT public.gc_current_user_role()) = 'administrator'
);

NOTIFY pgrst, 'reload schema';
