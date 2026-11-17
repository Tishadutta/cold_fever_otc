import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { pool } from "../db";
import { addComponentToBundle } from "../services/bundle.service";

describe("Bundle Database Integration", () => {
  let bundleId: string;
  let nestedBundleId: string;
  let componentId: string;
  let inactiveProductId: string;
  let inactiveBundleId: string;
  let regularProductId: string;
  let concurrentBundleA: string;
  let concurrentBundleB: string;

  const createdProductIds: string[] = [];

  async function createProduct(data: {
    name: string;
    category: "cold" | "fever" | "combo" | "general";
    isActive?: boolean;
  }): Promise<string> {
    const result = await pool.query<{ id: string }>(
      `INSERT INTO products (name, price, stock, category, is_active)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id`,
      [data.name, "99.00", 100, data.category, data.isActive ?? true],
    );

    const id = result.rows[0].id;
    createdProductIds.push(id);
    return id;
  }

  before(async () => {
    const suffix = randomUUID();

    bundleId = await createProduct({
      name: `Integration Bundle ${suffix}`,
      category: "combo",
    });

    nestedBundleId = await createProduct({
      name: `Integration Nested Bundle ${suffix}`,
      category: "combo",
    });

    componentId = await createProduct({
      name: `Integration Component ${suffix}`,
      category: "general",
    });

    inactiveProductId = await createProduct({
      name: `Integration Inactive Product ${suffix}`,
      category: "general",
      isActive: false,
    });

    inactiveBundleId = await createProduct({
      name: `Integration Inactive Bundle ${suffix}`,
      category: "combo",
      isActive: false,
    });

    regularProductId = await createProduct({
      name: `Integration Regular Product ${suffix}`,
      category: "general",
    });

    // Independent combo products for the concurrency test.
    concurrentBundleA = await createProduct({
      name: `Concurrent Bundle A ${suffix}`,
      category: "combo",
    });

    concurrentBundleB = await createProduct({
      name: `Concurrent Bundle B ${suffix}`,
      category: "combo",
    });
  });

  after(async () => {
    if (createdProductIds.length === 0) return;

    try {
      await pool.query(
        `DELETE FROM product_bundle_items
         WHERE bundle_id = ANY($1::uuid[])
            OR product_id = ANY($1::uuid[])`,
        [createdProductIds],
      );

      await pool.query(
        `DELETE FROM products
         WHERE id = ANY($1::uuid[])`,
        [createdProductIds],
      );
    } finally {
      // Do not close the shared database pool here.
    }
  });

  it("should add a valid component to a combo bundle", async () => {
    const result = await addComponentToBundle({
      bundleId,
      productId: componentId,
      quantity: 2,
    });

    assert.ok(result.id);
    assert.equal(result.bundleId, bundleId);
    assert.equal(result.productId, componentId);
    assert.equal(result.quantity, 2);
  });

  it("should reject duplicate bundle components", async () => {
    await assert.rejects(
      addComponentToBundle({
        bundleId,
        productId: componentId,
        quantity: 1,
      }),
    );
  });

  it("should reject a product containing itself", async () => {
    await assert.rejects(
      addComponentToBundle({
        bundleId,
        productId: bundleId,
        quantity: 1,
      }),
      /A product cannot contain itself/,
    );
  });

  it("should reject an inactive component product", async () => {
    await assert.rejects(
      addComponentToBundle({
        bundleId,
        productId: inactiveProductId,
        quantity: 1,
      }),
      /Invalid or inactive component product/,
    );
  });

  it("should reject an inactive bundle product", async () => {
    await assert.rejects(
      addComponentToBundle({
        bundleId: inactiveBundleId,
        productId: componentId,
        quantity: 1,
      }),
      /Invalid or inactive bundle product/,
    );
  });

  it("should reject a non-combo product as a bundle", async () => {
    await assert.rejects(
      addComponentToBundle({
        bundleId: regularProductId,
        productId: componentId,
        quantity: 1,
      }),
      /Invalid or inactive bundle product/,
    );
  });

  it("should reject circular bundle relationships", async () => {
    await addComponentToBundle({
      bundleId,
      productId: nestedBundleId,
      quantity: 1,
    });

    await assert.rejects(
      addComponentToBundle({
        bundleId: nestedBundleId,
        productId: bundleId,
        quantity: 1,
      }),
      /Circular bundle relationship detected/,
    );
  });

  it("should reject zero component quantity", async () => {
    await assert.rejects(
      addComponentToBundle({
        bundleId,
        productId: componentId,
        quantity: 0,
      }),
      /Quantity must be a positive integer/,
    );
  });

  it("should reject decimal component quantity", async () => {
    await assert.rejects(
      addComponentToBundle({
        bundleId,
        productId: componentId,
        quantity: 1.5,
      }),
      /Quantity must be a positive integer/,
    );
  });

  it("should prevent circular relationships during concurrent requests", async () => {
    const results = await Promise.allSettled([
      addComponentToBundle({
        bundleId: concurrentBundleA,
        productId: concurrentBundleB,
        quantity: 1,
      }),
      addComponentToBundle({
        bundleId: concurrentBundleB,
        productId: concurrentBundleA,
        quantity: 1,
      }),
    ]);

    const fulfilled = results.filter((result) => result.status === "fulfilled");

    const rejected = results.filter((result) => result.status === "rejected");

    // Exactly one relationship must be inserted.
    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);

    // The other request must be rejected because it would create a cycle.
    const rejectionReason = rejected[0].reason;

    assert.ok(rejectionReason instanceof Error);
    assert.match(
      rejectionReason.message,
      /Circular bundle relationship detected/,
    );

    // Verify the database contains exactly one relationship between these products.
    const relationships = await pool.query(
      `SELECT bundle_id, product_id
       FROM product_bundle_items
       WHERE (
         bundle_id = $1 AND product_id = $2
       ) OR (
         bundle_id = $2 AND product_id = $1
       )`,
      [concurrentBundleA, concurrentBundleB],
    );

    assert.equal(relationships.rows.length, 1);
  });
});
