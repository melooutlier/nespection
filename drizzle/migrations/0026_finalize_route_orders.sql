-- Allow a route-linked draft order to be finalized as completed.
-- Once finalized, the existing draft-only update/line-item policies prevent operator edits.
DROP POLICY IF EXISTS "Users update own draft orders" ON public.orders;
CREATE POLICY "Users update own draft orders" ON public.orders
  FOR UPDATE TO authenticated
  USING ((created_by = auth.uid() AND status = 'draft') OR public.has_role(auth.uid(), 'admin'))
  WITH CHECK (
    (created_by = auth.uid() AND status IN ('draft', 'submitted', 'completed'))
    OR public.has_role(auth.uid(), 'admin')
  );

NOTIFY pgrst, 'reload schema';
