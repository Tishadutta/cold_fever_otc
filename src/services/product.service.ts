

import {
  getActiveProducts,
  getActiveProductById,
  createProduct,
  updateProduct,
  deactivateProduct as deactivateProductRecord,
} from "../repositories/product.repository";

/**
 * Retrieves active products.
 */
export async function listActiveProducts() {
  return getActiveProducts();
}

/**
 * Retrieves one active product by ID.
 */
export async function findActiveProductById(id: string) {
  return getActiveProductById(id);
}

/**
 * Creates a new product.
 */
export async function addProduct(data: {
  name: string;
  description?: string;
  price: string;
  stock: number;
  category?: "cold" | "fever" | "combo" | "general";
}) {
  return createProduct(data);
}

/**
 * Updates an existing active product.
 */
export async function editProduct(
  id: string,
  data: {
    name?: string;
    description?: string;
    price?: string;
    stock?: number;
    category?: "cold" | "fever" | "combo" | "general";
  },
) {
  if (data.name !== undefined) {
    data.name = data.name.trim();
  }

  return updateProduct(id, data);
}

export async function deactivateProduct(id: string) {
  return deactivateProductRecord(id);
}
