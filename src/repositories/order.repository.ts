import { and, eq, gte, sql, desc, ne } from "drizzle-orm";
import { db } from "../db";
import {
  darkStores,
  products,
  storeInventory,
  orders,
  orderItems,
  deliveryAssignments,
} from "../db/schema";
import { distanceKm, readDeliveryCoverageConfig } from "../services/deliveryAvailability.service";

interface CreateOrderInput {
  customerId: string;
  storeId: string;
  deliveryAddress: string;
  latitude?: number;
  longitude?: number;
  clientRequestId?: string;
  requestFingerprint?: string;
  items: {
    productId: string;
    quantity: number;
    expectedUnitPrice?: string;
  }[];
}

function priceToCents(price: string): number {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(price);

  if (!match) {
    throw new Error("Invalid product price in database");
  }

  return Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
}

function centsToAmount(cents: number): string {
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;
}

export async function createOrderTransaction(input: CreateOrderInput) {
  return db.transaction(async (tx) => {
    if (input.clientRequestId) {
      const lockKey = `${input.customerId}:${input.clientRequestId}`;
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`);
      const [existingOrder] = await tx
        .select()
        .from(orders)
        .where(and(
          eq(orders.customerId, input.customerId),
          eq(orders.clientRequestId, input.clientRequestId),
        ))
        .limit(1);
      if (existingOrder) {
        if (existingOrder.requestFingerprint !== input.requestFingerprint) {
          throw new Error("This order retry key was already used for different checkout details");
        }
        const existingItems = await tx
          .select()
          .from(orderItems)
          .where(eq(orderItems.orderId, existingOrder.id));
        return { order: existingOrder, items: existingItems, replayed: true };
      }
    }

    // 1. Verify that the selected store is active.
    const [store] = await tx
      .select()
      .from(darkStores)
      .where(
        and(
          eq(darkStores.id, input.storeId),
          eq(darkStores.activeStatus, true),
        ),
      )
      .limit(1);

    if (!store) {
      throw new Error("Store not found or inactive");
    }
    if (input.latitude !== undefined && input.longitude !== undefined) {
      const radiusKm = readDeliveryCoverageConfig().radiusKm;
      if (radiusKm === null) throw new Error("Delivery coverage is not configured");
      const distance = distanceKm(input.latitude, input.longitude, Number(store.latitude), Number(store.longitude));
      if (distance > radiusKm) throw new Error("The selected store does not serve this address");
    }

    const orderItemData: {
      productId: string;
      productName: string;
      unitPrice: string;
      quantity: number;
      subtotal: string;
    }[] = [];

    let totalCents = 0;

    // 2. Verify products, calculate prices and reserve stock.
    for (const item of input.items) {
      const [product] = await tx
        .select()
        .from(products)
        .where(
          and(eq(products.id, item.productId), eq(products.isActive, true), eq(products.approvalStatus, "published")),
        )
        .limit(1);

      if (!product) {
        throw new Error(`Product not found or inactive: ${item.productId}`);
      }

      const unitPriceCents = priceToCents(product.price);
      if (item.expectedUnitPrice !== undefined && priceToCents(item.expectedUnitPrice) !== unitPriceCents) {
        throw new Error(`Price changed for product: ${product.name}`);
      }
      const subtotalCents = unitPriceCents * item.quantity;

      if (!Number.isSafeInteger(subtotalCents)) {
        throw new Error("Order amount exceeds supported limits");
      }

      // Atomic reservation prevents overselling.
      const [reserved] = await tx
        .update(storeInventory)
        .set({
          availableStock: sql`${storeInventory.availableStock} - ${item.quantity}`,
          reservedStock: sql`${storeInventory.reservedStock} + ${item.quantity}`,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(storeInventory.storeId, input.storeId),
            eq(storeInventory.productId, item.productId),
            gte(storeInventory.availableStock, item.quantity),
          ),
        )
        .returning();

      if (!reserved) {
        throw new Error(`Insufficient inventory for product: ${product.name}`);
      }

      totalCents += subtotalCents;

      if (!Number.isSafeInteger(totalCents)) {
        throw new Error("Order total exceeds supported limits");
      }

      orderItemData.push({
        productId: product.id,
        productName: product.name,
        unitPrice: centsToAmount(unitPriceCents),
        quantity: item.quantity,
        subtotal: centsToAmount(subtotalCents),
      });
    }

    // 3. Create the order.
    const [order] = await tx
      .insert(orders)
      .values({
        customerId: input.customerId,
        storeId: input.storeId,
        deliveryAddress: input.deliveryAddress,
        totalAmount: centsToAmount(totalCents),
        clientRequestId: input.clientRequestId ?? null,
        requestFingerprint: input.requestFingerprint ?? null,
      })
      .returning();

    // 4. Save the order's product snapshots.
    const savedItems = await tx
      .insert(orderItems)
      .values(
        orderItemData.map((item) => ({
          orderId: order.id,
          ...item,
        })),
      )
      .returning();

    return {
      order,
      items: savedItems,
      replayed: false,
    };
  });
}
export async function getCustomerOrders(customerId: string) {
  return db
    .select()
    .from(orders)
    .where(eq(orders.customerId, customerId))
    .orderBy(desc(orders.createdAt));
}

export async function getCustomerOrderById(
  customerId: string,
  orderId: string,
) {
  const [order] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.customerId, customerId)))
    .limit(1);

  if (!order) {
    return null;
  }

  const items = await db
    .select()
    .from(orderItems)
    .where(eq(orderItems.orderId, orderId));

  const [delivery] = await db
    .select({ assignmentId: deliveryAssignments.id, status: deliveryAssignments.status })
    .from(deliveryAssignments)
    .where(eq(deliveryAssignments.orderId, orderId))
    .orderBy(desc(deliveryAssignments.assignedAt))
    .limit(1);

  return {
    order,
    items,
    delivery: delivery ?? null,
  };
}
export async function cancelCustomerOrder(customerId: string, orderId: string) {
  return db.transaction(async (tx) => {
    // Cancel only an order that is still pending or confirmed.
    const [previousOrder] = await tx
      .select({ status: orders.status })
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.customerId, customerId)))
      .for("update")
      .limit(1);
    const [cancelledOrder] = await tx
      .update(orders)
      .set({
        status: "cancelled",
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(orders.id, orderId),
          eq(orders.customerId, customerId),
          ne(orders.status, "cancelled"),
          sql`${orders.status} IN ('pending', 'confirmed')`,
          eq(orders.paymentStatus, "pending"),
        ),
      )
      .returning();

    if (!cancelledOrder) {
      throw new Error("Order not found or cannot be cancelled");
    }

    const items = await tx
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, orderId));

    for (const item of items) {
      const [released] = await tx
        .update(storeInventory)
        .set({
          availableStock: sql`${storeInventory.availableStock} + ${item.quantity}`,
          reservedStock: sql`${storeInventory.reservedStock} - ${item.quantity}`,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(storeInventory.storeId, cancelledOrder.storeId),
            eq(storeInventory.productId, item.productId),
            gte(storeInventory.reservedStock, item.quantity),
          ),
        )
        .returning();

      if (!released) {
        throw new Error("Unable to release reserved inventory");
      }
    }

    await tx.execute(sql`INSERT INTO order_status_history
      (order_id, previous_status, new_status, changed_by, note)
      VALUES (${orderId}, ${previousOrder?.status ?? "pending"}, 'cancelled', ${customerId}, 'Cancelled by customer')`);

    return {
      order: cancelledOrder,
      items,
    };
  });
}
