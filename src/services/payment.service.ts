

import Razorpay from "razorpay";
import { createHmac, timingSafeEqual } from "node:crypto";

import { pool } from "../db";

import {
  convertRupeesToPaise,
  createPaymentRecord,
  getPayableOrder,
} from "../repositories/payment.repository";

let razorpayClient: Razorpay | null = null;

function getRazorpayClient(): Razorpay {
  if (razorpayClient) {
    return razorpayClient;
  }

  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;

  if (!keyId || !keySecret) {
    throw new Error("Razorpay credentials are not configured");
  }

  razorpayClient = new Razorpay({
    key_id: keyId,
    key_secret: keySecret,
  });

  return razorpayClient;
}

function getRazorpaySecret(): string {
  const secret = process.env.RAZORPAY_KEY_SECRET;

  if (!secret) {
    throw new Error("Razorpay secret is not configured");
  }

  return secret;
}

export interface CreateCheckoutInput {
  orderId: string;
  customerId: string;
}

export async function createCheckout(input: CreateCheckoutInput) {
  if (!input.orderId || !input.customerId) {
    throw new Error("Order ID and customer authentication are required");
  }

  const order = await getPayableOrder(
    input.orderId,
    input.customerId,
  );

  if (!order) {
    throw new Error("Order not found");
  }

  const amountPaise = convertRupeesToPaise(order.totalAmount);
  const razorpay = getRazorpayClient();

  const razorpayOrder = await razorpay.orders.create({
    amount: amountPaise,
    currency: "INR",
    receipt: order.id,
    notes: {
      orderId: order.id,
      customerId: order.customerId,
    },
  });

  const payment = await createPaymentRecord({
    orderId: order.id,
    customerId: order.customerId,
    razorpayOrderId: razorpayOrder.id,
    amountPaise,
    currency: "INR",
  });

  return {
    paymentId: payment.id,
    orderId: order.id,
    razorpayOrderId: razorpayOrder.id,
    amount: amountPaise,
    currency: "INR",
    keyId: process.env.RAZORPAY_KEY_ID,
  };
}

export interface VerifyPaymentInput {
  customerId: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}

/**
 * Verify a Razorpay checkout payment.
 *
 * 1. Verify the HMAC signature.
 * 2. Fetch payment details directly from Razorpay.
 * 3. Verify order ID, amount, currency and captured status.
 * 4. Lock the payment and order rows.
 * 5. Update payment and order atomically.
 */
export async function verifyCheckoutPayment(
  input: VerifyPaymentInput,
) {
  if (
    !input.customerId ||
    !input.razorpayOrderId ||
    !input.razorpayPaymentId ||
    !input.razorpaySignature
  ) {
    throw new Error("All payment verification fields are required");
  }

  const secret = getRazorpaySecret();

  const expectedSignature = createHmac("sha256", secret)
    .update(
      `${input.razorpayOrderId}|${input.razorpayPaymentId}`,
    )
    .digest("hex");

  // Reject malformed signatures before constant-time comparison.
  if (!/^[a-fA-F0-9]{64}$/.test(input.razorpaySignature)) {
    throw new Error("Invalid Razorpay payment signature");
  }

  const expectedBuffer = Buffer.from(expectedSignature, "hex");
  const receivedBuffer = Buffer.from(
    input.razorpaySignature,
    "hex",
  );

  if (
    expectedBuffer.length !== receivedBuffer.length ||
    !timingSafeEqual(expectedBuffer, receivedBuffer)
  ) {
    throw new Error("Invalid Razorpay payment signature");
  }

  // Retrieve payment details independently from Razorpay.
  const razorpay = getRazorpayClient();

  const razorpayPayment = await razorpay.payments.fetch(
    input.razorpayPaymentId,
  );

  if (razorpayPayment.order_id !== input.razorpayOrderId) {
    throw new Error("Razorpay payment order mismatch");
  }

  if (razorpayPayment.status !== "captured") {
    throw new Error("Razorpay payment has not been captured");
  }

  if (razorpayPayment.currency !== "INR") {
    throw new Error("Unsupported payment currency");
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const result = await client.query(
      `
      SELECT
        p.id,
        p.order_id AS "orderId",
        p.customer_id AS "customerId",
        p.razorpay_order_id AS "razorpayOrderId",
        p.razorpay_payment_id AS "razorpayPaymentId",
        p.amount_paise AS "amountPaise",
        p.currency,
        p.status AS "paymentStatus",
        o.total_amount::text AS "totalAmount",
        o.payment_status AS "orderPaymentStatus"
      FROM payments p
      INNER JOIN orders o ON o.id = p.order_id
      WHERE p.razorpay_order_id = $1
        AND p.customer_id = $2::uuid
      FOR UPDATE OF p, o
      `,
      [input.razorpayOrderId, input.customerId],
    );

    if (result.rows.length === 0) {
      throw new Error("Payment record not found");
    }

    const payment = result.rows[0];

    if (payment.customerId !== input.customerId) {
      throw new Error("Payment ownership verification failed");
    }

    if (payment.amountPaise !== razorpayPayment.amount) {
      throw new Error("Payment amount mismatch");
    }

    if (payment.currency !== razorpayPayment.currency) {
      throw new Error("Payment currency mismatch");
    }

    const expectedOrderAmount = convertRupeesToPaise(
      payment.totalAmount,
    );

    if (payment.amountPaise !== expectedOrderAmount) {
      throw new Error("Stored payment amount does not match order amount");
    }

    // Safe retry: do not create duplicate payment transitions.
    if (payment.paymentStatus === "paid") {
      if (
        payment.razorpayPaymentId === input.razorpayPaymentId
      ) {
        await client.query("COMMIT");

        return {
          success: true,
          alreadyVerified: true,
          message: "Payment was already verified",
        };
      }

      throw new Error("Order has already been paid");
    }

    if (payment.paymentStatus !== "created") {
      throw new Error("Payment is not eligible for verification");
    }

    if (payment.orderPaymentStatus !== "pending") {
      throw new Error("Order payment status is not pending");
    }

    await client.query(
      `
      UPDATE payments
      SET
        razorpay_payment_id = $1,
        status = 'paid',
        failure_reason = NULL,
        updated_at = NOW()
      WHERE id = $2::uuid
      `,
      [input.razorpayPaymentId, payment.id],
    );

    await client.query(
      `
      UPDATE orders
      SET
        payment_status = 'paid',
        updated_at = NOW()
      WHERE id = $1::uuid
        AND payment_status = 'pending'
      `,
      [payment.orderId],
    );

    await client.query("COMMIT");

    return {
      success: true,
      alreadyVerified: false,
      message: "Payment verified successfully",
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
