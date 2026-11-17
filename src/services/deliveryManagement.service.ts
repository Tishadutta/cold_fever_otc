import { pool } from "../db";

type AssignmentStatus =
  | "assigned"
  | "accepted"
  | "rejected"
  | "picked_up"
  | "delivered"
  | "cancelled";

export async function assignDelivery(
  orderId: string,
  partnerUserId: string,
  adminId: string,
) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const order = await client.query(
      `SELECT id, customer_id, status, payment_status
       FROM orders
       WHERE id = $1
       FOR UPDATE`,
      [orderId],
    );

    if (order.rowCount === 0) {
      throw new Error("Order not found");
    }

    if (order.rows[0].status !== "preparing") {
      throw new Error("Only orders being prepared can be assigned");
    }

    if (order.rows[0].payment_status !== "paid") {
      throw new Error("Order payment has not been captured");
    }

    const existingAssignment = await client.query(
      `SELECT id FROM delivery_assignments WHERE order_id=$1 AND status IN ('assigned','accepted','picked_up') FOR UPDATE`,
      [orderId],
    );
    if (existingAssignment.rowCount) throw new Error("Order already has an active delivery assignment");

    const partner = await client.query(
      `SELECT user_id, is_available, is_verified
       FROM delivery_partner_profiles
       WHERE user_id = $1
       FOR UPDATE`,
      [partnerUserId],
    );

    if (partner.rowCount === 0) {
      throw new Error("Delivery partner profile not found");
    }

    if (!partner.rows[0].is_verified) {
      throw new Error("Delivery partner is not verified");
    }

    if (!partner.rows[0].is_available) {
      throw new Error("Delivery partner is not available");
    }

    const assignment = await client.query(
      `INSERT INTO delivery_assignments
       (order_id, delivery_partner_user_id, assigned_by, status)
       VALUES ($1, $2, $3, 'assigned')
       RETURNING *`,
      [orderId, partnerUserId, adminId],
    );

    await client.query(
      `UPDATE delivery_partner_profiles
       SET is_available = FALSE, updated_at = NOW()
       WHERE user_id = $1`,
      [partnerUserId],
    );

    await client.query(
      `INSERT INTO notifications
       (user_id, title, message, type, reference_id)
       VALUES
       ($1, 'Delivery assigned', 'A delivery partner has been assigned to your order.', 'delivery', $2),
       ($3, 'New delivery assignment', 'You have received a new delivery assignment.', 'delivery', $2)`,
      [order.rows[0].customer_id, orderId, partnerUserId],
    );

    await client.query("COMMIT");

    return assignment.rows[0];
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function getMyAssignments(partnerUserId: string) {
  const result = await pool.query(
    `SELECT da.*, o.status AS order_status,
            o.delivery_address, o.payment_status
     FROM delivery_assignments da
     JOIN orders o ON o.id = da.order_id
     WHERE da.delivery_partner_user_id = $1
     ORDER BY da.assigned_at DESC`,
    [partnerUserId],
  );

  return result.rows;
}

async function updateAssignment(
  assignmentId: string,
  partnerUserId: string,
  nextStatus: AssignmentStatus,
  allowedStatuses: AssignmentStatus[],
  extra?: { rejectionReason?: string },
) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const assignmentResult = await client.query(
      `SELECT da.*, o.customer_id, o.status AS order_status
       FROM delivery_assignments da
       JOIN orders o ON o.id = da.order_id
       WHERE da.id = $1
         AND da.delivery_partner_user_id = $2
       FOR UPDATE OF da`,
      [assignmentId, partnerUserId],
    );

    if (assignmentResult.rowCount === 0) {
      throw new Error("Assignment not found");
    }

    const assignment = assignmentResult.rows[0];

    if (!allowedStatuses.includes(assignment.status)) {
      throw new Error("Invalid delivery assignment status transition");
    }

    if (nextStatus === "picked_up" || nextStatus === "delivered") {
      const orderResult = await client.query(
        `SELECT id, status
         FROM orders
         WHERE id = $1
         FOR UPDATE`,
        [assignment.order_id],
      );

      if (orderResult.rowCount === 0) {
        throw new Error("Associated order not found");
      }

      const expectedOrderStatus =
        nextStatus === "picked_up" ? "preparing" : "out_for_delivery";

      const newOrderStatus =
        nextStatus === "picked_up" ? "out_for_delivery" : "delivered";

      if (orderResult.rows[0].status !== expectedOrderStatus) {
        throw new Error(
          `Order must be ${expectedOrderStatus} before it can be ${newOrderStatus}`,
        );
      }

      await client.query(
        `UPDATE orders
         SET status = $1, updated_at = NOW()
         WHERE id = $2`,
        [newOrderStatus, assignment.order_id],
      );

      await client.query(
        `INSERT INTO order_status_history
         (order_id, previous_status, new_status, changed_by, note)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          assignment.order_id,
          expectedOrderStatus,
          newOrderStatus,
          partnerUserId,
          nextStatus === "picked_up"
            ? "Order picked up by delivery partner"
            : "Order successfully delivered",
        ],
      );
    }

    const updated = await client.query(
      `UPDATE delivery_assignments
        SET status = $1::varchar,
              rejection_reason = CASE
                  WHEN $1::varchar = 'rejected' THEN $2::text
                   ELSE rejection_reason
           END,
           accepted_at = CASE
             WHEN $1 = 'accepted' THEN NOW()
             ELSE accepted_at
           END,
           picked_up_at = CASE
             WHEN $1 = 'picked_up' THEN NOW()
             ELSE picked_up_at
           END,
           delivered_at = CASE
             WHEN $1 = 'delivered' THEN NOW()
             ELSE delivered_at
           END,
           updated_at = NOW()
       WHERE id = $3
       RETURNING *`,
      [nextStatus, extra?.rejectionReason ?? null, assignmentId],
    );

    if (nextStatus === "rejected" || nextStatus === "delivered") {
      await client.query(
        `UPDATE delivery_partner_profiles
         SET is_available = TRUE, updated_at = NOW()
         WHERE user_id = $1`,
        [partnerUserId],
      );
    }

    if (
      nextStatus === "picked_up" ||
      nextStatus === "delivered" ||
      nextStatus === "rejected"
    ) {
      const message =
        nextStatus === "picked_up"
          ? "Your order has been picked up and is on its way."
          : nextStatus === "delivered"
            ? "Your order has been successfully delivered."
            : "Your delivery assignment is being reassigned.";

      await client.query(
        `INSERT INTO notifications
         (user_id, title, message, type, reference_id)
         VALUES ($1, $2, $3, 'delivery', $4)`,
        [
          assignment.customer_id,
          "Delivery update",
          message,
          assignment.order_id,
        ],
      );
    }

    await client.query("COMMIT");

    return updated.rows[0];
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export function acceptDelivery(assignmentId: string, partnerUserId: string) {
  return updateAssignment(assignmentId, partnerUserId, "accepted", [
    "assigned",
  ]);
}

export function rejectDelivery(
  assignmentId: string,
  partnerUserId: string,
  reason: string,
) {
  const cleanReason = reason.trim();

  if (!cleanReason || cleanReason.length > 500) {
    throw new Error("Rejection reason must be between 1 and 500 characters");
  }

  return updateAssignment(
    assignmentId,
    partnerUserId,
    "rejected",
    ["assigned"],
    { rejectionReason: cleanReason },
  );
}

export function markOrderPickedUp(assignmentId: string, partnerUserId: string) {
  return updateAssignment(assignmentId, partnerUserId, "picked_up", [
    "accepted",
  ]);
}

export function completeDelivery(assignmentId: string, partnerUserId: string) {
  return updateAssignment(assignmentId, partnerUserId, "delivered", [
    "picked_up",
  ]);
}
