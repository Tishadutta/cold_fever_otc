import {
  pgTable,
  uuid,
  varchar,
  text,
  timestamp,
  date,
  integer,
  boolean,
  numeric,
  pgEnum,
  unique,
  check,
  jsonb,
  doublePrecision,
} from "drizzle-orm/pg-core";

import { sql } from "drizzle-orm";

// ======================================================
// ENUMS
// ======================================================

export const productCategoryEnum = pgEnum("product_category", [
  "cold",
  "fever",
  "combo",
  "general",
]);

export const userRoleEnum = pgEnum("user_role", [
  "customer",
  "admin",
  "pharmacist",
  "delivery_partner",
  "analyst",
]);

export const orderStatusEnum = pgEnum("order_status", [
  "pending",
  "confirmed",
  "preparing",
  "out_for_delivery",
  "delivered",
  "cancelled",
]);

export const paymentStatusEnum = pgEnum("payment_status", [
  "pending",
  "paid",
  "failed",
  "refunded",
]);

export const deliveryAssignmentStatusEnum = pgEnum(
  "delivery_assignment_status",
  ["assigned", "accepted", "rejected", "picked_up", "delivered", "cancelled"],
);

// ======================================================
// USERS
// ======================================================

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),

  name: varchar("name", { length: 100 }).notNull(),

  phone: varchar("phone", { length: 15 }).notNull().unique(),

  role: varchar("role", { length: 20 }).notNull().default("customer"),

  createdAt: timestamp("created_at", {
    withTimezone: true,
    mode: "date",
  })
    .defaultNow()
    .notNull(),

  email: varchar("email", { length: 255 }).notNull().unique(),

  passwordHash: varchar("password_hash", { length: 255 }).notNull(),

  isActive: boolean("is_active").notNull().default(true),
  analystPermissions: jsonb("analyst_permissions").$type<{ catalog: boolean; inventory: boolean; imports: boolean; reports: boolean }>().notNull().default({ catalog: true, inventory: true, imports: true, reports: true }),
});

// ======================================================
// DELIVERY PARTNER PROFILES
// Defined exactly once
// ======================================================

export const deliveryPartnerProfiles = pgTable("delivery_partner_profiles", {
  id: uuid("id").defaultRandom().primaryKey(),

  userId: uuid("user_id")
    .notNull()
    .unique()
    .references(() => users.id),

  vehicleType: varchar("vehicle_type", { length: 50 }),

  vehicleNumber: varchar("vehicle_number", { length: 30 }).unique(),

  isAvailable: boolean("is_available").notNull().default(false),

  isVerified: boolean("is_verified").notNull().default(false),

  currentLatitude: doublePrecision("current_latitude"),

  currentLongitude: doublePrecision("current_longitude"),

  createdAt: timestamp("created_at", {
    withTimezone: true,
    mode: "date",
  })
    .defaultNow()
    .notNull(),

  updatedAt: timestamp("updated_at", {
    withTimezone: true,
    mode: "date",
  })
    .defaultNow()
    .notNull(),
});

// ======================================================
// PRODUCTS
// ======================================================

export const products = pgTable("products", {
  id: uuid("id").defaultRandom().primaryKey(),

  category: productCategoryEnum("category").notNull().default("general"),

  name: varchar("name", { length: 150 }).notNull(),

  description: text("description"),

  price: numeric("price", {
    precision: 10,
    scale: 2,
  }).notNull(),

  stock: integer("stock").notNull().default(0),

  isActive: boolean("is_active").notNull().default(true),

  brand: varchar("brand", { length: 150 }),
  manufacturer: varchar("manufacturer", { length: 180 }),
  sku: varchar("sku", { length: 80 }),
  barcode: varchar("barcode", { length: 80 }),
  dosageForm: varchar("dosage_form", { length: 100 }),
  strength: varchar("strength", { length: 100 }),
  composition: text("composition"),
  packSize: varchar("pack_size", { length: 100 }),
  mrp: numeric("mrp", { precision: 10, scale: 2 }),
  storageInstructions: text("storage_instructions"),
  expiryDate: date("expiry_date", { mode: "string" }),
  safetyInformation: text("safety_information"),
  imageUrl: text("image_url"),
  approvalStatus: varchar("approval_status", { length: 24 }).notNull().default("draft"),
  rejectionReason: text("rejection_reason"),
  submittedBy: uuid("submitted_by").references(() => users.id),
  reviewedBy: uuid("reviewed_by").references(() => users.id),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true, mode: "date" }),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).defaultNow().notNull(),

  createdAt: timestamp("created_at", {
    withTimezone: true,
    mode: "date",
  })
    .defaultNow()
    .notNull(),
});

// ======================================================
// DARK STORES
// ======================================================

export const darkStores = pgTable("dark_stores", {
  id: uuid("id").defaultRandom().primaryKey(),

  name: varchar("name", { length: 150 }).notNull(),

  address: text("address").notNull(),

  latitude: numeric("latitude", {
    precision: 10,
    scale: 7,
  }).notNull(),

  longitude: numeric("longitude", {
    precision: 10,
    scale: 7,
  }).notNull(),

  activeStatus: boolean("active_status").notNull().default(true),

  operatingHours: jsonb("operating_hours"),

  createdAt: timestamp("created_at", {
    withTimezone: true,
    mode: "date",
  })
    .defaultNow()
    .notNull(),
});

// ======================================================
// PRODUCT BUNDLE ITEMS
// ======================================================

export const productBundleItems = pgTable(
  "product_bundle_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),

    bundleId: uuid("bundle_id")
      .notNull()
      .references(() => products.id),

    productId: uuid("product_id")
      .notNull()
      .references(() => products.id),

    quantity: integer("quantity").notNull().default(1),

    createdAt: timestamp("created_at", {
      withTimezone: true,
      mode: "date",
    })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    unique("unique_bundle_component").on(table.bundleId, table.productId),

    check("bundle_quantity_positive", sql`${table.quantity} > 0`),
  ],
);

// ======================================================
// STORE INVENTORY
// ======================================================

export const storeInventory = pgTable(
  "store_inventory",
  {
    id: uuid("id").defaultRandom().primaryKey(),

    storeId: uuid("store_id")
      .notNull()
      .references(() => darkStores.id),

    productId: uuid("product_id")
      .notNull()
      .references(() => products.id),

    availableStock: integer("available_stock").notNull().default(0),

    reservedStock: integer("reserved_stock").notNull().default(0),

    updatedAt: timestamp("updated_at", {
      withTimezone: true,
      mode: "date",
    })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    unique("unique_store_product").on(table.storeId, table.productId),

    check("available_stock_non_negative", sql`${table.availableStock} >= 0`),

    check("reserved_stock_non_negative", sql`${table.reservedStock} >= 0`),
  ],
);

// ======================================================
// ORDERS
// ======================================================

export const orders = pgTable(
  "orders",
  {
    id: uuid("id").defaultRandom().primaryKey(),

    customerId: uuid("customer_id")
      .notNull()
      .references(() => users.id),

    storeId: uuid("store_id")
      .notNull()
      .references(() => darkStores.id),

    status: orderStatusEnum("status").notNull().default("pending"),

    paymentStatus: paymentStatusEnum("payment_status")
      .notNull()
      .default("pending"),

    totalAmount: numeric("total_amount", {
      precision: 10,
      scale: 2,
    }).notNull(),

    deliveryAddress: text("delivery_address").notNull(),

    clientRequestId: varchar("client_request_id", { length: 64 }),

    requestFingerprint: text("request_fingerprint"),

    createdAt: timestamp("created_at", {
      withTimezone: true,
      mode: "date",
    })
      .defaultNow()
      .notNull(),

    updatedAt: timestamp("updated_at", {
      withTimezone: true,
      mode: "date",
    })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check("orders_total_amount_non_negative", sql`${table.totalAmount} >= 0`),
    unique("orders_customer_client_request").on(table.customerId, table.clientRequestId),
  ],
);

// ======================================================
// ORDER ITEMS
// ======================================================

export const orderItems = pgTable(
  "order_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),

    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id),

    productId: uuid("product_id")
      .notNull()
      .references(() => products.id),

    productName: varchar("product_name", {
      length: 150,
    }).notNull(),

    unitPrice: numeric("unit_price", {
      precision: 10,
      scale: 2,
    }).notNull(),

    quantity: integer("quantity").notNull(),

    subtotal: numeric("subtotal", {
      precision: 10,
      scale: 2,
    }).notNull(),

    createdAt: timestamp("created_at", {
      withTimezone: true,
      mode: "date",
    })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check("order_items_quantity_positive", sql`${table.quantity} > 0`),

    check("order_items_unit_price_non_negative", sql`${table.unitPrice} >= 0`),

    check("order_items_subtotal_non_negative", sql`${table.subtotal} >= 0`),
  ],
);

// ======================================================
// DELIVERY ASSIGNMENTS
// Defined exactly once
// Matches existing PostgreSQL columns
// ======================================================

export const deliveryAssignments = pgTable("delivery_assignments", {
  id: uuid("id").defaultRandom().primaryKey(),

  orderId: uuid("order_id")
    .notNull()
    .references(() => orders.id),

  // Actual database column is delivery_partner_user_id
  deliveryPartnerId: uuid("delivery_partner_user_id")
    .notNull()
    .references(() => users.id),

  assignedBy: uuid("assigned_by").references(() => users.id),

  // Existing database column is VARCHAR, not the enum type
  status: varchar("status", { length: 20 }).notNull().default("assigned"),

  rejectionReason: text("rejection_reason"),

  assignedAt: timestamp("assigned_at", {
    withTimezone: true,
    mode: "date",
  })
    .defaultNow()
    .notNull(),

  acceptedAt: timestamp("accepted_at", {
    withTimezone: true,
    mode: "date",
  }),

  pickedUpAt: timestamp("picked_up_at", {
    withTimezone: true,
    mode: "date",
  }),

  deliveredAt: timestamp("delivered_at", {
    withTimezone: true,
    mode: "date",
  }),

  createdAt: timestamp("created_at", {
    withTimezone: true,
    mode: "date",
  })
    .defaultNow()
    .notNull(),

  updatedAt: timestamp("updated_at", {
    withTimezone: true,
    mode: "date",
  })
    .defaultNow()
    .notNull(),
});

// ======================================================
// PAYMENTS — RAZORPAY
// Matches drizzle/0020_payments.sql
// ======================================================

export const payments = pgTable(
  "payments",
  {
    id: uuid("id").defaultRandom().primaryKey(),

    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "restrict" }),

    customerId: uuid("customer_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),

    razorpayOrderId: varchar("razorpay_order_id", {
      length: 100,
    })
      .notNull()
      .unique(),

    razorpayPaymentId: varchar("razorpay_payment_id", {
      length: 100,
    }).unique(),

    amountPaise: integer("amount_paise").notNull(),

    currency: varchar("currency", { length: 3 })
      .notNull()
      .default("INR"),

    status: varchar("status", { length: 20 })
      .notNull()
      .default("created"),

    failureReason: text("failure_reason"),

    createdAt: timestamp("created_at", {
      withTimezone: true,
      mode: "date",
    })
      .defaultNow()
      .notNull(),

    updatedAt: timestamp("updated_at", {
      withTimezone: true,
      mode: "date",
    })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check("payments_amount_positive", sql`${table.amountPaise} > 0`),
    check(
      "payments_status_valid",
      sql`${table.status} IN ('created', 'paid', 'failed', 'refunded')`,
    ),
  ],
);

