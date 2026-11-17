import { pool } from "../db";

export async function updateDeliveryLocation(
  assignmentId: string,
  partnerUserId: string,
  latitude: number,
  longitude: number,
  accuracy?: number,
) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const assignment = await client.query(
      `SELECT id, status
       FROM delivery_assignments
       WHERE id = $1 AND delivery_partner_user_id = $2
       FOR UPDATE`,
      [assignmentId, partnerUserId],
    );

    if (assignment.rowCount === 0) {
      throw new Error("Delivery assignment not found");
    }

    if (!["accepted", "picked_up"].includes(assignment.rows[0].status)) {
      throw new Error(
        "Location updates are allowed only for active deliveries",
      );
    }

    const result = await client.query(
      `INSERT INTO delivery_tracking
       (assignment_id, delivery_partner_user_id, latitude, longitude, accuracy)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, assignment_id, latitude, longitude, accuracy, recorded_at`,
      [assignmentId, partnerUserId, latitude, longitude, accuracy ?? null],
    );

    await client.query(
      `UPDATE delivery_partner_profiles
       SET current_latitude = $1,
           current_longitude = $2,
           updated_at = NOW()
       WHERE user_id = $3`,
      [latitude, longitude, partnerUserId],
    );

    await client.query("COMMIT");
    return result.rows[0];
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function getDeliveryLocation(
  assignmentId: string,
  customerId: string,
) {
  const result = await pool.query(
    `SELECT
       da.id AS assignment_id,
       da.status AS delivery_status,
       dt.latitude,
       dt.longitude,
       dt.accuracy,
       dt.recorded_at
     FROM delivery_assignments da
     JOIN orders o ON o.id = da.order_id
     LEFT JOIN LATERAL (
       SELECT latitude, longitude, accuracy, recorded_at
       FROM delivery_tracking
       WHERE assignment_id = da.id
       ORDER BY recorded_at DESC
       LIMIT 1
     ) dt ON TRUE
     WHERE da.id = $1
       AND o.customer_id = $2`,
    [assignmentId, customerId],
  );

  if (result.rowCount === 0) {
    throw new Error("Delivery tracking not found");
  }

  return result.rows[0];
}
