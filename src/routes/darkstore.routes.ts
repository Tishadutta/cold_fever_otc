import type { FastifyInstance } from "fastify";

import {
  addDarkStore,
  listDarkStores,
  findDarkStore,
  changeDarkStoreStatus,
} from "../services/darkstore.service";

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

const createDarkStoreSchema = {
  body: {
    type: "object",
    additionalProperties: false,
    required: ["name", "address", "latitude", "longitude"],
    properties: {
      name: { type: "string", minLength: 2, maxLength: 150 },
      address: { type: "string", minLength: 5, maxLength: 500 },
      latitude: { type: "number", minimum: -90, maximum: 90 },
      longitude: { type: "number", minimum: -180, maximum: 180 },
    },
  },
};

const updateStoreStatusSchema = {
  body: {
    type: "object",
    additionalProperties: false,
    required: ["activeStatus"],
    properties: {
      activeStatus: { type: "boolean" },
    },
  },
};

export async function darkStoreRoutes(app: FastifyInstance) {
  const adminOnly = {
    preHandler: [authenticate, authorizeRoles("admin")],
  };

  // Create dark store
  app.post(
    "/stores",
    {
      ...adminOnly,
      schema: createDarkStoreSchema,
    },
    async (request, reply) => {
      try {
        const store = await addDarkStore(
          request.body as {
            name: string;
            address: string;
            latitude: number;
            longitude: number;
          },
        );

        return reply.code(201).send({
          success: true,
          message: "Dark store created successfully",
          store,
        });
      } catch (error: unknown) {
        return reply.code(400).send({
          success: false,
          message:
            error instanceof Error ? error.message : "Unable to create store",
        });
      }
    },
  );

  // List dark stores
  app.get(
    "/stores",
    { preHandler: [authenticate] },
    async (_request, reply) => {
      try {
        const stores = await listDarkStores();
        return reply.code(200).send({ success: true, stores });
      } catch {
        return reply.code(500).send({
          success: false,
          message: "Unable to fetch dark stores",
        });
      }
    },
  );

  // Get one dark store
  app.get(
    "/stores/:storeId",
    {
      schema: storeParamsSchema,
      preHandler: [authenticate],
    },
    async (request, reply) => {
      try {
        const { storeId } = request.params as { storeId: string };
        const store = await findDarkStore(storeId);

        return reply.code(200).send({ success: true, store });
      } catch (error: unknown) {
        return reply.code(404).send({
          success: false,
          message:
            error instanceof Error ? error.message : "Dark store not found",
        });
      }
    },
  );

  // Update dark store active status
  app.patch(
    "/stores/:storeId/status",
    {
      ...adminOnly,
      schema: {
        ...storeParamsSchema,
        ...updateStoreStatusSchema,
      },
    },
    async (request, reply) => {
      try {
        const { storeId } = request.params as { storeId: string };
        const { activeStatus } = request.body as {
          activeStatus: boolean;
        };

        const store = await changeDarkStoreStatus(storeId, activeStatus);

        return reply.code(200).send({
          success: true,
          message: "Dark store status updated successfully",
          store,
        });
      } catch (error: unknown) {
        return reply.code(400).send({
          success: false,
          message:
            error instanceof Error ? error.message : "Unable to update status",
        });
      }
    },
  );
}
