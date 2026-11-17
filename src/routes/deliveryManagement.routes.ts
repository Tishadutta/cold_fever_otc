import type { FastifyInstance } from "fastify";

import { authenticate, authorizeRoles } from "../middleware/auth.middleware";

import {
  assignDelivery,
  getMyAssignments,
  acceptDelivery,
  rejectDelivery,
  markOrderPickedUp,
  completeDelivery,
} from "../services/deliveryManagement.service";

export async function deliveryManagementRoutes(app: FastifyInstance) {
  // Admin assigns a delivery partner.
  app.post(
    "/delivery-assignments",
    {
      preHandler: [authenticate, authorizeRoles("admin")],
    },
    async (request, reply) => {
      const body = request.body as {
        orderId?: string;
        deliveryPartnerUserId?: string;
      } | null;

      if (
        !body ||
        typeof body.orderId !== "string" ||
        typeof body.deliveryPartnerUserId !== "string"
      ) {
        return reply.code(400).send({
          status: "error",
          message: "orderId and deliveryPartnerUserId are required",
        });
      }

      try {
        const result = await assignDelivery(
          body.orderId,
          body.deliveryPartnerUserId,
          request.user!.id,
        );

        return reply.code(201).send({
          status: "success",
          message: "Delivery partner assigned successfully",
          data: result,
        });
      } catch (error) {
        return reply.code(400).send({
          status: "error",
          message: error instanceof Error ? error.message : "Assignment failed",
        });
      }
    },
  );

  // Delivery partner views their assignments.
  app.get(
    "/delivery-assignments/me",
    {
      preHandler: [authenticate, authorizeRoles("delivery_partner")],
    },
    async (request, reply) => {
      try {
        const result = await getMyAssignments(request.user!.id);

        return reply.send({
          status: "success",
          data: result,
        });
      } catch {
        return reply.code(500).send({
          status: "error",
          message: "Unable to fetch delivery assignments",
        });
      }
    },
  );

  // Partner accepts an assignment.
  app.patch(
    "/delivery-assignments/:id/accept",
    {
      preHandler: [authenticate, authorizeRoles("delivery_partner")],
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };

      try {
        const result = await acceptDelivery(id, request.user!.id);

        return reply.send({
          status: "success",
          message: "Delivery assignment accepted",
          data: result,
        });
      } catch (error) {
        return reply.code(400).send({
          status: "error",
          message: error instanceof Error ? error.message : "Request failed",
        });
      }
    },
  );

  // Partner rejects an assignment.
  app.patch(
    "/delivery-assignments/:id/reject",
    {
      preHandler: [authenticate, authorizeRoles("delivery_partner")],
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = request.body as { reason?: string } | null;

      if (
        !body ||
        typeof body.reason !== "string" ||
        !body.reason.trim() ||
        body.reason.trim().length > 500
      ) {
        return reply.code(400).send({
          status: "error",
          message: "A rejection reason of 1–500 characters is required",
        });
      }

      try {
        const result = await rejectDelivery(id, request.user!.id, body.reason);

        return reply.send({
          status: "success",
          message: "Delivery assignment rejected",
          data: result,
        });
      } catch (error) {
        return reply.code(400).send({
          status: "error",
          message: error instanceof Error ? error.message : "Request failed",
        });
      }
    },
  );

  // Partner picks up the order.
  app.patch(
    "/delivery-assignments/:id/pickup",
    {
      preHandler: [authenticate, authorizeRoles("delivery_partner")],
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };

      try {
        const result = await markOrderPickedUp(id, request.user!.id);

        return reply.send({
          status: "success",
          message: "Order picked up successfully",
          data: result,
        });
      } catch (error) {
        return reply.code(400).send({
          status: "error",
          message: error instanceof Error ? error.message : "Request failed",
        });
      }
    },
  );

  // Partner completes delivery.
  app.patch(
    "/delivery-assignments/:id/complete",
    {
      preHandler: [authenticate, authorizeRoles("delivery_partner")],
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };

      try {
        const result = await completeDelivery(id, request.user!.id);

        return reply.send({
          status: "success",
          message: "Delivery completed successfully",
          data: result,
        });
      } catch (error) {
        return reply.code(400).send({
          status: "error",
          message: error instanceof Error ? error.message : "Request failed",
        });
      }
    },
  );
}
