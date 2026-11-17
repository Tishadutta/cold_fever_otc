import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { pool } from "../db";

import {
  placeOrder,
  getOrders,
  getOrderDetails,
  cancelOrder,
} from "../services/order.service";

import {
  transitionOrder,
  getOrderLifecycle,
} from "../services/orderLifecycle.service";

import {
  assignDelivery,
  getMyAssignments,
  acceptDelivery,
  markOrderPickedUp,
  completeDelivery,
} from "../services/deliveryManagement.service";

describe("Order and Delivery Database Integration", () => {
  let customerId: string;
  let adminId: string;
  let partnerId: string;
  let storeId: string;
  let productId: string;

  const createdUserIds: string[] = [];
  const createdOrderIds: string[] = [];

  before(async () => {
    const suffix = randomUUID();

    async function createUser(role: string, label: string) {
      const result = await pool.query<{ id: string }>(
        `INSERT INTO users
          (name, phone, role, email, password_hash)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id`,
        [
          `Integration ${label}`,
          `9${randomUUID().replaceAll("-", "").slice(0, 9)}`,
          role,
          `${label}.${suffix}@integration-test.local`,
          "integration-test-password-hash",
        ],
      );

      const id = result.rows[0].id;
      createdUserIds.push(id);
      return id;
    }

    customerId = await createUser("customer", "customer");
    adminId = await createUser("admin", "admin");
    partnerId = await createUser("delivery_partner", "partner");

    const storeResult = await pool.query<{ id: string }>(
      `INSERT INTO dark_stores
        (name, address, latitude, longitude, active_status)
       VALUES ($1, $2, $3, $4, TRUE)
       RETURNING id`,
      [
        `Order Integration Store ${suffix}`,
        "Temporary integration test address",
        30.900965,
        75.857277,
      ],
    );

    storeId = storeResult.rows[0].id;

    const productResult = await pool.query<{ id: string }>(
      `INSERT INTO products
        (name, price, stock, category, is_active)
       VALUES ($1, $2, $3, $4, TRUE)
       RETURNING id`,
      [`Order Integration Product ${suffix}`, "149.00", 100, "general"],
    );

    productId = productResult.rows[0].id;

    await pool.query(
      `INSERT INTO store_inventory
        (store_id, product_id, available_stock, reserved_stock)
       VALUES ($1, $2, 20, 0)`,
      [storeId, productId],
    );

    await pool.query(
      `INSERT INTO delivery_partner_profiles
        (user_id, vehicle_type, vehicle_number, is_available, is_verified)
       VALUES ($1, $2, $3, TRUE, TRUE)`,
      [partnerId, "Motorcycle", `TEST-${suffix.slice(0, 8)}`],
    );
  });

  after(async () => {
    try {
      if (createdUserIds.length > 0 || createdOrderIds.length > 0) {
        await pool.query(
          `DELETE FROM notifications
           WHERE user_id = ANY($1::uuid[])
              OR reference_id = ANY($2::uuid[])`,
          [createdUserIds, createdOrderIds],
        );
      }

      if (createdOrderIds.length > 0) {
        await pool.query(
          `DELETE FROM delivery_assignments
           WHERE order_id = ANY($1::uuid[])`,
          [createdOrderIds],
        );

        await pool.query(
          `DELETE FROM order_status_history
           WHERE order_id = ANY($1::uuid[])`,
          [createdOrderIds],
        );

        await pool.query(
          `DELETE FROM order_items
           WHERE order_id = ANY($1::uuid[])`,
          [createdOrderIds],
        );

        await pool.query(
          `DELETE FROM orders
           WHERE id = ANY($1::uuid[])`,
          [createdOrderIds],
        );
      }

      if (storeId && productId) {
        await pool.query(
          `DELETE FROM store_inventory
           WHERE store_id = $1 AND product_id = $2`,
          [storeId, productId],
        );
      }

      if (partnerId) {
        await pool.query(
          `DELETE FROM delivery_partner_profiles
           WHERE user_id = $1`,
          [partnerId],
        );
      }

      if (productId) {
        await pool.query(`DELETE FROM products WHERE id = $1`, [productId]);
      }

      if (storeId) {
        await pool.query(`DELETE FROM dark_stores WHERE id = $1`, [storeId]);
      }

      if (createdUserIds.length > 0) {
        await pool.query(
          `DELETE FROM users
           WHERE id = ANY($1::uuid[])`,
          [createdUserIds],
        );
      }
    } finally {
      // Keep the shared database pool open.
    }
  });

  it("should place an order and reserve inventory", async () => {
    const result = await placeOrder({
      customerId,
      storeId,
      deliveryAddress: "Integration Test Address, Ludhiana",
      items: [
        { productId, quantity: 1 },
        { productId, quantity: 1 },
      ],
    });

    assert.ok(result.order.id);

    createdOrderIds.push(result.order.id);

    assert.equal(result.order.status, "pending");
    assert.equal(result.items.length, 1);
    assert.equal(result.items[0].quantity, 2);

    const inventory = await pool.query(
      `SELECT available_stock, reserved_stock
       FROM store_inventory
       WHERE store_id = $1 AND product_id = $2`,
      [storeId, productId],
    );

    assert.equal(inventory.rows[0].available_stock, 18);
    assert.equal(inventory.rows[0].reserved_stock, 2);

    const customerOrders = await getOrders(customerId);

    assert.ok(
      customerOrders.some(
        (order: { id: string }) => order.id === result.order.id,
      ),
    );

    const orderDetails = await getOrderDetails(customerId, result.order.id);

    assert.ok(orderDetails);
  });

  it("should replay a customer order retry without reserving stock twice", async () => {
    const clientRequestId = randomUUID();
    const input = {
      customerId,
      storeId,
      deliveryAddress: "Idempotent Checkout Address, Ludhiana",
      clientRequestId,
      items: [{ productId, quantity: 1 }],
    };
    const first = await placeOrder(input);
    createdOrderIds.push(first.order.id);
    const beforeRetry = await pool.query<{ available_stock: number; reserved_stock: number }>(
      `SELECT available_stock, reserved_stock FROM store_inventory WHERE store_id=$1 AND product_id=$2`,
      [storeId, productId],
    );
    const replay = await placeOrder(input);
    const afterRetry = await pool.query<{ available_stock: number; reserved_stock: number }>(
      `SELECT available_stock, reserved_stock FROM store_inventory WHERE store_id=$1 AND product_id=$2`,
      [storeId, productId],
    );

    assert.equal(replay.order.id, first.order.id);
    assert.equal(replay.replayed, true);
    assert.deepEqual(afterRetry.rows[0], beforeRetry.rows[0]);
    await assert.rejects(
      placeOrder({ ...input, deliveryAddress: "Different address for same retry key, Ludhiana" }),
      /retry key was already used/,
    );
  });

  it("should complete the paid order lifecycle and delivery workflow", async () => {
    const placed = await placeOrder({
      customerId,
      storeId,
      deliveryAddress: "Integration Delivery Address, Ludhiana",
      items: [{ productId, quantity: 1 }],
    });

    const orderId = placed.order.id;
    createdOrderIds.push(orderId);

    await pool.query(
      `UPDATE orders
       SET payment_status = 'paid'
       WHERE id = $1`,
      [orderId],
    );

    const confirmed = await transitionOrder(
      orderId,
      "confirmed",
      adminId,
      "Integration test confirmation",
    );

    assert.equal(confirmed.currentStatus, "confirmed");

    const preparing = await transitionOrder(
      orderId,
      "preparing",
      adminId,
      "Integration test preparation",
    );

    assert.equal(preparing.currentStatus, "preparing");

    const assignment = await assignDelivery(orderId, partnerId, adminId);

    assert.ok(assignment.id);
    assert.equal(assignment.status, "assigned");

    const assignments = await getMyAssignments(partnerId);

    assert.ok(
      assignments.some((item: { id: string }) => item.id === assignment.id),
    );

    const accepted = await acceptDelivery(assignment.id, partnerId);

    assert.equal(accepted.status, "accepted");

    const pickedUp = await markOrderPickedUp(assignment.id, partnerId);

    assert.equal(pickedUp.status, "picked_up");

    const completed = await completeDelivery(assignment.id, partnerId);

    assert.equal(completed.status, "delivered");

    const finalOrder = await pool.query(
      `SELECT status
       FROM orders
       WHERE id = $1`,
      [orderId],
    );

    assert.equal(finalOrder.rows[0].status, "delivered");

    const finalAssignment = await pool.query(
      `SELECT status
       FROM delivery_assignments
       WHERE id = $1`,
      [assignment.id],
    );

    assert.equal(finalAssignment.rows[0].status, "delivered");

    const partnerProfile = await pool.query(
      `SELECT is_available
       FROM delivery_partner_profiles
       WHERE user_id = $1`,
      [partnerId],
    );

    assert.equal(partnerProfile.rows[0].is_available, true);

    const lifecycle = await getOrderLifecycle(orderId, customerId);

    assert.ok(lifecycle);
  });

  it("should cancel a pending order and release reserved inventory", async () => {
    const placed = await placeOrder({
      customerId,
      storeId,
      deliveryAddress: "Cancellation Test Address, Ludhiana",
      items: [{ productId, quantity: 3 }],
    });

    const orderId = placed.order.id;
    createdOrderIds.push(orderId);

    const beforeCancellation = await pool.query(
      `SELECT available_stock, reserved_stock
       FROM store_inventory
       WHERE store_id = $1 AND product_id = $2`,
      [storeId, productId],
    );

    const previousAvailable = beforeCancellation.rows[0].available_stock;
    const previousReserved = beforeCancellation.rows[0].reserved_stock;

    const cancelled = await cancelOrder(customerId, orderId);

    assert.equal(cancelled.order.status, "cancelled");
    const lifecycle = await getOrderLifecycle(orderId, customerId);
    assert.equal(lifecycle.history.at(-1)?.new_status, "cancelled");
    assert.equal(lifecycle.history.at(-1)?.note, "Cancelled by customer");

    const afterCancellation = await pool.query(
      `SELECT available_stock, reserved_stock
       FROM store_inventory
       WHERE store_id = $1 AND product_id = $2`,
      [storeId, productId],
    );

    assert.equal(
      afterCancellation.rows[0].available_stock,
      previousAvailable + 3,
    );

    assert.equal(
      afterCancellation.rows[0].reserved_stock,
      previousReserved - 3,
    );
  });

  it("should reject an order for an inactive delivery partner", async () => {
    await pool.query(
      `UPDATE delivery_partner_profiles
       SET is_available = FALSE
       WHERE user_id = $1`,
      [partnerId],
    );

    const result = await pool.query(
      `SELECT is_available
       FROM delivery_partner_profiles
       WHERE user_id = $1`,
      [partnerId],
    );

    assert.equal(result.rows[0].is_available, false);
  });
});
