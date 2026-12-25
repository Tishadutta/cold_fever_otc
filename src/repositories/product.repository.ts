import { db } from "../db";
import {
  products
} from "../db/schema";
import { and, eq } from "drizzle-orm";
/**
 * Fetch all active products from the database.
 */
export async function getActiveProducts() {
  return db
    .select()
    .from(products)
    .where(
      and(
        eq(products.isActive, true),
        eq(products.approvalStatus, "published"),
      ),
    );
}

/**
 * Fetch one active product by its ID.
 */
export async function getActiveProductById(id: string) {
  const result = await db
    .select()
    .from(products)
    .where(
      and(
        eq(products.id, id),
        eq(products.isActive, true),
        eq(products.approvalStatus, "published"),
      ),
    );

  return result[0] ?? null;
}

export async function createProduct(data: {
  name: string;
  description?: string;
  price: string;
  stock: number;
  category?: "cold" | "fever" | "combo" | "general";
}) {
  const result = await db
    .insert(products)
    .values({
      name: data.name,
      description: data.description,
      price: data.price,
      stock: data.stock,
      category: data.category ?? "general",
      approvalStatus: "published",
      isActive: true,
    })
    .returning();

  return result[0];
}
export async function updateProduct(
  id: string,
  data: {
    name?: string;
    description?: string;
    price?: string;
    stock?: number;
    category?: "cold" | "fever" | "combo" | "general";
  },
) {
  const result = await db
    .update(products)
    .set(data)
    .where(and(eq(products.id, id), eq(products.isActive, true)))
    .returning();

  return result[0] ?? null;
}

export async function deactivateProduct(id: string) {
  const result = await db
    .update(products)
    .set({ isActive: false })
    .where(and(eq(products.id, id), eq(products.isActive, true)))
    .returning();

  return result[0] ?? null;
}
