import type { FastifyInstance } from "fastify";

import { authenticate, authorizeRoles } from "../middleware/auth.middleware";

import {
  transitionOrder,
  getOrderLifecycle,
} from "../services/orderLifecycle.service";

const allowedStatuses = ["confirmed", "preparing"] as const;

export async function orderLifecycleRoutes(app: FastifyInstance) {
  app.patch(
    "/orders/:id/lifecycle",
    {
      preHandler: [authenticate, authorizeRoles("admin", "pharmacist")],
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = request.body as { status?: string; note?: string } | null;

      if (
        !body ||
        !allowedStatuses.includes(
          body.status as (typeof allowedStatuses)[number],
        ) ||
        (body.note !== undefined && typeof body.note !== "string")
      ) {
        return reply.code(400).send({
          status: "error",
          message: "Invalid order status or note",
        });
      }

      try {
        const result = await transitionOrder(
          id,
          body.status as (typeof allowedStatuses)[number],
          request.user!.id,
          body.note,
        );

        return reply.send({
          status: "success",
          message: "Order status updated",
          data: result,
        });
      } catch (error) {
        return reply.code(400).send({
          status: "error",
          message:
            error instanceof Error
              ? error.message
              : "Unable to update order status",
        });
      }
    },
  );

  app.get(
    "/orders/:id/lifecycle",
    {
      preHandler: [authenticate, authorizeRoles("customer")],
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };

      try {
        const result = await getOrderLifecycle(id, request.user!.id);

        return reply.send({
          status: "success",
          data: result,
        });
      } catch (error) {
        return reply.code(404).send({
          status: "error",
          message: error instanceof Error ? error.message : "Order not found",
        });
      }
    },
  );
}
