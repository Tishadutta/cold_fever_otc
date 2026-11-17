import { and, eq, sql } from "drizzle-orm";
import { db } from "../db";
import { storeInventory } from "../db/schema";

/**
 * Get inventory for a specific product at a specific dark store.
 */
export async function getStoreProductInventory(
  storeId: string,
  productId: string,
) {
  const result = await db
    .select()
    .from(storeInventory)
    .where(
      and(
        eq(storeInventory.storeId, storeId),
        eq(storeInventory.productId, productId),
      ),
    )
    .limit(1);

  return result[0] ?? null;
}

/**
 * Get all inventory records for a dark store.
 */
export async function getStoreInventory(storeId: string) {
  return db
    .select()
    .from(storeInventory)
    .where(eq(storeInventory.storeId, storeId));
}

/**
 * Create an inventory record for a product at a dark store.
 */
export async function createStoreInventory(data: {
  storeId: string;
  productId: string;
  availableStock?: number;
}) {
  const result = await db
    .insert(storeInventory)
    .values({
      storeId: data.storeId,
      productId: data.productId,
      availableStock: data.availableStock ?? 0,
      reservedStock: 0,
    })
    .returning();

  return result[0];
}
export async function adjustStoreStock(
  storeId: string,
  productId: string,
  quantityChange: number,
) {
  const result = await db
    .update(storeInventory)
    .set({
      availableStock: sql`${storeInventory.availableStock} + ${quantityChange}`,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(storeInventory.storeId, storeId),
        eq(storeInventory.productId, productId),
        sql`${storeInventory.availableStock} + ${quantityChange} >= 0`,
      ),
    )
    .returning();

  return result[0] ?? null;
}
export async function reserveStoreStock(
  storeId: string,
  productId: string,
  quantity: number,
) {
  const result = await db
    .update(storeInventory)
    .set({
      availableStock: sql`${storeInventory.availableStock} - ${quantity}`,
      reservedStock: sql`${storeInventory.reservedStock} + ${quantity}`,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(storeInventory.storeId, storeId),
        eq(storeInventory.productId, productId),
        sql`${storeInventory.availableStock} >= ${quantity}`,
      ),
    )
    .returning();

  return result[0] ?? null;
}
export async function releaseStoreStock(
  storeId: string,
  productId: string,
  quantity: number,
) {
  const result = await db
    .update(storeInventory)
    .set({
      availableStock: sql`${storeInventory.availableStock} + ${quantity}`,
      reservedStock: sql`${storeInventory.reservedStock} - ${quantity}`,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(storeInventory.storeId, storeId),
        eq(storeInventory.productId, productId),
        sql`${storeInventory.reservedStock} >= ${quantity}`,
      ),
    )
    .returning();

  return result[0] ?? null;
}