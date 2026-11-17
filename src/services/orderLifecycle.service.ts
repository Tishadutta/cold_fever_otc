import { pool } from "../db";

type OrderStatus = "confirmed" | "preparing";

const transitions: Record<string, OrderStatus[]> = {
  pending: ["confirmed"],
  confirmed: ["preparing"],
};

export async function transitionOrder(
  orderId: string,
  newStatus: OrderStatus,
  changedBy: string,
  note?: string,
) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const result = await client.query(
      `SELECT id, customer_id, status, payment_status
       FROM orders
       WHERE id = $1
       FOR UPDATE`,
      [orderId],
    );

    if (result.rowCount === 0) {
      throw new Error("Order not found");
    }

    const order = result.rows[0];
    const oldStatus = String(order.status);

    if (!transitions[oldStatus]?.includes(newStatus)) {
      throw new Error(`Invalid order transition: ${oldStatus} to ${newStatus}`);
    }

    if (order.payment_status !== "paid") {
      throw new Error("Order payment has not been captured");
    }

    await client.query(
      `UPDATE orders
       SET status = $1, updated_at = NOW()
       WHERE id = $2`,
      [newStatus, orderId],
    );

    await client.query(
      `INSERT INTO order_status_history
       (order_id, previous_status, new_status, changed_by, note)
       VALUES ($1, $2, $3, $4, $5)`,
      [orderId, oldStatus, newStatus, changedBy, note?.trim() || null],
    );

    await client.query(
      `INSERT INTO notifications
       (user_id, title, message, type, reference_id)
       VALUES ($1, $2, $3, 'order', $4)`,
      [
        order.customer_id,
        "Order status updated",
        `Your order status is now ${newStatus.replaceAll("_", " ")}.`,
        orderId,
      ],
    );

    await client.query("COMMIT");

    return {
      orderId,
      previousStatus: oldStatus,
      currentStatus: newStatus,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function getOrderStatusHistory(
  orderId: string,
  customerId: string,
) {
  const result = await pool.query(
    `SELECT h.id, h.previous_status, h.new_status,
            h.note, h.created_at
     FROM order_status_history h
     JOIN orders o ON o.id = h.order_id
     WHERE h.order_id = $1
       AND o.customer_id = $2
     ORDER BY h.created_at ASC`,
    [orderId, customerId],
  );

  return result.rows;
}

export async function getOrderLifecycle(orderId: string, customerId: string) {
  const result = await pool.query(
    `SELECT id, status, payment_status, created_at
     FROM orders
     WHERE id = $1 AND customer_id = $2`,
    [orderId, customerId],
  );

  if (result.rowCount === 0) {
    throw new Error("Order not found");
  }

  const history = await getOrderStatusHistory(orderId, customerId);

  return {
    order: result.rows[0],
    history,
  };
}
