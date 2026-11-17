
import { pool } from "../db";

export interface PayableOrder {
  id: string;
  customerId: string;
  totalAmount: string;
  orderStatus: string;
  paymentStatus: string;
}

export interface CreatePaymentRecordInput {
  orderId: string;
  customerId: string;
  razorpayOrderId: string;
  amountPaise: number;
  currency?: string;
}

export interface PaymentRecord {
  id: string;
  orderId: string;
  customerId: string;
  razorpayOrderId: string;
  razorpayPaymentId: string | null;
  amountPaise: number;
  currency: string;
  status: string;
  failureReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Convert a PostgreSQL numeric amount into integer paise.
 * Avoid floating-point arithmetic for payment amounts.
 */
export function convertRupeesToPaise(amount: string): number {
  if (!/^\d+(\.\d{1,2})?$/.test(amount)) {
    throw new Error("Invalid order amount");
  }

  const [rupees, fraction = ""] = amount.split(".");
  const paise = BigInt(rupees) * 100n + BigInt(fraction.padEnd(2, "0"));

  if (paise <= 0n || paise > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error("Order amount is outside the supported payment range");
  }

  return Number(paise);
}

/**
 * Fetch an order belonging to the authenticated customer.
 * Only pending, unpaid orders are eligible for checkout.
 */
export async function getPayableOrder(
  orderId: string,
  customerId: string,
): Promise<PayableOrder | null> {
  const result = await pool.query(
    `
    SELECT
      id,
      customer_id AS "customerId",
      total_amount::text AS "totalAmount",
      status AS "orderStatus",
      payment_status AS "paymentStatus"
    FROM orders
    WHERE id = $1::uuid
      AND customer_id = $2::uuid
    LIMIT 1
    `,
    [orderId, customerId],
  );

  if (result.rows.length === 0) {
    return null;
  }

  const order = result.rows[0] as PayableOrder;

  if (
    order.orderStatus !== "pending" ||
    order.paymentStatus !== "pending"
  ) {
    throw new Error("This order is not eligible for payment");
  }

  return order;
}

/**
 * Find a payment using its Razorpay order ID.
 */
export async function getPaymentByRazorpayOrderId(
  razorpayOrderId: string,
): Promise<PaymentRecord | null> {
  const result = await pool.query(
    `
    SELECT
      id,
      order_id AS "orderId",
      customer_id AS "customerId",
      razorpay_order_id AS "razorpayOrderId",
      razorpay_payment_id AS "razorpayPaymentId",
      amount_paise AS "amountPaise",
      currency,
      status,
      failure_reason AS "failureReason",
      created_at AS "createdAt",
      updated_at AS "updatedAt"
    FROM payments
    WHERE razorpay_order_id = $1
    LIMIT 1
    `,
    [razorpayOrderId],
  );

  return (result.rows[0] as PaymentRecord | undefined) ?? null;
}

/**
 * Persist a Razorpay order after it has been created successfully.
 */
export async function createPaymentRecord(
  input: CreatePaymentRecordInput,
): Promise<PaymentRecord> {
  if (
    !Number.isSafeInteger(input.amountPaise) ||
    input.amountPaise <= 0
  ) {
    throw new Error("Invalid payment amount");
  }

  const result = await pool.query(
    `
    INSERT INTO payments (
      order_id,
      customer_id,
      razorpay_order_id,
      amount_paise,
      currency,
      status
    )
    VALUES (
      $1::uuid,
      $2::uuid,
      $3,
      $4,
      $5,
      'created'
    )
    RETURNING
      id,
      order_id AS "orderId",
      customer_id AS "customerId",
      razorpay_order_id AS "razorpayOrderId",
      razorpay_payment_id AS "razorpayPaymentId",
      amount_paise AS "amountPaise",
      currency,
      status,
      failure_reason AS "failureReason",
      created_at AS "createdAt",
      updated_at AS "updatedAt"
    `,
    [
      input.orderId,
      input.customerId,
      input.razorpayOrderId,
      input.amountPaise,
      input.currency ?? "INR",
    ],
  );

  return result.rows[0] as PaymentRecord;
}
