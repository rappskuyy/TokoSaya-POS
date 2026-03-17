-- POS extra features: barcode, cashier shift, customer identity, refund/void metadata

-- 1) Product barcode
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS barcode TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_products_barcode_unique
  ON public.products(barcode)
  WHERE barcode IS NOT NULL AND length(trim(barcode)) > 0;

-- 2) Cashier shifts
CREATE TABLE IF NOT EXISTS public.cashier_shifts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  opening_cash NUMERIC(12,2) NOT NULL DEFAULT 0,
  closing_cash NUMERIC(12,2),
  cash_sales NUMERIC(12,2) NOT NULL DEFAULT 0,
  qris_sales NUMERIC(12,2) NOT NULL DEFAULT 0,
  expected_cash NUMERIC(12,2) NOT NULL DEFAULT 0,
  difference_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  opened_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  closed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.cashier_shifts ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'cashier_shifts_status_check'
  ) THEN
    ALTER TABLE public.cashier_shifts
      ADD CONSTRAINT cashier_shifts_status_check
      CHECK (status IN ('open', 'closed'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_cashier_shifts_user_opened_at ON public.cashier_shifts(user_id, opened_at DESC);
CREATE INDEX IF NOT EXISTS idx_cashier_shifts_status ON public.cashier_shifts(status);

DROP TRIGGER IF EXISTS trg_cashier_shifts_updated_at ON public.cashier_shifts;
CREATE TRIGGER trg_cashier_shifts_updated_at
BEFORE UPDATE ON public.cashier_shifts
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at();

-- 3) Link transactions to customer + shift + refund/void metadata
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS customer_name TEXT,
  ADD COLUMN IF NOT EXISTS shift_id UUID REFERENCES public.cashier_shifts(id),
  ADD COLUMN IF NOT EXISTS refunded_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS refund_reason TEXT,
  ADD COLUMN IF NOT EXISTS void_reason TEXT,
  ADD COLUMN IF NOT EXISTS processed_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_transactions_shift_id ON public.transactions(shift_id);
CREATE INDEX IF NOT EXISTS idx_transactions_customer_name ON public.transactions(customer_name);
CREATE INDEX IF NOT EXISTS idx_transactions_status_created_at ON public.transactions(status, created_at DESC);

-- 4) RLS policies for cashier_shifts
DROP POLICY IF EXISTS "Kasir can manage own cashier shifts" ON public.cashier_shifts;
DROP POLICY IF EXISTS "Admin can view all cashier shifts" ON public.cashier_shifts;

CREATE POLICY "Kasir can manage own cashier shifts"
  ON public.cashier_shifts FOR ALL
  TO authenticated
  USING (user_id = auth.uid() AND public.is_kasir())
  WITH CHECK (user_id = auth.uid() AND public.is_kasir());

CREATE POLICY "Admin can view all cashier shifts"
  ON public.cashier_shifts FOR SELECT
  TO authenticated
  USING (public.is_admin());

-- 5) RPC: close active cashier shift
CREATE OR REPLACE FUNCTION public.close_my_shift(_closing_cash NUMERIC, _note TEXT DEFAULT NULL)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_shift public.cashier_shifts%ROWTYPE;
  v_cash_sales NUMERIC(12,2);
  v_qris_sales NUMERIC(12,2);
  v_expected_cash NUMERIC(12,2);
BEGIN
  SELECT * INTO v_shift
  FROM public.cashier_shifts
  WHERE user_id = auth.uid() AND status = 'open'
  ORDER BY opened_at DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No active shift found';
  END IF;

  SELECT
    COALESCE(SUM(CASE WHEN payment_method = 'Tunai' THEN total_amount ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN payment_method = 'QRIS' THEN total_amount ELSE 0 END), 0)
  INTO v_cash_sales, v_qris_sales
  FROM public.transactions
  WHERE user_id = auth.uid()
    AND (shift_id = v_shift.id OR (shift_id IS NULL AND created_at >= v_shift.opened_at))
    AND status = 'paid';

  v_expected_cash := v_shift.opening_cash + v_cash_sales;

  UPDATE public.cashier_shifts
  SET
    closing_cash = _closing_cash,
    cash_sales = v_cash_sales,
    qris_sales = v_qris_sales,
    expected_cash = v_expected_cash,
    difference_amount = _closing_cash - v_expected_cash,
    note = _note,
    status = 'closed',
    closed_at = now(),
    updated_at = now()
  WHERE id = v_shift.id;

  RETURN v_shift.id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.close_my_shift(NUMERIC, TEXT) TO authenticated;
