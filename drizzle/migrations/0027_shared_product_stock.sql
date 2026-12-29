-- Shared stock ledger: one authoritative quantity per product for every user/device.
CREATE TABLE IF NOT EXISTS public.product_stock (
  product_id uuid PRIMARY KEY REFERENCES public.products(id) ON DELETE CASCADE,
  quantity integer NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  low_threshold integer NOT NULL DEFAULT 10 CHECK (low_threshold >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

ALTER TABLE public.product_stock ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff can read product stock" ON public.product_stock;
CREATE POLICY "Staff can read product stock" ON public.product_stock
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'staff') OR public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Stock managers can insert product stock" ON public.product_stock;
CREATE POLICY "Stock managers can insert product stock" ON public.product_stock
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_role(auth.uid(), 'admin')
    OR (
      public.has_role(auth.uid(), 'staff')
      AND coalesce(auth.jwt() -> 'app_metadata' ->> 'operational_role', '') = 'armazem_responsavel'
    )
  );

DROP POLICY IF EXISTS "Stock managers can update product stock" ON public.product_stock;
CREATE POLICY "Stock managers can update product stock" ON public.product_stock
  FOR UPDATE TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin')
    OR (
      public.has_role(auth.uid(), 'staff')
      AND coalesce(auth.jwt() -> 'app_metadata' ->> 'operational_role', '') = 'armazem_responsavel'
    )
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'admin')
    OR (
      public.has_role(auth.uid(), 'staff')
      AND coalesce(auth.jwt() -> 'app_metadata' ->> 'operational_role', '') = 'armazem_responsavel'
    )
  );

CREATE INDEX IF NOT EXISTS product_stock_updated_at_idx ON public.product_stock(updated_at DESC);
NOTIFY pgrst, 'reload schema';
