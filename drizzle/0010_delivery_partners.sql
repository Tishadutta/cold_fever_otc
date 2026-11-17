
CREATE TABLE IF NOT EXISTS delivery_partner_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    user_id UUID NOT NULL UNIQUE
        REFERENCES users(id) ON DELETE CASCADE,

    vehicle_type VARCHAR(50) NOT NULL,
    vehicle_number VARCHAR(30) NOT NULL UNIQUE,

    is_available BOOLEAN NOT NULL DEFAULT FALSE,
    is_verified BOOLEAN NOT NULL DEFAULT FALSE,

    current_latitude DOUBLE PRECISION,
    current_longitude DOUBLE PRECISION,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT delivery_latitude_range
        CHECK (
            current_latitude IS NULL OR
            current_latitude BETWEEN -90 AND 90
        ),

    CONSTRAINT delivery_longitude_range
        CHECK (
            current_longitude IS NULL OR
            current_longitude BETWEEN -180 AND 180
        )
);

CREATE INDEX IF NOT EXISTS
    idx_delivery_partner_available
ON delivery_partner_profiles(is_available);

CREATE INDEX IF NOT EXISTS
    idx_delivery_partner_user
ON delivery_partner_profiles(user_id);
