ALTER TABLE users
  ADD COLUMN IF NOT EXISTS analyst_permissions jsonb NOT NULL
    DEFAULT '{"catalog":true,"inventory":true,"imports":true,"reports":true}'::jsonb;

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS brand varchar(150),
  ADD COLUMN IF NOT EXISTS manufacturer varchar(180),
  ADD COLUMN IF NOT EXISTS sku varchar(80),
  ADD COLUMN IF NOT EXISTS barcode varchar(80),
  ADD COLUMN IF NOT EXISTS dosage_form varchar(100),
  ADD COLUMN IF NOT EXISTS strength varchar(100),
  ADD COLUMN IF NOT EXISTS composition text,
  ADD COLUMN IF NOT EXISTS pack_size varchar(100),
  ADD COLUMN IF NOT EXISTS mrp numeric(10,2),
  ADD COLUMN IF NOT EXISTS storage_instructions text,
  ADD COLUMN IF NOT EXISTS expiry_date date,
  ADD COLUMN IF NOT EXISTS safety_information text,
  ADD COLUMN IF NOT EXISTS image_url text,
  ADD COLUMN IF NOT EXISTS approval_status varchar(24) NOT NULL DEFAULT 'published',
  ADD COLUMN IF NOT EXISTS rejection_reason text,
  ADD COLUMN IF NOT EXISTS submitted_by uuid REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS reviewed_by uuid REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT NOW();

UPDATE products SET approval_status = 'archived' WHERE NOT is_active AND approval_status = 'published';
ALTER TABLE products ALTER COLUMN approval_status SET DEFAULT 'draft';
CREATE UNIQUE INDEX IF NOT EXISTS products_sku_unique ON products (lower(sku)) WHERE sku IS NOT NULL;
CREATE INDEX IF NOT EXISTS products_approval_status_idx ON products (approval_status, created_at DESC);

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'products_approval_status_valid') THEN
    ALTER TABLE products ADD CONSTRAINT products_approval_status_valid
      CHECK (approval_status IN ('draft','pending_approval','approved','published','rejected','archived'));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS product_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  actor_user_id uuid REFERENCES users(id),
  previous_status varchar(24),
  new_status varchar(24) NOT NULL,
  note text,
  snapshot jsonb,
  created_at timestamptz NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS product_status_history_product_idx ON product_status_history(product_id, created_at DESC);
CREATE INDEX IF NOT EXISTS product_status_history_actor_idx ON product_status_history(actor_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS inventory_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES dark_stores(id),
  product_id uuid NOT NULL REFERENCES products(id),
  actor_user_id uuid REFERENCES users(id),
  quantity_change integer NOT NULL CHECK (quantity_change <> 0),
  available_after integer NOT NULL CHECK (available_after >= 0),
  note text,
  created_at timestamptz NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS inventory_movements_store_idx ON inventory_movements(store_id, created_at DESC);
CREATE INDEX IF NOT EXISTS inventory_movements_product_idx ON inventory_movements(product_id, created_at DESC);

CREATE TABLE IF NOT EXISTS product_import_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  analyst_user_id uuid NOT NULL REFERENCES users(id),
  filename varchar(255),
  total_rows integer NOT NULL DEFAULT 0,
  imported_rows integer NOT NULL DEFAULT 0,
  error_rows jsonb NOT NULL DEFAULT '[]'::jsonb,
  status varchar(20) NOT NULL CHECK (status IN ('completed','rejected')),
  created_at timestamptz NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS product_import_runs_actor_idx ON product_import_runs(analyst_user_id, created_at DESC);
