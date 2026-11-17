CREATE EXTENSION IF NOT EXISTS postgis;

ALTER TABLE dark_stores
ADD COLUMN IF NOT EXISTS location GEOGRAPHY(POINT, 4326);

CREATE INDEX IF NOT EXISTS idx_dark_stores_location
ON dark_stores USING GIST (location);

CREATE INDEX IF NOT EXISTS idx_dark_stores_active
ON dark_stores (active_status);