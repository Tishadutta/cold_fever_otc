ALTER TABLE orders
ADD COLUMN IF NOT EXISTS payment_status VARCHAR(20)
NOT NULL DEFAULT 'pending';

CREATE TABLE IF NOT EXISTS order_status_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    previous_status VARCHAR(40),
    new_status VARCHAR(40) NOT NULL,
    changed_by UUID REFERENCES users(id),
    note TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_order_status_history_order
ON order_status_history(order_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_orders_payment_status
ON orders(payment_status);