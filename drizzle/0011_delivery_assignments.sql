CREATE TABLE IF NOT EXISTS delivery_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    delivery_partner_user_id UUID NOT NULL REFERENCES users(id),
    assigned_by UUID REFERENCES users(id),

    status VARCHAR(20) NOT NULL DEFAULT 'assigned'
        CHECK (status IN (
            'assigned',
            'accepted',
            'rejected',
            'picked_up',
            'delivered',
            'cancelled'
        )),

    rejection_reason TEXT,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    accepted_at TIMESTAMPTZ,
    picked_up_at TIMESTAMPTZ,
    delivered_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_delivery_assignments_partner
ON delivery_assignments(delivery_partner_user_id);

CREATE INDEX IF NOT EXISTS idx_delivery_assignments_order
ON delivery_assignments(order_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_assignment_per_order
ON delivery_assignments(order_id)
WHERE status IN ('assigned', 'accepted', 'picked_up');

CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_delivery_per_partner
ON delivery_assignments(delivery_partner_user_id)
WHERE status IN ('assigned', 'accepted', 'picked_up');