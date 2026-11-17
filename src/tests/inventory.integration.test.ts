import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { pool } from "../db";

import {
  addStoreInventory,
  listStoreInventory,
  updateStoreStock,
  reserveInventory,
  releaseInventory,
} from "../services/inventory.service";

describe("Inventory Database Integration", () => {
  let storeId: string | undefined;
  let productId: string | undefined;

  before(async () => {
    const suffix = randomUUID();

    const storeResult = await pool.query<{ id: string }>(
      `INSERT INTO dark_stores
        (name, address, latitude, longitude)
       VALUES ($1, $2, $3, $4)
       RETURNING id`,
      [
        `Integration Test Store ${suffix}`,
        "Temporary automated test address",
        30.900965,
        75.857277,
      ],
    );

    storeId = storeResult.rows[0].id;

    const productResult = await pool.query<{ id: string }>(
      `INSERT INTO products
        (name, price, stock, category)
       VALUES ($1, $2, $3, $4)
       RETURNING id`,
      [`Integration Test Product ${suffix}`, "199.00", 100, "general"],
    );

    productId = productResult.rows[0].id;

    await pool.query(
      `INSERT INTO store_inventory
        (store_id, product_id, available_stock, reserved_stock)
       VALUES ($1, $2, $3, $4)`,
      [storeId, productId, 10, 0],
    );
  });

  after(async () => {
    try {
      if (storeId && productId) {
        await pool.query(
          `DELETE FROM store_inventory
           WHERE store_id = $1 AND product_id = $2`,
          [storeId, productId],
        );
      }

      if (productId) {
        await pool.query("DELETE FROM products WHERE id = $1", [productId]);
      }

      if (storeId) {
        await pool.query("DELETE FROM dark_stores WHERE id = $1", [storeId]);
      }
    } finally {
     
    }
  });

  it("should retrieve the temporary inventory record", async () => {
    const inventory = await listStoreInventory(storeId!);

    assert.equal(inventory.length, 1);
    assert.equal(inventory[0].availableStock, 10);
    assert.equal(inventory[0].reservedStock, 0);
  });

  it("should increase available stock", async () => {
    const inventory = await updateStoreStock(storeId!, productId!, 5);

    assert.equal(inventory.availableStock, 15);
    assert.equal(inventory.reservedStock, 0);
  });

  it("should decrease available stock", async () => {
    const inventory = await updateStoreStock(storeId!, productId!, -3);

    assert.equal(inventory.availableStock, 12);
  });

  it("should reject an adjustment that causes negative stock", async () => {
    await assert.rejects(
      updateStoreStock(storeId!, productId!, -20),
      /Inventory not found or insufficient stock/,
    );
  });

  it("should reserve available stock", async () => {
    const inventory = await reserveInventory(storeId!, productId!, 4);

    assert.equal(inventory.availableStock, 8);
    assert.equal(inventory.reservedStock, 4);
  });

  it("should reject a reservation exceeding available stock", async () => {
    await assert.rejects(
      reserveInventory(storeId!, productId!, 9),
      /Inventory not found or insufficient available stock/,
    );
  });

  it("should release reserved stock", async () => {
    const inventory = await releaseInventory(storeId!, productId!, 2);

    assert.equal(inventory.availableStock, 10);
    assert.equal(inventory.reservedStock, 2);
  });

  it("should reject a release exceeding reserved stock", async () => {
    await assert.rejects(
      releaseInventory(storeId!, productId!, 3),
      /Inventory not found or insufficient reserved stock/,
    );
  });

  it("should reject duplicate store-product inventory records", async () => {
    await assert.rejects(
      addStoreInventory({
        storeId: storeId!,
        productId: productId!,
        availableStock: 5,
      }),
      /Inventory record already exists/,
    );
  });
});
