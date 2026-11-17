import type { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";

import { authenticate, authorizeRoles } from "../middleware/auth.middleware";

import {
  createAuditLog,
  getAuditLogs,
  getAuditLogCount,
} from "../services/auditLog.service";



interface AuditQuery {
  limit?: string;
  offset?: string;
  action?: string;
  resource?: string;
}

export async function auditLogRoutes(app: FastifyInstance) {
  app.addHook("preHandler", authenticate);
  app.addHook("preHandler", authorizeRoles("admin"));

  // Automatically record admin API activity.
  app.addHook("onResponse", async (request, reply) => {
    try {
      const user = request.user;

      if (!user?.id) return;

      const path = request.url.split("?")[0];
      const segments = path.split("/").filter(Boolean);

      const resource = segments[1] || "admin";
      const resourceId =
        segments.length > 2 && /^[0-9a-f-]{36}$/i.test(segments[2])
          ? segments[2]
          : null;

      await createAuditLog({
        userId: user.id,
        action: `${request.method} ${path}`,
        resource,
        resourceId,
        method: request.method,
        path,
        statusCode: reply.statusCode,
        ipAddress: request.ip,
        userAgent: request.headers["user-agent"] ?? null,
      });
    } catch (error) {
      request.log.error(error, "Failed to record admin audit log");
    }
  });

  // Retrieve audit logs.
  app.get(
    "/admin/audit-logs",
    async (
      request: FastifyRequest<{ Querystring: AuditQuery }>,
      reply: FastifyReply,
    ) => {
      try {
        const limit = Math.min(
          Math.max(Number(request.query.limit) || 30, 1),
          100,
        );

        const offset = Math.max(Number(request.query.offset) || 0, 0);

        const action = request.query.action?.trim() || undefined;
        const resource = request.query.resource?.trim() || undefined;

        const [logs, total] = await Promise.all([
          getAuditLogs(limit, offset, action, resource),
          getAuditLogCount(action, resource),
        ]);

        return reply.send({
          status: "success",
          data: logs,
          pagination: {
            total,
            limit,
            offset,
            hasMore: offset + logs.length < total,
          },
        });
      } catch (error) {
        request.log.error(error, "Admin audit log retrieval failed");

        return reply.code(500).send({
          status: "error",
          message: "Unable to fetch audit logs",
        });
      }
    },
  );
}
