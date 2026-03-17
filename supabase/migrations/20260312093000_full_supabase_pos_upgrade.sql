-- Full Supabase POS upgrade
-- Adds richer transaction schema, server-side hold orders, stronger stock guards,
-- analytics views, indexes, and complete RLS policies.

-- -----------------------------------------------------------------------------
-- 0) Bootstrap base schema (safe for empty database)
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'app_role') THEN
    CREATE TYPE public.app_role AS ENUM ('admin', 'kasir');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  role public.app_role NOT NULL,
  UNIQUE (user_id, role)
);

CREATE TABLE IF NOT EXISTS public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  price NUMERIC(12,2) NOT NULL DEFAULT 0,
  stock INTEGER NOT NULL DEFAULT 0,
  category TEXT NOT NULL DEFAULT 'Umum',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) NOT NULL,
  total_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  payment_method TEXT NOT NULL DEFAULT 'Tunai',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.transaction_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id UUID REFERENCES public.transactions(id) ON DELETE CASCADE NOT NULL,
  product_id UUID REFERENCES public.products(id) NOT NULL,
  product_name TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  price NUMERIC(12,2) NOT NULL DEFAULT 0
);

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transaction_items ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.has_role(_user_id UUID, _role public.app_role)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = _role
  )
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.has_role(auth.uid(), 'admin')
$$;

CREATE OR REPLACE FUNCTION public.is_kasir()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.has_role(auth.uid(), 'kasir')
$$;

CREATE OR REPLACE FUNCTION public.update_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_products_updated_at ON public.products;
CREATE TRIGGER trg_products_updated_at
BEFORE UPDATE ON public.products
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at();

DROP POLICY IF EXISTS "Admins can manage all roles" ON public.user_roles;
DROP POLICY IF EXISTS "Users can view own role" ON public.user_roles;
DROP POLICY IF EXISTS "Anyone authenticated can view products" ON public.products;
DROP POLICY IF EXISTS "Admins can insert products" ON public.products;
DROP POLICY IF EXISTS "Admins can update products" ON public.products;
DROP POLICY IF EXISTS "Admins can delete products" ON public.products;

CREATE POLICY "Admins can manage all roles"
  ON public.user_roles FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "Users can view own role"
  ON public.user_roles FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "Anyone authenticated can view products"
  ON public.products FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Admins can insert products"
  ON public.products FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY "Admins can update products"
  ON public.products FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "Admins can delete products"
  ON public.products FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- -----------------------------------------------------------------------------
-- 1) Transactions: enrich bookkeeping fields
-- -----------------------------------------------------------------------------
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS subtotal_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tax_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS paid_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS change_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS note TEXT,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'paid',
  ADD COLUMN IF NOT EXISTS order_no TEXT,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'transactions_payment_method_check'
  ) THEN
    ALTER TABLE public.transactions
      ADD CONSTRAINT transactions_payment_method_check
      CHECK (payment_method IN ('Tunai', 'QRIS', 'Transfer', 'Debit', 'Kredit'));
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'transactions_status_check'
  ) THEN
    ALTER TABLE public.transactions
      ADD CONSTRAINT transactions_status_check
      CHECK (status IN ('paid', 'void', 'refunded'));
  END IF;
END $$;

-- Backfill safe defaults for historical rows
UPDATE public.transactions
SET
  subtotal_amount = COALESCE(subtotal_amount, total_amount),
  paid_amount = CASE WHEN payment_method = 'Tunai' THEN COALESCE(paid_amount, total_amount) ELSE COALESCE(paid_amount, total_amount) END,
  change_amount = COALESCE(change_amount, 0),
  updated_at = COALESCE(updated_at, created_at)
WHERE subtotal_amount = 0 OR paid_amount = 0;

-- Auto-update timestamp on transaction edits
DROP TRIGGER IF EXISTS trg_transactions_updated_at ON public.transactions;
CREATE TRIGGER trg_transactions_updated_at
BEFORE UPDATE ON public.transactions
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at();

-- Optional readable order number
CREATE OR REPLACE FUNCTION public.generate_order_no()
RETURNS TEXT
LANGUAGE plpgsql
AS $$
DECLARE
  ts_part TEXT;
  rand_part TEXT;
BEGIN
  ts_part := to_char(now(), 'YYMMDDHH24MISS');
  rand_part := upper(substring(replace(gen_random_uuid()::text, '-', '') from 1 for 4));
  RETURN 'TRX-' || ts_part || '-' || rand_part;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_order_no_if_empty()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.order_no IS NULL OR length(trim(NEW.order_no)) = 0 THEN
    NEW.order_no := public.generate_order_no();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_set_order_no ON public.transactions;
CREATE TRIGGER trg_set_order_no
BEFORE INSERT ON public.transactions
FOR EACH ROW
EXECUTE FUNCTION public.set_order_no_if_empty();

CREATE UNIQUE INDEX IF NOT EXISTS idx_transactions_order_no ON public.transactions(order_no);
CREATE INDEX IF NOT EXISTS idx_transactions_user_created_at ON public.transactions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_created_at ON public.transactions(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_payment_method ON public.transactions(payment_method);

-- -----------------------------------------------------------------------------
-- 2) Transaction items: line total + strict stock validation
-- -----------------------------------------------------------------------------
ALTER TABLE public.transaction_items
  ADD COLUMN IF NOT EXISTS line_total NUMERIC(12,2) NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_transaction_items_transaction_id ON public.transaction_items(transaction_id);
CREATE INDEX IF NOT EXISTS idx_transaction_items_product_id ON public.transaction_items(product_id);

-- Replace old stock trigger with guarded atomic trigger
DROP TRIGGER IF EXISTS trg_reduce_stock ON public.transaction_items;
DROP FUNCTION IF EXISTS public.reduce_stock();

CREATE OR REPLACE FUNCTION public.process_transaction_item()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  current_stock INTEGER;
BEGIN
  IF NEW.quantity <= 0 THEN
    RAISE EXCEPTION 'Quantity must be greater than zero';
  END IF;

  -- lock product row to avoid race condition
  SELECT stock INTO current_stock
  FROM public.products
  WHERE id = NEW.product_id
  FOR UPDATE;

  IF current_stock IS NULL THEN
    RAISE EXCEPTION 'Product not found';
  END IF;

  IF current_stock < NEW.quantity THEN
    RAISE EXCEPTION 'Insufficient stock for product %', NEW.product_name;
  END IF;

  NEW.line_total := COALESCE(NEW.price, 0) * COALESCE(NEW.quantity, 0);

  UPDATE public.products
  SET stock = stock - NEW.quantity
  WHERE id = NEW.product_id;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_process_transaction_item
BEFORE INSERT ON public.transaction_items
FOR EACH ROW
EXECUTE FUNCTION public.process_transaction_item();

-- -----------------------------------------------------------------------------
-- 3) Hold orders fully in Supabase (server-side)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.hold_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  hold_name TEXT NOT NULL,
  payment_method TEXT NOT NULL DEFAULT 'Tunai',
  cash_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  discount_percent NUMERIC(5,2) NOT NULL DEFAULT 0,
  tax_percent NUMERIC(5,2) NOT NULL DEFAULT 11,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.hold_orders ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.hold_order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hold_order_id UUID NOT NULL REFERENCES public.hold_orders(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id),
  product_name TEXT NOT NULL,
  price NUMERIC(12,2) NOT NULL DEFAULT 0,
  quantity INTEGER NOT NULL DEFAULT 1,
  line_total NUMERIC(12,2) GENERATED ALWAYS AS (price * quantity) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.hold_order_items ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_hold_orders_user_created_at ON public.hold_orders(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_hold_order_items_hold_order_id ON public.hold_order_items(hold_order_id);

DROP TRIGGER IF EXISTS trg_hold_orders_updated_at ON public.hold_orders;
CREATE TRIGGER trg_hold_orders_updated_at
BEFORE UPDATE ON public.hold_orders
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at();

-- -----------------------------------------------------------------------------
-- 4) Tighten RLS policies
-- -----------------------------------------------------------------------------
-- Existing policies can differ by environment, so drop-if-exists before create.
DROP POLICY IF EXISTS "Kasir can create transactions" ON public.transactions;
DROP POLICY IF EXISTS "Admin can view all transactions" ON public.transactions;
DROP POLICY IF EXISTS "Kasir can view own transactions" ON public.transactions;
DROP POLICY IF EXISTS "Admins can manage transactions" ON public.transactions;

CREATE POLICY "Kasir can create transactions"
  ON public.transactions FOR INSERT
  TO authenticated
  WITH CHECK (public.is_kasir() AND user_id = auth.uid());

CREATE POLICY "Admin can view all transactions"
  ON public.transactions FOR SELECT
  TO authenticated
  USING (public.is_admin());

CREATE POLICY "Kasir can view own transactions"
  ON public.transactions FOR SELECT
  TO authenticated
  USING (public.is_kasir() AND user_id = auth.uid());

CREATE POLICY "Admins can update transactions"
  ON public.transactions FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Kasir can create transaction items" ON public.transaction_items;
DROP POLICY IF EXISTS "Admin can view all transaction items" ON public.transaction_items;
DROP POLICY IF EXISTS "Kasir can view own transaction items" ON public.transaction_items;
DROP POLICY IF EXISTS "Kasir can create own transaction items" ON public.transaction_items;

CREATE POLICY "Kasir can create own transaction items"
  ON public.transaction_items FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.transactions t
      WHERE t.id = transaction_id
        AND t.user_id = auth.uid()
        AND public.is_kasir()
    )
  );

CREATE POLICY "Admin can view all transaction items"
  ON public.transaction_items FOR SELECT
  TO authenticated
  USING (public.is_admin());

CREATE POLICY "Kasir can view own transaction items"
  ON public.transaction_items FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.transactions t
      WHERE t.id = transaction_id
        AND t.user_id = auth.uid()
        AND public.is_kasir()
    )
  );

DROP POLICY IF EXISTS "Kasir can manage own hold orders" ON public.hold_orders;
DROP POLICY IF EXISTS "Admin can view all hold orders" ON public.hold_orders;
DROP POLICY IF EXISTS "Kasir can manage own hold order items" ON public.hold_order_items;
DROP POLICY IF EXISTS "Admin can view all hold order items" ON public.hold_order_items;

CREATE POLICY "Kasir can manage own hold orders"
  ON public.hold_orders FOR ALL
  TO authenticated
  USING (user_id = auth.uid() AND public.is_kasir())
  WITH CHECK (user_id = auth.uid() AND public.is_kasir());

CREATE POLICY "Admin can view all hold orders"
  ON public.hold_orders FOR SELECT
  TO authenticated
  USING (public.is_admin());

CREATE POLICY "Kasir can manage own hold order items"
  ON public.hold_order_items FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.hold_orders ho
      WHERE ho.id = hold_order_id
        AND ho.user_id = auth.uid()
        AND public.is_kasir()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.hold_orders ho
      WHERE ho.id = hold_order_id
        AND ho.user_id = auth.uid()
        AND public.is_kasir()
    )
  );

CREATE POLICY "Admin can view all hold order items"
  ON public.hold_order_items FOR SELECT
  TO authenticated
  USING (public.is_admin());

-- -----------------------------------------------------------------------------
-- 5) Analytics views for dashboard/reporting
-- -----------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.v_sales_daily AS
SELECT
  date_trunc('day', t.created_at) AS day,
  COUNT(*)::INT AS total_transactions,
  COALESCE(SUM(t.total_amount), 0)::NUMERIC(12,2) AS gross_sales,
  COALESCE(SUM(t.discount_amount), 0)::NUMERIC(12,2) AS total_discount,
  COALESCE(SUM(t.tax_amount), 0)::NUMERIC(12,2) AS total_tax,
  COALESCE(SUM(CASE WHEN t.payment_method = 'QRIS' THEN t.total_amount ELSE 0 END), 0)::NUMERIC(12,2) AS qris_sales,
  COALESCE(SUM(CASE WHEN t.payment_method = 'Tunai' THEN t.total_amount ELSE 0 END), 0)::NUMERIC(12,2) AS cash_sales
FROM public.transactions t
GROUP BY 1
ORDER BY 1 DESC;

CREATE OR REPLACE VIEW public.v_top_products AS
SELECT
  ti.product_id,
  MAX(ti.product_name) AS product_name,
  COALESCE(SUM(ti.quantity), 0)::INT AS qty_sold,
  COALESCE(SUM(ti.line_total), 0)::NUMERIC(12,2) AS revenue
FROM public.transaction_items ti
GROUP BY ti.product_id
ORDER BY qty_sold DESC, revenue DESC;

-- View privileges + RLS-friendly access
GRANT SELECT ON public.v_sales_daily TO authenticated;
GRANT SELECT ON public.v_top_products TO authenticated;

-- -----------------------------------------------------------------------------
-- 6) Helpful RPC for cashier checkout in single transaction
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.finalize_hold_order(_hold_order_id UUID)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tx_id UUID;
  v_hold public.hold_orders%ROWTYPE;
BEGIN
  SELECT * INTO v_hold
  FROM public.hold_orders
  WHERE id = _hold_order_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Hold order not found';
  END IF;

  IF v_hold.user_id <> auth.uid() AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  INSERT INTO public.transactions (
    user_id,
    subtotal_amount,
    discount_amount,
    tax_amount,
    total_amount,
    payment_method,
    paid_amount,
    change_amount,
    status
  )
  SELECT
    v_hold.user_id,
    COALESCE(SUM(hoi.price * hoi.quantity), 0),
    ROUND(COALESCE(SUM(hoi.price * hoi.quantity), 0) * (v_hold.discount_percent / 100.0), 2),
    ROUND((COALESCE(SUM(hoi.price * hoi.quantity), 0) - ROUND(COALESCE(SUM(hoi.price * hoi.quantity), 0) * (v_hold.discount_percent / 100.0), 2)) * (v_hold.tax_percent / 100.0), 2),
    ROUND((COALESCE(SUM(hoi.price * hoi.quantity), 0) - ROUND(COALESCE(SUM(hoi.price * hoi.quantity), 0) * (v_hold.discount_percent / 100.0), 2)) * (1 + v_hold.tax_percent / 100.0), 2),
    v_hold.payment_method,
    v_hold.cash_amount,
    0,
    'paid'
  FROM public.hold_order_items hoi
  WHERE hoi.hold_order_id = v_hold.id
  RETURNING id INTO v_tx_id;

  INSERT INTO public.transaction_items (
    transaction_id,
    product_id,
    product_name,
    quantity,
    price,
    line_total
  )
  SELECT
    v_tx_id,
    hoi.product_id,
    hoi.product_name,
    hoi.quantity,
    hoi.price,
    hoi.line_total
  FROM public.hold_order_items hoi
  WHERE hoi.hold_order_id = v_hold.id;

  DELETE FROM public.hold_orders WHERE id = v_hold.id;

  RETURN v_tx_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.finalize_hold_order(UUID) TO authenticated;
