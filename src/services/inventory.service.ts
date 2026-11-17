import {
  createStoreInventory,
  getStoreInventory,
  getStoreProductInventory,
  adjustStoreStock,
  reserveStoreStock,
  releaseStoreStock,
} from "../repositories/inventory.repository";

interface CreateInventoryInput {
  storeId: string;
  productId: string;
  availableStock?: number;
}

export async function addStoreInventory(data: CreateInventoryInput) {
  if (!Number.isInteger(data.availableStock ?? 0) || (data.availableStock ?? 0) < 0) {
    throw new Error("Available stock must be a non-negative integer");
  }

  const existingInventory = await getStoreProductInventory(
    data.storeId,
    data.productId,
  );

  if (existingInventory) {
    throw new Error("Inventory record already exists for this store and product");
  }

  return createStoreInventory(data);
}

export async function listStoreInventory(storeId: string) {
  if (!storeId) {
    throw new Error("Store ID is required");
  }

  return getStoreInventory(storeId);
}
function validateQuantity(quantity: number) {
  if (!Number.isInteger(quantity) || quantity <= 0) {
    throw new Error("Quantity must be a positive integer");
  }
}

export async function updateStoreStock(
  storeId: string,
  productId: string,
  quantityChange: number,
) {
  if (!storeId || !productId) {
    throw new Error("Store ID and product ID are required");
  }

  if (!Number.isInteger(quantityChange) || quantityChange === 0) {
    throw new Error("Stock adjustment must be a non-zero integer");
  }

  const result = await adjustStoreStock(
    storeId,
    productId,
    quantityChange,
  );

  if (!result) {
    throw new Error("Inventory not found or insufficient stock");
  }

  return result;
}

export async function reserveInventory(
  storeId: string,
  productId: string,
  quantity: number,
) {
  validateQuantity(quantity);

  const result = await reserveStoreStock(storeId, productId, quantity);

  if (!result) {
    throw new Error("Inventory not found or insufficient available stock");
  }

  return result;
}

export async function releaseInventory(
  storeId: string,
  productId: string,
  quantity: number,
) {
  validateQuantity(quantity);

  const result = await releaseStoreStock(storeId, productId, quantity);

  if (!result) {
    throw new Error("Inventory not found or insufficient reserved stock");
  }

  return result;
}