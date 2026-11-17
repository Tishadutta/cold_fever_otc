CREATE TYPE "public"."user_role" AS ENUM(
  'customer',
  'admin',
  'pharmacist',
  'delivery_partner'
);
--> statement-breakpoint

ALTER TABLE "users"
ALTER COLUMN "role" DROP DEFAULT;
--> statement-breakpoint

ALTER TABLE "users"
ALTER COLUMN "role" TYPE "public"."user_role"
USING ("role"::"public"."user_role");
--> statement-breakpoint

ALTER TABLE "users"
ALTER COLUMN "role" SET DEFAULT 'customer';
--> statement-breakpoint

ALTER TABLE "users" ADD COLUMN "email" varchar(255) NOT NULL;
--> statement-breakpoint

ALTER TABLE "users" ADD COLUMN "password_hash" varchar(255) NOT NULL;
--> statement-breakpoint

ALTER TABLE "users" ADD COLUMN "is_active" boolean DEFAULT true NOT NULL;
--> statement-breakpoint

ALTER TABLE "users" ADD CONSTRAINT "users_email_unique" UNIQUE("email");