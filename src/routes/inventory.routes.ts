import type { FastifyInstance } from "fastify";

import {
  updateStoreStock,
  reserveInventory,
  releaseInventory,
  listStoreInventory,
} from "../services/inventory.service";
import { checkCustomerInventory } from "../services/customerInventory.service";

import { authenticate, authorizeRoles } from "../middleware/auth.middleware";

const uuidPattern =
  "^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89aAbB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$";

const storeParamsSchema = {
  params: {
    type: "object",
    additionalProperties: false,
    required: ["storeId"],
    properties: {
      storeId: { type: "string", pattern: uuidPattern },
    },
  },
};

const inventoryParamsSchema = {
  params: {
    type: "object",
    additionalProperties: false,
    required: ["storeId", "productId"],
    properties: {
      storeId: { type: "string", pattern: uuidPattern },
      productId: { type: "string", pattern: uuidPattern },
    },
  },
};

const stockAdjustmentSchema = {
  body: {
    type: "object",
    additionalProperties: false,
    required: ["quantityChange"],
    properties: {
      quantityChange: {
        type: "integer",
        minimum: -100000,
        maximum: 100000,
        not: { const: 0 },
      },
    },
  },
};

const stockQuantitySchema = {
  body: {
    type: "object",
    additionalProperties: false,
    required: ["quantity"],
    properties: {
      quantity: {
        type: "integer",
        minimum: 1,
        maximum: 100000,
      },
    },
  },
};

export async function inventoryRoutes(app: FastifyInstance) {
  const inventoryAccess = [authenticate, authorizeRoles("admin", "pharmacist")];

  // Customer checkout preflight; final reservation and pricing remain atomic in POST /orders.
  app.post(
    "/stores/:storeId/availability",
    {
      schema: {
        ...storeParamsSchema,
        body: {
          type: "object",
          additionalProperties: false,
          required: ["items"],
          properties: {
            items: {
              type: "array",
              minItems: 1,
              maxItems: 20,
              items: {
                type: "object",
                additionalProperties: false,
                required: ["productId", "quantity"],
                properties: {
                  productId: { type: "string", pattern: uuidPattern },
                  quantity: { type: "integer", minimum: 1, maximum: 100 },
                },
              },
            },
          },
        },
      },
      preHandler: [authenticate, authorizeRoles("customer")],
    },
    async (request, reply) => {
      const { storeId } = request.params as { storeId: string };
      const { items } = request.body as { items: { productId: string; quantity: number }[] };
      try {
        const availability = await checkCustomerInventory(storeId, items);
        return reply.send({ status: "success", data: availability });
      } catch (error) {
        request.log.error(error);
        return reply.code(500).send({ status: "error", message: "Unable to check current availability" });
      }
    },
  );

  // Get inventory for a store
  app.get(
    "/stores/:storeId/inventory",
    {
      schema: storeParamsSchema,
      preHandler: inventoryAccess,
    },
    async (request, reply) => {
      const { storeId } = request.params as { storeId: string };

      try {
        const inventory = await listStoreInventory(storeId);
        return reply.code(200).send({ success: true, inventory });
      } catch (error: unknown) {
        const message =
          error instanceof Error ? error.message : "Unable to fetch inventory";
        return reply.code(400).send({ success: false, message });
      }
    },
  );

  // Adjust available stock
  app.patch(
    "/stores/:storeId/inventory/:productId/stock",
    {
      schema: {
        ...inventoryParamsSchema,
        ...stockAdjustmentSchema,
      },
      preHandler: inventoryAccess,
    },
    async (request, reply) => {
      const { storeId, productId } = request.params as {
        storeId: string;
        productId: string;
      };

      const { quantityChange } = request.body as {
        quantityChange: number;
      };

      try {
        const inventory = await updateStoreStock(
          storeId,
          productId,
          quantityChange,
        );

        return reply.code(200).send({ success: true, inventory });
      } catch (error: unknown) {
        const message =
          error instanceof Error ? error.message : "Unable to update stock";
        return reply.code(400).send({ success: false, message });
      }
    },
  );

  // Reserve inventory
  app.post(
    "/stores/:storeId/inventory/:productId/reserve",
    {
      schema: {
        ...inventoryParamsSchema,
        ...stockQuantitySchema,
      },
      preHandler: inventoryAccess,
    },
    async (request, reply) => {
      const { storeId, productId } = request.params as {
        storeId: string;
        productId: string;
      };

      const { quantity } = request.body as { quantity: number };

      try {
        const inventory = await reserveInventory(storeId, productId, quantity);
        return reply.code(200).send({ success: true, inventory });
      } catch (error: unknown) {
        const message =
          error instanceof Error ? error.message : "Unable to reserve stock";
        return reply.code(400).send({ success: false, message });
      }
    },
  );

  // Release reserved inventory
  app.post(
    "/stores/:storeId/inventory/:productId/release",
    {
      schema: {
        ...inventoryParamsSchema,
        ...stockQuantitySchema,
      },
      preHandler: inventoryAccess,
    },
    async (request, reply) => {
      const { storeId, productId } = request.params as {
        storeId: string;
        productId: string;
      };

      const { quantity } = request.body as { quantity: number };

      try {
        const inventory = await releaseInventory(storeId, productId, quantity);
        return reply.code(200).send({ success: true, inventory });
      } catch (error: unknown) {
        const message =
          error instanceof Error ? error.message : "Unable to release stock";
        return reply.code(400).send({ success: false, message });
      }
    },
  );
}
