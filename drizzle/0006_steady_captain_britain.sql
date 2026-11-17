CREATE TABLE "store_inventory" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"available_stock" integer DEFAULT 0 NOT NULL,
	"reserved_stock" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "unique_store_product" UNIQUE("store_id","product_id"),
	CONSTRAINT "available_stock_non_negative" CHECK ("store_inventory"."available_stock" >= 0),
	CONSTRAINT "reserved_stock_non_negative" CHECK ("store_inventory"."reserved_stock" >= 0)
);
--> statement-breakpoint
ALTER TABLE "store_inventory" ADD CONSTRAINT "store_inventory_store_id_dark_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."dark_stores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_inventory" ADD CONSTRAINT "store_inventory_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;