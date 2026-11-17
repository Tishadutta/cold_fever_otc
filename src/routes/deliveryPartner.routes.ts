import type { FastifyInstance } from "fastify";

import { authenticate, authorizeRoles } from "../middleware/auth.middleware";

import {
  createDeliveryPartnerProfile,
  getDeliveryPartnerProfile,
  updateDeliveryAvailability,
  listDeliveryPartners,
} from "../services/deliveryPartner.service";

const createProfileSchema = {
  body: {
    type: "object",
    additionalProperties: false,
    required: ["userId", "vehicleType", "vehicleNumber"],
    properties: {
      userId: {
        type: "string",
        pattern: "^[0-9a-fA-F-]{36}$",
      },
      vehicleType: {
        type: "string",
        minLength: 2,
        maxLength: 50,
      },
      vehicleNumber: {
        type: "string",
        minLength: 4,
        maxLength: 30,
      },
    },
  },
};

const availabilitySchema = {
  body: {
    type: "object",
    additionalProperties: false,
    required: ["isAvailable"],
    properties: {
      isAvailable: { type: "boolean" },
    },
  },
};

export async function deliveryPartnerRoutes(
  app: FastifyInstance,
): Promise<void> {
  // Admin creates a profile for an existing delivery partner user.
  app.post(
    "/delivery-partners",
    {
      schema: createProfileSchema,
      preHandler: [authenticate, authorizeRoles("admin")],
    },
    async (request, reply) => {
      try {
        const profile = await createDeliveryPartnerProfile(
          request.body as {
            userId: string;
            vehicleType: string;
            vehicleNumber: string;
          },
        );

        return reply.code(201).send({
          status: "success",
          data: profile,
        });
      } catch (error: unknown) {
        if (
          error instanceof Error &&
          ["USER_NOT_FOUND", "INVALID_USER_ROLE"].includes(error.message)
        ) {
          return reply.code(400).send({
            status: "error",
            message: error.message,
          });
        }

        if (
          error instanceof Error &&
          "code" in error &&
          error.code === "23505"
        ) {
          return reply.code(409).send({
            status: "error",
            message: "Profile or vehicle number already exists",
          });
        }

        request.log.error(error);

        return reply.code(500).send({
          status: "error",
          message: "Failed to create delivery partner profile",
        });
      }
    },
  );

  // Admin views all delivery partners.
  app.get(
    "/delivery-partners",
    {
      preHandler: [authenticate, authorizeRoles("admin")],
    },
    async (request, reply) => {
      try {
        const partners = await listDeliveryPartners();

        return reply.code(200).send({
          status: "success",
          count: partners.length,
          data: partners,
        });
      } catch (error: unknown) {
        request.log.error(error);

        return reply.code(500).send({
          status: "error",
          message: "Failed to retrieve delivery partners",
        });
      }
    },
  );

  // Delivery partner views own profile.
  app.get(
    "/delivery-partners/me",
    {
      preHandler: [authenticate, authorizeRoles("delivery_partner")],
    },
    async (request, reply) => {
      try {
        const profile = await getDeliveryPartnerProfile(request.user!.id);

        if (!profile) {
          return reply.code(404).send({
            status: "error",
            message: "Delivery partner profile not found",
          });
        }

        return reply.code(200).send({
          status: "success",
          data: profile,
        });
      } catch (error: unknown) {
        request.log.error(error);

        return reply.code(500).send({
          status: "error",
          message: "Failed to retrieve profile",
        });
      }
    },
  );

  // Delivery partner changes availability.
  app.patch(
    "/delivery-partners/me/availability",
    {
      schema: availabilitySchema,
      preHandler: [authenticate, authorizeRoles("delivery_partner")],
    },
    async (request, reply) => {
      try {
        const body = request.body as {
          isAvailable: boolean;
        };

        const profile = await updateDeliveryAvailability(
          request.user!.id,
          body.isAvailable,
        );

        if (!profile) {
          return reply.code(404).send({
            status: "error",
            message: "Delivery partner profile not found",
          });
        }

        return reply.code(200).send({
          status: "success",
          message: "Availability updated successfully",
          data: profile,
        });
      } catch (error: unknown) {
        request.log.error(error);

        return reply.code(500).send({
          status: "error",
          message: "Failed to update availability",
        });
      }
    },
  );
}
