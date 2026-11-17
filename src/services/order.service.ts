// import { createOrderTransaction } from "../repositories/order.repository";

import {
  createOrderTransaction,
  getCustomerOrders,
  getCustomerOrderById,
  cancelCustomerOrder,
} from "../repositories/order.repository";
import { createHash } from "node:crypto";

import { createNotification } from "./notification.service";

interface CreateOrderData {
  customerId: string;
  storeId: string;
  deliveryAddress: string;
  latitude?: number;
  longitude?: number;
  clientRequestId?: string;
  items: {
    productId: string;
    quantity: number;
    expectedUnitPrice?: string;
  }[];
}

/**
 * Notifications must never turn a successful order operation
 * into a failed API response.
 */
async function sendOrderNotification(
  userId: string,
  title: string,
  message: string,
  orderId: string,
) {
  try {
    await createNotification({
      userId,
      title,
      message,
      type: "order",
      referenceId: orderId,
    });
  } catch (error) {
    console.error("Order notification could not be created:", error);
  }
}

export async function placeOrder(data: CreateOrderData) {
  if (!data.customerId) {
    throw new Error("Customer authentication is required");
  }

  if (!data.storeId) {
    throw new Error("Store ID is required");
  }

  if (!data.deliveryAddress || data.deliveryAddress.trim().length < 10) {
    throw new Error("Please provide a valid delivery address");
  }

  if ((data.latitude === undefined) !== (data.longitude === undefined)) {
    throw new Error("Both delivery coordinates are required");
  }
  if (data.latitude !== undefined && data.longitude !== undefined) {
    if (!Number.isFinite(data.latitude) || data.latitude < -90 || data.latitude > 90
      || !Number.isFinite(data.longitude) || data.longitude < -180 || data.longitude > 180) {
      throw new Error("Valid delivery coordinates are required");
    }
  }

  if (data.deliveryAddress.length > 500) {
    throw new Error("Delivery address is too long");
  }

  if (!Array.isArray(data.items) || data.items.length === 0) {
    throw new Error("At least one product is required");
  }

  if (data.items.length > 20) {
    throw new Error("Maximum 20 different products allowed per order");
  }

  const mergedItems = new Map<string, { quantity: number; expectedUnitPrice?: string }>();

  for (const item of data.items) {
    if (!item.productId || typeof item.productId !== "string") {
      throw new Error("A valid product ID is required");
    }

    if (
      !Number.isSafeInteger(item.quantity) ||
      item.quantity <= 0 ||
      item.quantity > 100
    ) {
      throw new Error("Quantity must be an integer between 1 and 100");
    }

    const previous = mergedItems.get(item.productId);
    const newQuantity = (previous?.quantity ?? 0) + item.quantity;

    if (newQuantity > 100) {
      throw new Error("Maximum quantity per product is 100");
    }

    if (previous && previous.expectedUnitPrice !== item.expectedUnitPrice) {
      throw new Error("Conflicting expected prices for the same product");
    }
    mergedItems.set(item.productId, { quantity: newQuantity, expectedUnitPrice: item.expectedUnitPrice });
  }

  const normalizedItems = Array.from(mergedItems, ([productId, item]) => ({
    productId,
    quantity: item.quantity,
    ...(item.expectedUnitPrice !== undefined ? { expectedUnitPrice: item.expectedUnitPrice } : {}),
  }));

  const requestFingerprint = createHash("sha256").update(JSON.stringify({
    storeId: data.storeId,
    deliveryAddress: data.deliveryAddress.trim(),
    items: [...normalizedItems].sort((a, b) => a.productId.localeCompare(b.productId)),
    latitude: data.latitude ?? null,
    longitude: data.longitude ?? null,
  })).digest("hex");

  const result = await createOrderTransaction({
    customerId: data.customerId,
    storeId: data.storeId,
    deliveryAddress: data.deliveryAddress.trim(),
    latitude: data.latitude,
    longitude: data.longitude,
    items: normalizedItems,
    clientRequestId: data.clientRequestId,
    requestFingerprint,
  });

  if (!result.replayed) {
    // Notify only after the order transaction has committed.
    await sendOrderNotification(
      data.customerId,
      "Order placed successfully",
      "Your Cold Fever OTC order has been placed successfully.",
      result.order.id,
    );
  }

  return result;
}

export async function getOrders(customerId: string) {
  if (!customerId) {
    throw new Error("Customer authentication is required");
  }

  return getCustomerOrders(customerId);
}

export async function getOrderDetails(customerId: string, orderId: string) {
  if (!customerId) {
    throw new Error("Customer authentication is required");
  }

  if (!orderId) {
    throw new Error("Order ID is required");
  }

  const result = await getCustomerOrderById(customerId, orderId);

  if (!result) {
    throw new Error("Order not found");
  }

  return result;
}

export async function cancelOrder(customerId: string, orderId: string) {
  if (!customerId) {
    throw new Error("Customer authentication is required");
  }

  if (!orderId) {
    throw new Error("Order ID is required");
  }

  const result = await cancelCustomerOrder(customerId, orderId);

  // Notify only after cancellation and inventory release succeed.
  await sendOrderNotification(
    customerId,
    "Order cancelled",
    "Your order has been cancelled successfully.",
    orderId,
  );

  return result;
}
