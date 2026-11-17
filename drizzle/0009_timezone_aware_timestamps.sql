ALTER TABLE "dark_stores"
ALTER COLUMN "created_at"
SET DATA TYPE timestamptz
USING "created_at" AT TIME ZONE 'Asia/Kolkata';
--> statement-breakpoint

ALTER TABLE "dark_stores"
ALTER COLUMN "created_at" SET DEFAULT now();
--> statement-breakpoint

ALTER TABLE "order_items"
ALTER COLUMN "created_at"
SET DATA TYPE timestamptz
USING "created_at" AT TIME ZONE 'Asia/Kolkata';
--> statement-breakpoint

ALTER TABLE "order_items"
ALTER COLUMN "created_at" SET DEFAULT now();
--> statement-breakpoint

ALTER TABLE "orders"
ALTER COLUMN "created_at"
SET DATA TYPE timestamptz
USING "created_at" AT TIME ZONE 'Asia/Kolkata';
--> statement-breakpoint

ALTER TABLE "orders"
ALTER COLUMN "created_at" SET DEFAULT now();
--> statement-breakpoint

ALTER TABLE "orders"
ALTER COLUMN "updated_at"
SET DATA TYPE timestamptz
USING "updated_at" AT TIME ZONE 'UTC';
--> statement-breakpoint

ALTER TABLE "orders"
ALTER COLUMN "updated_at" SET DEFAULT now();
--> statement-breakpoint

ALTER TABLE "product_bundle_items"
ALTER COLUMN "created_at"
SET DATA TYPE timestamptz
USING "created_at" AT TIME ZONE 'Asia/Kolkata';
--> statement-breakpoint

ALTER TABLE "product_bundle_items"
ALTER COLUMN "created_at" SET DEFAULT now();
--> statement-breakpoint

ALTER TABLE "products"
ALTER COLUMN "created_at"
SET DATA TYPE timestamptz
USING "created_at" AT TIME ZONE 'Asia/Kolkata';
--> statement-breakpoint

ALTER TABLE "products"
ALTER COLUMN "created_at" SET DEFAULT now();
--> statement-breakpoint

ALTER TABLE "store_inventory"
ALTER COLUMN "updated_at"
SET DATA TYPE timestamptz
USING "updated_at" AT TIME ZONE 'UTC';
--> statement-breakpoint

ALTER TABLE "store_inventory"
ALTER COLUMN "updated_at" SET DEFAULT now();
--> statement-breakpoint

ALTER TABLE "users"
ALTER COLUMN "created_at"
SET DATA TYPE timestamptz
USING "created_at" AT TIME ZONE 'Asia/Kolkata';
--> statement-breakpoint

ALTER TABLE "users"
ALTER COLUMN "created_at" SET DEFAULT now();