import type { FastifyInstance } from "fastify";

import {
  addComponentToBundle,
  getActiveBundles,
  getBundleDetails,
} from "../services/bundle.service";

import { authenticate, authorizeRoles } from "../middleware/auth.middleware";

// UUID validation pattern
const uuidPattern =
  "^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89aAbB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$";

// POST request validation schema
const addBundleItemSchema = {
  body: {
    type: "object",
    additionalProperties: false,
    required: ["bundleId", "productId", "quantity"],
    properties: {
      bundleId: {
        type: "string",
        pattern: uuidPattern,
      },
      productId: {
        type: "string",
        pattern: uuidPattern,
      },
      quantity: {
        type: "integer",
        minimum: 1,
        maximum: 100,
      },
    },
  },
};

export async function bundleRoutes(app: FastifyInstance): Promise<void> {
  // ==========================================
  // GET ALL ACTIVE BUNDLES
  // ==========================================

  app.get(
    "/bundles",
    {
      preHandler: [authenticate],
    },
    async (_request, reply) => {
      try {
        const bundles = await getActiveBundles();

        return reply.code(200).send({
          status: "success",
          count: bundles.length,
          data: bundles,
        });
      } catch (error: unknown) {
        app.log.error(error);

        return reply.code(500).send({
          status: "error",
          message: "Unable to fetch bundles",
        });
      }
    },
  );

  // ==========================================
  // GET BUNDLE DETAILS BY ID
  // ==========================================

  app.get<{ Params: { id: string } }>(
    "/bundles/:id",
    {
      schema: {
        params: {
          type: "object",
          required: ["id"],
          properties: {
            id: {
              type: "string",
              pattern: uuidPattern,
            },
          },
        },
      },
      preHandler: [authenticate],
    },
    async (request, reply) => {
      try {
        const bundle = await getBundleDetails(request.params.id);

        return reply.code(200).send({
          status: "success",
          data: bundle,
        });
      } catch (error: unknown) {
        const message =
          error instanceof Error ? error.message : "Unable to fetch bundle";

        if (message === "Bundle not found") {
          return reply.code(404).send({
            status: "error",
            message,
          });
        }

        app.log.error(error);

        return reply.code(500).send({
          status: "error",
          message: "Unable to fetch bundle",
        });
      }
    },
  );

  // ==========================================
  // POST ADD COMPONENT TO BUNDLE
  // ADMIN ONLY
  // ==========================================

  app.post<{
    Body: {
      bundleId: string;
      productId: string;
      quantity: number;
    };
  }>(
    "/bundles/items",
    {
      schema: addBundleItemSchema,
      preHandler: [authenticate, authorizeRoles("admin")],
    },
    async (request, reply) => {
      try {
        const result = await addComponentToBundle(request.body);

        return reply.code(201).send({
          status: "success",
          data: result,
        });
      } catch (error: unknown) {
        const message =
          error instanceof Error
            ? error.message
            : "Failed to add bundle component";

        // Handle validation and business-rule errors
        if (
          message === "Invalid or inactive bundle product" ||
          message === "Invalid or inactive component product" ||
          message === "A product cannot contain itself" ||
          message === "Quantity must be a positive integer" ||
          message === "Circular bundle relationship detected"
        ) {
          return reply.code(400).send({
            status: "error",
            message,
          });
        }

        // Handle PostgreSQL unique constraint errors
        const cause =
          typeof error === "object" && error !== null && "cause" in error
            ? error.cause
            : null;

        if (
          typeof cause === "object" &&
          cause !== null &&
          "code" in cause &&
          cause.code === "23505"
        ) {
          return reply.code(409).send({
            status: "error",
            message: "This component already exists in the bundle",
          });
        }

        app.log.error(error);

        return reply.code(500).send({
          status: "error",
          message: "Failed to add bundle component",
        });
      }
    },
  );
}
