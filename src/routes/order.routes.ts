import {
  type FastifyInstance,
  type FastifyReply,
  type FastifyRequest,
} from "fastify";

import { authenticate } from "../middleware/auth.middleware";
import {
  placeOrder,
  getOrders,
  getOrderDetails,
  cancelOrder,
} from "../services/order.service";

interface CreateOrderBody {
  storeId: string;
  deliveryAddress: string;
  latitude: number;
  longitude: number;
  items: {
    productId: string;
    quantity: number;
    expectedUnitPrice: string;
  }[];
}

const uuidPattern =
  "^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89aAbB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$";

const createOrderSchema = {
  body: {
    type: "object",
    additionalProperties: false,
    required: ["storeId", "deliveryAddress", "latitude", "longitude", "items"],
    properties: {
      storeId: {
        type: "string",
        pattern: uuidPattern,
      },
      deliveryAddress: {
        type: "string",
        minLength: 10,
        maxLength: 500,
      },
      latitude: { type: "number", minimum: -90, maximum: 90 },
      longitude: { type: "number", minimum: -180, maximum: 180 },
      items: {
        type: "array",
        minItems: 1,
        maxItems: 20,
        items: {
          type: "object",
          additionalProperties: false,
                required: ["productId", "quantity", "expectedUnitPrice"],
          properties: {
            productId: {
              type: "string",
              pattern: uuidPattern,
            },
            quantity: {
              type: "integer",
              minimum: 1,
              maximum: 100,
            },
                  expectedUnitPrice: { type: "string", pattern: "^\\d+(?:\\.\\d{1,2})?$", maxLength: 13 },
          },
        },
      },
    },
  },
};

const orderParamsSchema = {
  params: {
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

export async function orderRoutes(app: FastifyInstance) {
  // Place a new order
  app.post<{ Body: CreateOrderBody }>(
    "/orders",
    {
      schema: createOrderSchema,
      preHandler: [authenticate],
    },
    async (
      request: FastifyRequest<{ Body: CreateOrderBody }>,
      reply: FastifyReply,
    ) => {
      try {
        if (request.user?.role !== "customer") {
          return reply.code(403).send({
            status: "error",
            message: "Only customers can place orders",
          });
        }

        const clientRequestId = request.headers["idempotency-key"];
        if (typeof clientRequestId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(clientRequestId)) {
          return reply.code(400).send({ status: "error", message: "A valid Idempotency-Key header is required" });
        }

        const result = await placeOrder({
          customerId: request.user.id,
          storeId: request.body.storeId,
          deliveryAddress: request.body.deliveryAddress,
          latitude: request.body.latitude,
          longitude: request.body.longitude,
          clientRequestId,
          items: request.body.items,
        });

        return reply.code(result.replayed ? 200 : 201).send({
          status: "success",
          message: result.replayed ? "Existing order returned for this retry" : "Order placed successfully",
          data: result,
        });
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Unable to place order";

        const statusCode =
          message.includes("coverage is not configured")
            ? 503
            : message.includes("does not serve") || message.includes("retry key") || message.includes("Insufficient inventory") || message.includes("Price changed")
              ? 409
              :
          message.includes("not found") ||
          message.includes("inactive")
            ? 409
            : 400;

        return reply.code(statusCode).send({
          status: "error",
          message,
        });
      }
    },
  );

  // Get logged-in customer's orders
  app.get("/orders", { preHandler: [authenticate] }, async (request, reply) => {
    try {
      if (request.user?.role !== "customer") {
        return reply.code(403).send({
          status: "error",
          message: "Only customers can view their orders",
        });
      }

      const result = await getOrders(request.user.id);

      return reply.send({
        status: "success",
        message: "Orders retrieved successfully",
        data: result,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unable to retrieve orders";

      return reply.code(400).send({
        status: "error",
        message,
      });
    }
  });

  // Get individual order details
  app.get<{ Params: { orderId: string } }>(
    "/orders/:orderId",
    {
      schema: orderParamsSchema,
      preHandler: [authenticate],
    },
    async (request, reply) => {
      try {
        if (request.user?.role !== "customer") {
          return reply.code(403).send({
            status: "error",
            message: "Only customers can view order details",
          });
        }

        const result = await getOrderDetails(
          request.user.id,
          request.params.orderId,
        );

        return reply.send({
          status: "success",
          message: "Order details retrieved successfully",
          data: result,
        });
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Unable to retrieve order";

        return reply.code(message === "Order not found" ? 404 : 400).send({
          status: "error",
          message,
        });
      }
    },
  );

  // Cancel an order
  app.patch<{ Params: { orderId: string } }>(
    "/orders/:orderId/cancel",
    {
      schema: orderParamsSchema,
      preHandler: [authenticate],
    },
    async (request, reply) => {
      try {
        if (request.user?.role !== "customer") {
          return reply.code(403).send({
            status: "error",
            message: "Only customers can cancel orders",
          });
        }

        const result = await cancelOrder(
          request.user.id,
          request.params.orderId,
        );

        return reply.send({
          status: "success",
          message: "Order cancelled successfully",
          data: result,
        });
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Unable to cancel order";

        return reply
          .code(
            message === "Order not found or cannot be cancelled" ? 409 : 400,
          )
          .send({
            status: "error",
            message,
          });
      }
    },
  );
}
