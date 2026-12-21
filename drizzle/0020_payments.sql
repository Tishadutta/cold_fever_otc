
BEGIN;

CREATE TABLE IF NOT EXISTS public.payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    order_id UUID NOT NULL
        REFERENCES public.orders(id) ON DELETE RESTRICT,

    customer_id UUID NOT NULL
        REFERENCES public.users(id) ON DELETE RESTRICT,

    razorpay_order_id VARCHAR(100) NOT NULL UNIQUE,

    razorpay_payment_id VARCHAR(100) UNIQUE,

    amount_paise INTEGER NOT NULL
        CHECK (amount_paise > 0),

    currency VARCHAR(3) NOT NULL DEFAULT 'INR',

    status VARCHAR(20) NOT NULL DEFAULT 'created'
        CHECK (
            status IN ('created', 'paid', 'failed', 'refunded')
        ),

    failure_reason TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payments_order_id
    ON public.payments(order_id);

CREATE INDEX IF NOT EXISTS idx_payments_customer_id
    ON public.payments(customer_id);

CREATE INDEX IF NOT EXISTS idx_payments_status
    ON public.payments(status);

COMMIT;
