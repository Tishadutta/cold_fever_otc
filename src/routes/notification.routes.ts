import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";

import { authenticate } from "../middleware/auth.middleware";

import {
  getMyNotifications,
  getUnreadNotificationCount,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  deleteNotification,
} from "../services/notification.service";

interface NotificationParams {
  id: string;
}

interface PaginationQuery {
  limit?: string;
  offset?: string;
}

export async function notificationRoutes(app: FastifyInstance) {
  app.addHook("preHandler", authenticate);

  // Get notifications
  app.get(
    "/notifications",
    async (
      request: FastifyRequest<{ Querystring: PaginationQuery }>,
      reply: FastifyReply,
    ) => {
      try {
        const limit = Math.min(
          Math.max(Number(request.query.limit ?? 30), 1),
          100,
        );

        const offset = Math.max(Number(request.query.offset ?? 0), 0);

        if (!Number.isInteger(limit) || !Number.isInteger(offset)) {
          return reply.code(400).send({
            status: "error",
            message: "Invalid pagination values",
          });
        }

        const notifications = await getMyNotifications(
          request.user!.id,
          limit,
          offset,
        );

        return reply.send({
          status: "success",
          data: notifications,
        });
      } catch (error) {
        request.log.error(error, "Failed to fetch notifications");

        return reply.code(500).send({
          status: "error",
          message: "Unable to fetch notifications",
        });
      }
    },
  );

  // Get unread notification count
  app.get(
    "/notifications/unread-count",
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const count = await getUnreadNotificationCount(request.user!.id);

        return reply.send({
          status: "success",
          data: { unreadCount: count },
        });
      } catch (error) {
        request.log.error(error, "Failed to fetch unread count");

        return reply.code(500).send({
          status: "error",
          message: "Unable to fetch unread count",
        });
      }
    },
  );

  // Mark all notifications as read
  app.patch(
    "/notifications/read-all",
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const updatedCount = await markAllNotificationsAsRead(request.user!.id);

        return reply.send({
          status: "success",
          message: "All notifications marked as read",
          data: { updatedCount },
        });
      } catch (error) {
        request.log.error(error, "Failed to mark all notifications as read");

        return reply.code(500).send({
          status: "error",
          message: "Unable to update notifications",
        });
      }
    },
  );

  // Mark one notification as read
  app.patch<{ Params: NotificationParams }>(
    "/notifications/:id/read",
    async (request, reply) => {
      try {
        const notification = await markNotificationAsRead(
          request.params.id,
          request.user!.id,
        );

        return reply.send({
          status: "success",
          message: "Notification marked as read",
          data: notification,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : "";

        if (message === "Notification not found") {
          return reply.code(404).send({
            status: "error",
            message,
          });
        }

        request.log.error(error, "Failed to mark notification as read");

        return reply.code(500).send({
          status: "error",
          message: "Unable to update notification",
        });
      }
    },
  );

  // Delete notification
  app.delete<{ Params: NotificationParams }>(
    "/notifications/:id",
    async (request, reply) => {
      try {
        await deleteNotification(request.params.id, request.user!.id);

        return reply.send({
          status: "success",
          message: "Notification deleted successfully",
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : "";

        if (message === "Notification not found") {
          return reply.code(404).send({
            status: "error",
            message,
          });
        }

        request.log.error(error, "Failed to delete notification");

        return reply.code(500).send({
          status: "error",
          message: "Unable to delete notification",
        });
      }
    },
  );
}
