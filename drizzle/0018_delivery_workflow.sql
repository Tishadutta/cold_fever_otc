
CREATE TYPE delivery_assignment_status AS ENUM (
    'assigned',
    'accepted',
    'rejected',
    'picked_up',
    'delivered',
    'cancelled'
);

CREATE TABLE delivery_partner_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    user_id UUID NOT NULL UNIQUE
        REFERENCES users(id),

    vehicle_type VARCHAR(50),

    vehicle_number VARCHAR(30),

    is_available BOOLEAN NOT NULL DEFAULT FALSE,

    current_latitude NUMERIC(10, 7),

    current_longitude NUMERIC(10, 7),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT delivery_partner_latitude_valid
        CHECK (
            current_latitude IS NULL
            OR current_latitude BETWEEN -90 AND 90
        ),

    CONSTRAINT delivery_partner_longitude_valid
        CHECK (
            current_longitude IS NULL
            OR current_longitude BETWEEN -180 AND 180
        ),

    CONSTRAINT delivery_partner_coordinates_together
        CHECK (
            (current_latitude IS NULL AND current_longitude IS NULL)
            OR
            (current_latitude IS NOT NULL AND current_longitude IS NOT NULL)
        )
);

CREATE TABLE delivery_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    order_id UUID NOT NULL
        REFERENCES orders(id),

    delivery_partner_id UUID NOT NULL
        REFERENCES users(id),

    assigned_by UUID
        REFERENCES users(id),

    status delivery_assignment_status NOT NULL DEFAULT 'assigned',

    rejection_reason TEXT,

    assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    accepted_at TIMESTAMPTZ,

    picked_up_at TIMESTAMPTZ,

    delivered_at TIMESTAMPTZ,

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX delivery_assignments_order_idx
    ON delivery_assignments(order_id);

CREATE INDEX delivery_assignments_partner_idx
    ON delivery_assignments(delivery_partner_id);

CREATE INDEX delivery_assignments_status_idx
    ON delivery_assignments(status);

-- An order can have only one active assignment at a time.
CREATE UNIQUE INDEX delivery_assignments_one_active_order
    ON delivery_assignments(order_id)
    WHERE status IN ('assigned', 'accepted', 'picked_up');

-- A delivery partner can have only one active delivery at a time.
CREATE UNIQUE INDEX delivery_assignments_one_active_partner
    ON delivery_assignments(delivery_partner_id)
    WHERE status IN ('assigned', 'accepted', 'picked_up');
