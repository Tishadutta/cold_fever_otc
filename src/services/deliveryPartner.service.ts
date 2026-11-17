import { pool } from "../db";

export interface CreateDeliveryPartnerProfile {
  userId: string;
  vehicleType: string;
  vehicleNumber: string;
}

export async function createDeliveryPartnerProfile(
  data: CreateDeliveryPartnerProfile,
) {
  const userResult = await pool.query(
    `SELECT id, role FROM users WHERE id = $1`,
    [data.userId],
  );

  if (userResult.rows.length === 0) {
    throw new Error("USER_NOT_FOUND");
  }

  if (userResult.rows[0].role !== "delivery_partner") {
    throw new Error("INVALID_USER_ROLE");
  }

  const result = await pool.query(
    `INSERT INTO delivery_partner_profiles
      (user_id, vehicle_type, vehicle_number)
     VALUES ($1, $2, $3)
     RETURNING *`,
    [data.userId, data.vehicleType, data.vehicleNumber.toUpperCase()],
  );

  return result.rows[0];
}

export async function getDeliveryPartnerProfile(userId: string) {
  const result = await pool.query(
    `SELECT
       dp.*,
       u.name,
       u.email,
       u.phone
     FROM delivery_partner_profiles dp
     JOIN users u ON u.id = dp.user_id
     WHERE dp.user_id = $1`,
    [userId],
  );

  return result.rows[0] ?? null;
}

export async function updateDeliveryAvailability(
  userId: string,
  isAvailable: boolean,
) {
  const result = await pool.query(
    `UPDATE delivery_partner_profiles
     SET is_available = $1,
         updated_at = NOW()
     WHERE user_id = $2
     RETURNING *`,
    [isAvailable, userId],
  );

  return result.rows[0] ?? null;
}

export async function listDeliveryPartners() {
  const result = await pool.query(
    `SELECT
       dp.id,
       dp.user_id,
       u.name,
       u.email,
       u.phone,
       dp.vehicle_type,
       dp.vehicle_number,
       dp.is_available,
       dp.is_verified,
       dp.created_at
     FROM delivery_partner_profiles dp
     JOIN users u ON u.id = dp.user_id
     ORDER BY dp.created_at DESC`,
  );

  return result.rows;
}
