import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  addStoreInventory,
  updateStoreStock,
  reserveInventory,
  releaseInventory,
} from "../services/inventory.service";

describe("Inventory Service Validation", () => {
  const storeId = "11111111-1111-4111-8111-111111111111";
  const productId = "22222222-2222-4222-8222-222222222222";

  it("should reject negative initial stock", async () => {
    await assert.rejects(
      addStoreInventory({
        storeId,
        productId,
        availableStock: -5,
      }),
      /Available stock must be a non-negative integer/,
    );
  });

  it("should reject decimal initial stock", async () => {
    await assert.rejects(
      addStoreInventory({
        storeId,
        productId,
        availableStock: 2.5,
      }),
      /Available stock must be a non-negative integer/,
    );
  });

  it("should reject zero stock adjustment", async () => {
    await assert.rejects(
      updateStoreStock(storeId, productId, 0),
      /Stock adjustment must be a non-zero integer/,
    );
  });

  it("should reject decimal stock adjustment", async () => {
    await assert.rejects(
      updateStoreStock(storeId, productId, 2.5),
      /Stock adjustment must be a non-zero integer/,
    );
  });

  it("should reject reservation of zero quantity", async () => {
    await assert.rejects(
      reserveInventory(storeId, productId, 0),
      /Quantity must be a positive integer/,
    );
  });

  it("should reject negative reservation quantity", async () => {
    await assert.rejects(
      reserveInventory(storeId, productId, -5),
      /Quantity must be a positive integer/,
    );
  });

  it("should reject decimal reservation quantity", async () => {
    await assert.rejects(
      reserveInventory(storeId, productId, 1.5),
      /Quantity must be a positive integer/,
    );
  });

  it("should reject zero release quantity", async () => {
    await assert.rejects(
      releaseInventory(storeId, productId, 0),
      /Quantity must be a positive integer/,
    );
  });

  it("should reject negative release quantity", async () => {
    await assert.rejects(
      releaseInventory(storeId, productId, -3),
      /Quantity must be a positive integer/,
    );
  });
});
