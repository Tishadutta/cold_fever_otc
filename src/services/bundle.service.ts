import {
  addBundleItemSafely,
  listActiveBundles,
  getBundleWithComponents,
} from "../repositories/bundle.repository";

/**
 * Add a component product to a combo bundle.
 */
export async function addComponentToBundle(data: {
  bundleId: string;
  productId: string;
  quantity: number;
}) {
  if (!Number.isInteger(data.quantity) || data.quantity <= 0) {
    throw new Error("Quantity must be a positive integer");
  }

  if (data.bundleId === data.productId) {
    throw new Error("A product cannot contain itself");
  }

  return addBundleItemSafely(data);
}

/**
 * List active combo bundles.
 */
export async function getActiveBundles() {
  return listActiveBundles();
}

/**
 * Get bundle details and component products.
 */
export async function getBundleDetails(bundleId: string) {
  if (!bundleId) {
    throw new Error("Bundle ID is required");
  }

  const bundle = await getBundleWithComponents(bundleId);

  if (!bundle) {
    throw new Error("Bundle not found");
  }

  return bundle;
}
