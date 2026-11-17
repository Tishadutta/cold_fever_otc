import { pool } from "../db";

export async function getAdminDashboardStats() {
  const result = await pool.query(`
    SELECT
      (SELECT COUNT(*)::int
       FROM users
       WHERE role = 'customer') AS total_customers,

      (SELECT COUNT(*)::int
       FROM products
       WHERE is_active = TRUE) AS active_products,

      (SELECT COUNT(*)::int
       FROM orders) AS total_orders,

      (SELECT COUNT(*)::int
       FROM orders
       WHERE status IN (
         'pending',
         'confirmed',
         'preparing',
         'out_for_delivery'
       )) AS active_orders,

      (SELECT COALESCE(SUM(total_amount), 0)
       FROM orders
       WHERE payment_status = 'paid') AS total_revenue,

      (SELECT COUNT(*)::int
       FROM delivery_partner_profiles
       WHERE is_verified = TRUE) AS verified_delivery_partners,

      (SELECT COUNT(*)::int
       FROM dark_stores
       WHERE active_status = TRUE) AS active_dark_stores
  `);

  return result.rows[0];
}

export async function getAdminCustomers(
  limit: number,
  offset: number,
  filters: { search?: string; dateFrom?: string; dateTo?: string; active?: string } = {},
) {
  const result = await pool.query(
    `
    SELECT
      u.id, u.name, u.email, u.phone, u.created_at, u.is_active,
      COUNT(DISTINCT o.id)::int AS order_count,
      COALESCE(SUM(o.total_amount) FILTER (WHERE o.payment_status = 'paid'), 0) AS total_paid,
      MAX(o.created_at) AS last_order_at
    FROM users u
    LEFT JOIN orders o ON o.customer_id=u.id
    WHERE u.role = 'customer'
      AND (
        $1 = ''
        OR u.name ILIKE '%' || $1 || '%'
        OR u.email ILIKE '%' || $1 || '%'
        OR u.phone ILIKE '%' || $1 || '%'
      )
      AND ($2::date IS NULL OR u.created_at::date >= $2::date)
      AND ($3::date IS NULL OR u.created_at::date <= $3::date)
      AND ($4::boolean IS NULL OR u.is_active=$4::boolean)
    GROUP BY u.id
    ORDER BY u.created_at DESC
    LIMIT $5 OFFSET $6
    `,
    [filters.search?.trim() ?? "", filters.dateFrom || null, filters.dateTo || null,
      filters.active === "active" ? true : filters.active === "inactive" ? false : null, limit, offset],
  );

  return result.rows;
}

export async function getAdminCustomerDetails(customerId: string) {
  const customer = await pool.query(
    `SELECT u.id, u.name, u.email, u.phone, u.created_at, u.is_active,
            COUNT(o.id)::int AS order_count,
            COUNT(o.id) FILTER (WHERE o.status='delivered')::int AS delivered_orders,
            COUNT(o.id) FILTER (WHERE o.status='cancelled')::int AS cancelled_orders,
            COALESCE(SUM(o.total_amount) FILTER (WHERE o.payment_status='paid'),0) AS total_paid,
            MAX(o.created_at) AS last_order_at
     FROM users u LEFT JOIN orders o ON o.customer_id=u.id
     WHERE u.id=$1 AND u.role='customer' GROUP BY u.id`, [customerId],
  );
  if (!customer.rowCount) return null;
  const orders = await pool.query(
    `SELECT id, status, payment_status, total_amount, created_at
     FROM orders WHERE customer_id=$1 ORDER BY created_at DESC LIMIT 20`, [customerId],
  );
  return { ...customer.rows[0], recent_orders: orders.rows };
}

export async function getAdminOrders(
  limit: number,
  offset: number,
  filters: { status?: string; paymentStatus?: string; search?: string; dateFrom?: string; dateTo?: string } = {},
) {
  const result = await pool.query(
    `
    SELECT
      o.id,
      o.status,
      o.payment_status,
      o.total_amount,
      o.delivery_address,
      o.created_at,
      u.name AS customer_name,
      u.email AS customer_email,
      u.phone AS customer_phone,
      ds.name AS store_name
    FROM orders o
    LEFT JOIN users u ON u.id = o.customer_id
    LEFT JOIN dark_stores ds ON ds.id = o.store_id
    WHERE ($1::order_status IS NULL OR o.status=$1::order_status)
      AND ($2::payment_status IS NULL OR o.payment_status=$2::payment_status)
      AND ($3 = '' OR o.id::text ILIKE '%' || $3 || '%' OR u.name ILIKE '%' || $3 || '%' OR u.email ILIKE '%' || $3 || '%' OR u.phone ILIKE '%' || $3 || '%')
      AND ($4::date IS NULL OR o.created_at::date >= $4::date)
      AND ($5::date IS NULL OR o.created_at::date <= $5::date)
    ORDER BY o.created_at DESC
    LIMIT $6 OFFSET $7
    `,
    [filters.status || null, filters.paymentStatus || null, filters.search?.trim() ?? "", filters.dateFrom || null, filters.dateTo || null, limit, offset],
  );

  return result.rows;
}

export async function getAdminOrderDetails(orderId: string) {
  const order = await pool.query(
    `SELECT o.id, o.status, o.payment_status, o.total_amount, o.delivery_address,
            o.created_at, o.updated_at, u.id AS customer_id, u.name AS customer_name,
            u.email AS customer_email, u.phone AS customer_phone, ds.id AS store_id,
            ds.name AS store_name
     FROM orders o LEFT JOIN users u ON u.id=o.customer_id
     LEFT JOIN dark_stores ds ON ds.id=o.store_id WHERE o.id=$1`, [orderId],
  );
  if (!order.rowCount) return null;
  const [items, history] = await Promise.all([
    pool.query(`SELECT id, product_id, product_name, unit_price, quantity, subtotal FROM order_items WHERE order_id=$1 ORDER BY created_at`, [orderId]),
    pool.query(`SELECT id, previous_status, new_status, note, created_at FROM order_status_history WHERE order_id=$1 ORDER BY created_at`, [orderId]),
  ]);
  return { ...order.rows[0], items: items.rows, history: history.rows };
}

export async function cancelAdminOrder(orderId: string, adminId: string, note?: string) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query(`SELECT id, status, payment_status, customer_id, store_id FROM orders WHERE id=$1 FOR UPDATE`, [orderId]);
    if (!result.rowCount) throw new Error("Order not found");
    const order = result.rows[0];
    if (!["pending", "confirmed"].includes(order.status)) throw new Error("Only pending or confirmed orders can be cancelled");
    if (order.payment_status !== "pending") throw new Error("Paid orders require refund processing before cancellation");
    const items = await client.query(`SELECT product_id, quantity FROM order_items WHERE order_id=$1`, [orderId]);
    for (const item of items.rows) {
      const released = await client.query(
        `UPDATE store_inventory SET available_stock=available_stock+$1, reserved_stock=reserved_stock-$1, updated_at=NOW()
         WHERE store_id=$2 AND product_id=$3 AND reserved_stock >= $1 RETURNING id`,
        [item.quantity, order.store_id, item.product_id],
      );
      if (!released.rowCount) throw new Error("Unable to release reserved inventory");
    }
    await client.query(`UPDATE orders SET status='cancelled', updated_at=NOW() WHERE id=$1`, [orderId]);
    await client.query(
      `INSERT INTO order_status_history (order_id, previous_status, new_status, changed_by, note) VALUES ($1,$2,'cancelled',$3,$4)`,
      [orderId, order.status, adminId, note?.trim() || "Cancelled by administrator"],
    );
    await client.query("COMMIT");
    return { id: orderId, status: "cancelled" };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
}

export async function getAdminDeliveryPartners() {
  const result = await pool.query(`
    SELECT
      dp.id AS profile_id,
      dp.user_id,
      u.name,
      u.email,
      u.phone,
      dp.vehicle_type,
      dp.vehicle_number,
      dp.is_available,
      dp.is_verified,
      dp.current_latitude,
      dp.current_longitude,
      dp.created_at,
      COUNT(da.id) FILTER (WHERE da.status IN ('assigned','accepted','picked_up'))::int AS active_deliveries,
      COUNT(da.id) FILTER (WHERE da.status = 'delivered')::int AS completed_deliveries,
      COUNT(da.id) FILTER (WHERE da.status = 'rejected')::int AS rejected_deliveries
    FROM delivery_partner_profiles dp
    INNER JOIN users u ON u.id = dp.user_id
    LEFT JOIN delivery_assignments da ON da.delivery_partner_user_id=dp.user_id
    GROUP BY dp.id, u.id
    ORDER BY dp.created_at DESC
  `);

  return result.rows;
}

export async function getAdminDeliveryPartnerDetails(userId: string) {
  const profile = await pool.query(
    `SELECT dp.id AS profile_id, dp.user_id, u.name, u.email, u.phone,
            dp.vehicle_type, dp.vehicle_number, dp.is_available, dp.is_verified,
            dp.current_latitude, dp.current_longitude, dp.created_at, dp.updated_at,
            COUNT(da.id) FILTER (WHERE da.status IN ('assigned','accepted','picked_up'))::int AS active_deliveries,
            COUNT(da.id) FILTER (WHERE da.status = 'delivered')::int AS completed_deliveries,
            COUNT(da.id) FILTER (WHERE da.status = 'rejected')::int AS rejected_deliveries
     FROM delivery_partner_profiles dp JOIN users u ON u.id=dp.user_id
     LEFT JOIN delivery_assignments da ON da.delivery_partner_user_id=dp.user_id
     WHERE dp.user_id=$1 GROUP BY dp.id,u.id`, [userId],
  );
  if (!profile.rowCount) return null;
  const assignments = await pool.query(
    `SELECT da.id AS assignment_id, da.order_id, da.status AS assignment_status,
            da.rejection_reason, da.assigned_at, da.accepted_at, da.picked_up_at,
            da.delivered_at, o.status AS order_status, o.payment_status,
            o.total_amount, o.delivery_address, u.name AS customer_name,
            loc.latitude, loc.longitude, loc.accuracy, loc.recorded_at AS location_recorded_at
     FROM delivery_assignments da JOIN orders o ON o.id=da.order_id
     LEFT JOIN users u ON u.id=o.customer_id
     LEFT JOIN LATERAL (
       SELECT latitude, longitude, accuracy, recorded_at FROM delivery_tracking
       WHERE assignment_id=da.id ORDER BY recorded_at DESC LIMIT 1
     ) loc ON TRUE
     WHERE da.delivery_partner_user_id=$1 ORDER BY da.assigned_at DESC LIMIT 30`, [userId],
  );
  return { ...profile.rows[0], assignments: assignments.rows };
}

export async function getAdminAssignableOrders() {
  const result = await pool.query(
    `SELECT o.id, o.total_amount, o.delivery_address, o.created_at,
            u.name AS customer_name, ds.name AS store_name
     FROM orders o LEFT JOIN users u ON u.id=o.customer_id
     LEFT JOIN dark_stores ds ON ds.id=o.store_id
     WHERE o.status='preparing' AND o.payment_status='paid'
       AND NOT EXISTS (SELECT 1 FROM delivery_assignments da WHERE da.order_id=o.id AND da.status IN ('assigned','accepted','picked_up'))
     ORDER BY o.created_at ASC LIMIT 100`,
  );
  return result.rows;
}
