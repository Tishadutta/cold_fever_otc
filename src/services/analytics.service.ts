import { pool } from "../db";
import type { QueryResult } from "pg";

export interface AnalyticsFilters {
  dateFrom?: string;
  dateTo?: string;
  category?: "cold" | "fever" | "combo" | "general";
}

function orderScope(alias: string) {
  return `($1::date IS NULL OR ${alias}.created_at >= $1::date)
    AND ($2::date IS NULL OR ${alias}.created_at < ($2::date + INTERVAL '1 day'))
    AND ($3::product_category IS NULL OR EXISTS (
      SELECT 1 FROM order_items scope_item JOIN products scope_product ON scope_product.id=scope_item.product_id
      WHERE scope_item.order_id=${alias}.id AND scope_product.category=$3::product_category
    ))`;
}

function params(filters: AnalyticsFilters) {
  return [filters.dateFrom || null, filters.dateTo || null, filters.category || null];
}

export async function getAdminAnalytics(filters: AnalyticsFilters) {
  const values = params(filters);
  const [summary, revenueTrend, orderTrend, products, inventory, customers, customerTrend, delivery] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS total_orders,
       COUNT(*) FILTER (WHERE o.payment_status='paid')::int AS paid_orders,
       COALESCE(SUM(o.total_amount) FILTER (WHERE o.payment_status='paid'),0) AS revenue,
       COALESCE(AVG(o.total_amount) FILTER (WHERE o.payment_status='paid'),0) AS average_order_value,
       COUNT(DISTINCT o.customer_id)::int AS active_customers,
       COUNT(DISTINCT o.customer_id) FILTER (WHERE o.customer_id IN (
         SELECT customer_id FROM orders repeat_order WHERE ${orderScope("repeat_order")} GROUP BY customer_id HAVING COUNT(*) > 1
       ))::int AS repeat_customers
       FROM orders o WHERE ${orderScope("o")}`, values),
    pool.query(`SELECT to_char(o.created_at::date,'YYYY-MM-DD') AS date,
       COALESCE(SUM(o.total_amount) FILTER (WHERE o.payment_status='paid'),0) AS revenue,
       COUNT(*) FILTER (WHERE o.payment_status='paid')::int AS orders
       FROM orders o WHERE ${orderScope("o")} GROUP BY o.created_at::date ORDER BY o.created_at::date`, values),
    pool.query(`SELECT to_char(o.created_at::date,'YYYY-MM-DD') AS date, COUNT(*)::int AS total,
       COUNT(*) FILTER (WHERE o.status='delivered')::int AS delivered,
       COUNT(*) FILTER (WHERE o.status='cancelled')::int AS cancelled,
       COUNT(*) FILTER (WHERE o.status IN ('pending','confirmed','preparing','out_for_delivery'))::int AS active
       FROM orders o WHERE ${orderScope("o")} GROUP BY o.created_at::date ORDER BY o.created_at::date`, values),
    pool.query(`SELECT p.id, p.name, p.category, COALESCE(SUM(oi.quantity) FILTER (WHERE o.payment_status='paid'),0)::int AS units_sold,
       COALESCE(SUM(oi.subtotal) FILTER (WHERE o.payment_status='paid'),0) AS revenue
       FROM products p LEFT JOIN order_items oi ON oi.product_id=p.id
       LEFT JOIN orders o ON o.id=oi.order_id AND ($1::date IS NULL OR o.created_at >= $1::date)
         AND ($2::date IS NULL OR o.created_at < ($2::date + INTERVAL '1 day'))
       WHERE ($3::product_category IS NULL OR p.category=$3::product_category)
       GROUP BY p.id ORDER BY units_sold DESC, revenue DESC LIMIT 10`, values),
    pool.query(`SELECT p.category, COALESCE(SUM(si.available_stock),0)::int AS available_stock,
       COALESCE(SUM(si.reserved_stock),0)::int AS reserved_stock,
       COUNT(DISTINCT p.id) FILTER (WHERE COALESCE(si.available_stock,0) BETWEEN 1 AND 10)::int AS low_stock_products,
       COUNT(DISTINCT p.id) FILTER (WHERE COALESCE(si.available_stock,0)=0)::int AS out_of_stock_products
       FROM products p LEFT JOIN store_inventory si ON si.product_id=p.id
       WHERE ($1::product_category IS NULL OR p.category=$1::product_category)
       GROUP BY p.category ORDER BY p.category`, [filters.category || null]),
    pool.query(`SELECT COUNT(*) FILTER (WHERE orders_in_period > 0)::int AS active_customers,
       COUNT(*) FILTER (WHERE orders_in_period > 1)::int AS repeat_customers,
       COUNT(*) FILTER (WHERE orders_in_period = 1)::int AS one_time_customers
       FROM (SELECT customer_id, COUNT(*) AS orders_in_period FROM orders o WHERE ${orderScope("o")} GROUP BY customer_id) customer_orders`, values),
    pool.query(`SELECT to_char(u.created_at::date,'YYYY-MM-DD') AS date, COUNT(*)::int AS new_customers
       FROM users u WHERE u.role='customer'
       AND ($1::date IS NULL OR u.created_at >= $1::date)
       AND ($2::date IS NULL OR u.created_at < ($2::date + INTERVAL '1 day'))
       GROUP BY u.created_at::date ORDER BY u.created_at::date`, values.slice(0, 2)),
    pool.query(`SELECT da.status, COUNT(*)::int AS assignments,
       COUNT(*) FILTER (WHERE da.status='delivered')::int AS completed,
       COUNT(*) FILTER (WHERE da.status='rejected')::int AS rejected,
       ROUND(AVG(EXTRACT(EPOCH FROM (da.delivered_at-da.assigned_at))/60)
         FILTER (WHERE da.status='delivered' AND da.delivered_at IS NOT NULL)::numeric,1) AS average_completion_minutes
       FROM delivery_assignments da JOIN orders o ON o.id=da.order_id
       WHERE ($1::date IS NULL OR da.assigned_at >= $1::date)
         AND ($2::date IS NULL OR da.assigned_at < ($2::date + INTERVAL '1 day'))
         AND ($3::product_category IS NULL OR EXISTS (
           SELECT 1 FROM order_items oi JOIN products p ON p.id=oi.product_id WHERE oi.order_id=o.id AND p.category=$3::product_category
         )) GROUP BY da.status ORDER BY da.status`, values),
  ]);

  const deliveryRows = delivery.rows as Array<{ status: string; assignments: number; completed: number; rejected: number; average_completion_minutes: string | number | null }>;
  const deliveryTotal = deliveryRows.reduce((sum, row) => sum + Number(row.assignments), 0);
  const deliveredTotal = deliveryRows.reduce((sum, row) => sum + Number(row.completed), 0);
  return {
    summary: { ...summary.rows[0], active_customers: customers.rows[0]?.active_customers ?? 0, repeat_customers: customers.rows[0]?.repeat_customers ?? 0, one_time_customers: customers.rows[0]?.one_time_customers ?? 0 },
    revenueTrend: revenueTrend.rows,
    orderTrend: orderTrend.rows,
    productPerformance: products.rows,
    inventory: inventory.rows,
    customerTrend: customerTrend.rows,
    delivery: { totalAssignments: deliveryTotal, completed: deliveredTotal,
      rejected: deliveryRows.reduce((sum, row) => sum + Number(row.rejected), 0),
      completionRate: deliveryTotal ? Math.round(deliveredTotal / deliveryTotal * 100) : 0,
      averageCompletionMinutes: deliveryRows.find(row => row.average_completion_minutes !== null)?.average_completion_minutes ?? 0,
      statuses: deliveryRows },
  };
}

export async function getAnalyticsCsv(
  type: string,
  filters: AnalyticsFilters,
): Promise<QueryResult> {
  const values = params(filters);
  if (type === "revenue")
    return pool.query(
      `SELECT to_char(o.created_at::date,'YYYY-MM-DD') AS date, COUNT(*)::int AS paid_orders,
     COALESCE(SUM(o.total_amount),0) AS revenue FROM orders o
     WHERE o.payment_status='paid' AND ${orderScope("o")} GROUP BY o.created_at::date ORDER BY o.created_at::date`,
      values,
    );
  if (type === "products")
    return pool.query(
      `SELECT p.id, p.name, p.category, COALESCE(SUM(oi.quantity) FILTER (WHERE o.payment_status='paid'),0)::int AS units_sold,
     COALESCE(SUM(oi.subtotal) FILTER (WHERE o.payment_status='paid'),0) AS revenue
     FROM products p LEFT JOIN order_items oi ON oi.product_id=p.id
     LEFT JOIN orders o ON o.id=oi.order_id AND ($1::date IS NULL OR o.created_at >= $1::date)
       AND ($2::date IS NULL OR o.created_at < ($2::date + INTERVAL '1 day'))
     WHERE ($3::product_category IS NULL OR p.category=$3::product_category)
     GROUP BY p.id ORDER BY units_sold DESC`,
      values,
    );
  if (type === "inventory")
    return pool.query(
      `SELECT p.id, p.name, p.category, COALESCE(SUM(si.available_stock),0)::int AS available_stock,
     COALESCE(SUM(si.reserved_stock),0)::int AS reserved_stock
     FROM products p LEFT JOIN store_inventory si ON si.product_id=p.id
     WHERE ($1::product_category IS NULL OR p.category=$1::product_category)
     GROUP BY p.id ORDER BY p.name`,
      [filters.category || null],
    );
  if (type === "delivery")
    return pool.query(
      `SELECT da.id AS assignment_id, da.order_id, u.name AS partner_name, da.status,
     da.assigned_at, da.accepted_at, da.picked_up_at, da.delivered_at, da.rejection_reason
     FROM delivery_assignments da JOIN orders o ON o.id=da.order_id
     JOIN users u ON u.id=da.delivery_partner_user_id WHERE ($1::date IS NULL OR da.assigned_at >= $1::date)
     AND ($2::date IS NULL OR da.assigned_at < ($2::date + INTERVAL '1 day'))
     AND ($3::product_category IS NULL OR EXISTS (SELECT 1 FROM order_items oi JOIN products p ON p.id=oi.product_id WHERE oi.order_id=o.id AND p.category=$3::product_category))
     ORDER BY da.assigned_at DESC`,
      values,
    );
  if (type === "orders")
    return pool.query(
      `SELECT o.id AS order_id, u.name AS customer_name, o.status, o.payment_status,
     o.total_amount, o.created_at FROM orders o LEFT JOIN users u ON u.id=o.customer_id
     WHERE ${orderScope("o")} ORDER BY o.created_at DESC`,
      values,
    );
  throw new Error("Invalid CSV export type");
}

export function toCsv(rows: Record<string, unknown>[]) {
  if (!rows.length) return "";
  const headers = Object.keys(rows[0]);
  const escape = (value: unknown) => {
    const text = value === null || value === undefined ? "" : value instanceof Date ? value.toISOString() : String(value);
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  return [headers.map(escape).join(","), ...rows.map(row => headers.map(header => escape(row[header])).join(","))].join("\r\n");
}
