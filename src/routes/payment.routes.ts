
import type {
  FastifyInstance,
  FastifyReply,
  FastifyRequest,
} from "fastify";

import { authenticate } from "../middleware/auth.middleware";

import {
  createCheckout,
  verifyCheckoutPayment,
} from "../services/payment.service";

interface CheckoutBody {
  orderId: string;
}

interface VerifyPaymentBody {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}

const uuidPattern =
  "^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89aAbB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$";

const checkoutSchema = {
  body: {
    type: "object",
    additionalProperties: false,
    required: ["orderId"],
    properties: {
      orderId: {
        type: "string",
        pattern: uuidPattern,
      },
    },
  },
};

const verifySchema = {
  body: {
    type: "object",
    additionalProperties: false,
    required: [
      "razorpayOrderId",
      "razorpayPaymentId",
      "razorpaySignature",
    ],
    properties: {
      razorpayOrderId: {
        type: "string",
        minLength: 5,
        maxLength: 100,
      },
      razorpayPaymentId: {
        type: "string",
        minLength: 5,
        maxLength: 100,
      },
      razorpaySignature: {
        type: "string",
        pattern: "^[a-fA-F0-9]{64}$",
      },
    },
  },
};

export async function paymentRoutes(app: FastifyInstance) {
  // Create Razorpay checkout order.
  app.post<{ Body: CheckoutBody }>(
    "/payments/checkout",
    {
      schema: checkoutSchema,
      preHandler: [authenticate],
    },
    async (
      request: FastifyRequest<{ Body: CheckoutBody }>,
      reply: FastifyReply,
    ) => {
      try {
        if (request.user?.role !== "customer") {
          return reply.code(403).send({
            status: "error",
            message: "Only customers can initiate payments",
          });
        }

        const result = await createCheckout({
          orderId: request.body.orderId,
          customerId: request.user.id,
        });

        return reply.code(201).send({
          status: "success",
          message: "Payment checkout created successfully",
          data: result,
        });
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : "Unable to create payment checkout";

        request.log.error(
          { err: error },
          "Payment checkout creation failed",
        );

        const statusCode =
          message === "Order not found"
            ? 404
            : message.includes("not eligible")
              ? 409
              : message.includes("not configured")
                ? 503
                : 400;

        return reply.code(statusCode).send({
          status: "error",
          message,
        });
      }
    },
  );

  // Verify captured Razorpay payment.
  app.post<{ Body: VerifyPaymentBody }>(
    "/payments/verify",
    {
      schema: verifySchema,
      preHandler: [authenticate],
    },
    async (
      request: FastifyRequest<{ Body: VerifyPaymentBody }>,
      reply: FastifyReply,
    ) => {
      try {
        if (request.user?.role !== "customer") {
          return reply.code(403).send({
            status: "error",
            message: "Only customers can verify payments",
          });
        }

        const result = await verifyCheckoutPayment({
          customerId: request.user.id,
          razorpayOrderId: request.body.razorpayOrderId,
          razorpayPaymentId: request.body.razorpayPaymentId,
          razorpaySignature: request.body.razorpaySignature,
        });

        return reply.send({
          status: "success",
          message: result.message,
          data: result,
        });
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : "Unable to verify payment";

        request.log.error(
          { err: error },
          "Payment verification failed",
        );

        const statusCode =
          message === "Payment record not found"
            ? 404
            : message.includes("already")
              ? 409
              : message.includes("not configured")
                ? 503
                : 400;

        return reply.code(statusCode).send({
          status: "error",
          message,
        });
      }
    },
  );
}
