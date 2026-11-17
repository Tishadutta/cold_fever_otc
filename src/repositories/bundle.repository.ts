import { db } from "../db";
import { products, productBundleItems } from "../db/schema";
import { and, eq, sql } from "drizzle-orm";

/**
 * A shared lock for all bundle-relationship modifications.
 * The transaction-level lock is automatically released on commit/rollback.
 */
const BUNDLE_GRAPH_LOCK_ID = 781234567890123n;

/**
 * Find an active product.
 */
export async function getActiveProductForBundle(id: string) {
  const result = await db
    .select()
    .from(products)
    .where(and(eq(products.id, id), eq(products.isActive, true), eq(products.approvalStatus, "published")));

  return result[0] ?? null;
}

/**
 * Add a component product to a bundle.
 */
export async function addBundleItem(data: {
  bundleId: string;
  productId: string;
  quantity: number;
}) {
  const result = await db
    .insert(productBundleItems)
    .values({
      bundleId: data.bundleId,
      productId: data.productId,
      quantity: data.quantity,
    })
    .returning();

  return result[0];
}

/**
 * Get all component product IDs belonging to a bundle.
 */
export async function getBundleComponentIds(bundleId: string) {
  const result = await db
    .select({
      productId: productBundleItems.productId,
    })
    .from(productBundleItems)
    .where(eq(productBundleItems.bundleId, bundleId));

  return result.map((item) => item.productId);
}

/**
 * Add a bundle component safely.
 *
 * The advisory transaction lock serializes all graph modifications.
 * The cycle check and insert happen inside the same transaction.
 */
export async function addBundleItemSafely(data: {
  bundleId: string;
  productId: string;
  quantity: number;
}) {
  return db.transaction(async (tx) => {
    // Prevent concurrent bundle graph modifications.
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(${BUNDLE_GRAPH_LOCK_ID})`,
    );

    // Verify the parent bundle is active and has combo category.
    const bundleResult = await tx
      .select()
      .from(products)
      .where(and(eq(products.id, data.bundleId), eq(products.isActive, true), eq(products.approvalStatus, "published")));

    const bundle = bundleResult[0];

    if (!bundle || bundle.category !== "combo") {
      throw new Error("Invalid or inactive bundle product");
    }

    // Verify the component is active.
    const componentResult = await tx
      .select()
      .from(products)
      .where(and(eq(products.id, data.productId), eq(products.isActive, true), eq(products.approvalStatus, "published")));

    const component = componentResult[0];

    if (!component) {
      throw new Error("Invalid or inactive component product");
    }

    if (data.bundleId === data.productId) {
      throw new Error("A product cannot contain itself");
    }

    // Traverse the graph while holding the advisory lock.
    const visited = new Set<string>();
    const stack = [data.productId];

    while (stack.length > 0) {
      const currentId = stack.pop()!;

      if (currentId === data.bundleId) {
        throw new Error("Circular bundle relationship detected");
      }

      if (visited.has(currentId)) {
        continue;
      }

      visited.add(currentId);

      const children = await tx
        .select({
          productId: productBundleItems.productId,
        })
        .from(productBundleItems)
        .where(eq(productBundleItems.bundleId, currentId));

      for (const child of children) {
        stack.push(child.productId);
      }
    }

    // Insert only after the cycle check succeeds.
    const result = await tx
      .insert(productBundleItems)
      .values({
        bundleId: data.bundleId,
        productId: data.productId,
        quantity: data.quantity,
      })
      .returning();

    return result[0];
  });
}

/**
 * List all active combo bundles.
 */
export async function listActiveBundles() {
  return db
    .select()
    .from(products)
    .where(and(eq(products.category, "combo"), eq(products.isActive, true), eq(products.approvalStatus, "published")));
}

/**
 * Get one active bundle with its active component products.
 */
export async function getBundleWithComponents(bundleId: string) {
  const bundleResult = await db
    .select()
    .from(products)
    .where(
      and(
        eq(products.id, bundleId),
        eq(products.category, "combo"),
        eq(products.isActive, true),
        eq(products.approvalStatus, "published"),
      ),
    );

  const bundle = bundleResult[0];

  if (!bundle) {
    return null;
  }

  const components = await db
    .select({
      bundleItemId: productBundleItems.id,
      quantity: productBundleItems.quantity,
      productId: products.id,
      name: products.name,
      description: products.description,
      price: products.price,
      stock: products.stock,
      category: products.category,
    })
    .from(productBundleItems)
    .innerJoin(products, eq(productBundleItems.productId, products.id))
    .where(
      and(
        eq(productBundleItems.bundleId, bundleId),
        eq(products.isActive, true),
        eq(products.approvalStatus, "published"),
      ),
    );

  return {
    ...bundle,
    components,
  };
}
