import type { FastifyInstance } from "fastify";

import { authenticate, authorizeRoles } from "../middleware/auth.middleware";

import {
  updateDeliveryLocation,
  getDeliveryLocation,
} from "../services/tracking.service";

export async function trackingRoutes(app: FastifyInstance) {
  app.post(
    "/delivery-assignments/:id/location",
    {
      preHandler: [authenticate, authorizeRoles("delivery_partner")],
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };

      const body = request.body as {
        latitude: number;
        longitude: number;
        accuracy?: number;
      };

      if (
        !Number.isFinite(body.latitude) ||
        body.latitude < -90 ||
        body.latitude > 90 ||
        !Number.isFinite(body.longitude) ||
        body.longitude < -180 ||
        body.longitude > 180 ||
        (body.accuracy !== undefined &&
          (!Number.isFinite(body.accuracy) || body.accuracy < 0))
      ) {
        return reply.code(400).send({
          status: "error",
          message: "Valid GPS coordinates and accuracy are required",
        });
      }

      try {
        const location = await updateDeliveryLocation(
          id,
          request.user!.id,
          body.latitude,
          body.longitude,
          body.accuracy,
        );

        return reply.send({
          status: "success",
          message: "Delivery location updated",
          data: location,
        });
      } catch (error) {
        return reply.code(400).send({
          status: "error",
          message:
            error instanceof Error ? error.message : "Location update failed",
        });
      }
    },
  );

  app.get(
    "/delivery-assignments/:id/tracking",
    {
      preHandler: [authenticate, authorizeRoles("customer")],
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };

      try {
        const tracking = await getDeliveryLocation(id, request.user!.id);

        return reply.send({
          status: "success",
          data: tracking,
        });
      } catch (error) {
        return reply.code(404).send({
          status: "error",
          message:
            error instanceof Error ? error.message : "Tracking unavailable",
        });
      }
    },
  );
}
