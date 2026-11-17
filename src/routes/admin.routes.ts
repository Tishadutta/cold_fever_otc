import type { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";

import {
  getAdminDashboardStats,
  getAdminCustomers,
  getAdminCustomerDetails,
  getAdminOrders,
  getAdminDeliveryPartners,
  getAdminDeliveryPartnerDetails,
  getAdminAssignableOrders,
  getAdminOrderDetails,
  cancelAdminOrder,
} from "../services/admin.service";

import { authenticate, authorizeRoles } from "../middleware/auth.middleware";
import { createAuditLog } from "../services/auditLog.service";
import { getAdminAnalytics, getAnalyticsCsv, toCsv, type AnalyticsFilters } from "../services/analytics.service";
interface PaginationQuery {
  limit?: string;
  offset?: string;
  search?: string;
  status?: string;
  paymentStatus?: string;
  dateFrom?: string;
  dateTo?: string;
  active?: string;
}

interface AnalyticsQuery { dateFrom?: string; dateTo?: string; category?: string; type?: string }

function getPagination(query: PaginationQuery) {
  const limit = Number(query.limit ?? 20);
  const offset = Number(query.offset ?? 0);

  if (
    !Number.isInteger(limit) ||
    !Number.isInteger(offset) ||
    limit < 1 ||
    limit > 100 ||
    offset < 0
  ) {
    return null;
  }

  return { limit, offset };
}

function isValidDate(value?: string) {
  if (!value) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export async function adminRoutes(app: FastifyInstance) {
  app.addHook("preHandler", authenticate);
  app.addHook("preHandler", authorizeRoles("admin"));
   app.addHook("onResponse", async (request, reply) => {
     try {
       if (!request.user?.id) return;

       const path = request.url.split("?")[0];
       const segments = path.split("/").filter(Boolean);

       await createAuditLog({
         userId: request.user.id,
         action: `${request.method} ${path}`,
         resource: segments[1] || "admin",
         resourceId: null,
         method: request.method,
         path,
         statusCode: reply.statusCode,
         ipAddress: request.ip,
         userAgent: request.headers["user-agent"] ?? null,
       });
     } catch (error) {
       request.log.error(error, "Admin audit logging failed");
     }
   }); 


  // Admin dashboard statistics
  app.get(
    "/admin/dashboard",
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const stats = await getAdminDashboardStats();

        return reply.send({
          status: "success",
          data: stats,
        });
      } catch (error) {
        request.log.error(error, "Admin dashboard database error");

        return reply.code(500).send({
          status: "error",
          message: "Unable to fetch dashboard statistics",
        });
      }
    },
  );

  // Customer management: list and search customers
  app.get<{ Querystring: PaginationQuery }>(
    "/admin/customers",
    async (request, reply) => {
      try {
        const pagination = getPagination(request.query);

        if (!pagination) {
          return reply.code(400).send({
            status: "error",
            message: "Invalid pagination values",
          });
        }

        const { dateFrom, dateTo, active, search } = request.query;
        if (!isValidDate(dateFrom) || !isValidDate(dateTo) || (dateFrom && dateTo && dateFrom > dateTo) ||
            (active && !["active", "inactive"].includes(active))) {
          return reply.code(400).send({ status: "error", message: "Invalid customer filters" });
        }
        const customers = await getAdminCustomers(pagination.limit, pagination.offset, { search, dateFrom, dateTo, active });

        return reply.send({
          status: "success",
          data: customers,
        });
      } catch (error) {
        app.log.error(error, "Admin customer listing error");

        return reply.code(500).send({
          status: "error",
          message: "Unable to fetch customers",
        });
      }
    },
  );

  app.get<{ Params: { id: string } }>("/admin/customers/:id", async (request, reply) => {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(request.params.id)) {
      return reply.code(400).send({ status: "error", message: "Invalid customer ID" });
    }
    try {
      const customer = await getAdminCustomerDetails(request.params.id);
      if (!customer) return reply.code(404).send({ status: "error", message: "Customer not found" });
      return reply.send({ status: "success", data: customer });
    } catch (error) {
      request.log.error(error, "Admin customer detail error");
      return reply.code(500).send({ status: "error", message: "Unable to fetch customer details" });
    }
  });

  app.get<{ Querystring: AnalyticsQuery }>("/admin/analytics", async (request, reply) => {
    const { dateFrom, dateTo, category } = request.query;
    const validCategories = ["cold", "fever", "combo", "general"];
    if (!isValidDate(dateFrom) || !isValidDate(dateTo) || (dateFrom && dateTo && dateFrom > dateTo) ||
        (category && !validCategories.includes(category))) {
      return reply.code(400).send({ status: "error", message: "Invalid analytics filters" });
    }
    try {
      const data = await getAdminAnalytics({ dateFrom, dateTo, category: category as AnalyticsFilters["category"] });
      return reply.send({ status: "success", data });
    } catch (error) {
      request.log.error(error, "Admin analytics query failed");
      return reply.code(500).send({ status: "error", message: "Unable to fetch analytics" });
    }
  });

  app.get<{ Querystring: AnalyticsQuery }>("/admin/analytics/export", async (request, reply) => {
    const { dateFrom, dateTo, category, type } = request.query;
    const validTypes = ["revenue", "orders", "products", "inventory", "delivery"];
    const validCategories = ["cold", "fever", "combo", "general"];
    if (!type || !validTypes.includes(type) || !isValidDate(dateFrom) || !isValidDate(dateTo) ||
        (dateFrom && dateTo && dateFrom > dateTo) || (category && !validCategories.includes(category))) {
      return reply.code(400).send({ status: "error", message: "Invalid analytics export filters" });
    }
    try {
      const result = await getAnalyticsCsv(type, { dateFrom, dateTo, category: category as AnalyticsFilters["category"] });
      return reply
        .type("text/csv; charset=utf-8")
        .header("Content-Disposition", `attachment; filename="cold-fever-${type}.csv"`)
        .send(toCsv(result.rows));
    } catch (error) {
      request.log.error(error, "Admin analytics export failed");
      return reply.code(500).send({ status: "error", message: "Unable to export analytics" });
    }
  });

  // Order oversight
  app.get<{ Querystring: PaginationQuery }>(
    "/admin/orders",
    async (request, reply) => {
      try {
        const pagination = getPagination(request.query);

        if (!pagination) {
          return reply.code(400).send({
            status: "error",
            message: "Invalid pagination values",
          });
        }

        const statuses = ["pending", "confirmed", "preparing", "out_for_delivery", "delivered", "cancelled"];
        const paymentStatuses = ["pending", "paid", "failed", "refunded"];
        const { status, paymentStatus, dateFrom, dateTo, search } = request.query;
        if ((status && !statuses.includes(status)) || (paymentStatus && !paymentStatuses.includes(paymentStatus)) ||
            !isValidDate(dateFrom) || !isValidDate(dateTo) ||
            (dateFrom && dateTo && dateFrom > dateTo)) {
          return reply.code(400).send({ status: "error", message: "Invalid order filters" });
        }

        const orders = await getAdminOrders(
          pagination.limit,
          pagination.offset,
          { status, paymentStatus, search, dateFrom, dateTo },
        );

        return reply.send({
          status: "success",
          data: orders,
        });
      } catch (error) {
        app.log.error(error, "Admin order listing error");

        return reply.code(500).send({
          status: "error",
          message: "Unable to fetch orders",
        });
      }
    },
  );

  app.get<{ Params: { id: string } }>("/admin/orders/:id", async (request, reply) => {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(request.params.id)) {
      return reply.code(400).send({ status: "error", message: "Invalid order ID" });
    }
    try {
      const order = await getAdminOrderDetails(request.params.id);
      if (!order) return reply.code(404).send({ status: "error", message: "Order not found" });
      return reply.send({ status: "success", data: order });
    } catch (error) {
      request.log.error(error, "Admin order detail error");
      return reply.code(500).send({ status: "error", message: "Unable to fetch order details" });
    }
  });

  app.patch<{ Params: { id: string }; Body: { note?: string } }>("/admin/orders/:id/cancel", async (request, reply) => {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(request.params.id)) {
      return reply.code(400).send({ status: "error", message: "Invalid order ID" });
    }
    if (request.body && (typeof request.body !== "object" || (request.body.note !== undefined && typeof request.body.note !== "string"))) {
      return reply.code(400).send({ status: "error", message: "Invalid cancellation note" });
    }
    try {
      const result = await cancelAdminOrder(request.params.id, request.user!.id, request.body?.note);
      return reply.send({ status: "success", message: "Order cancelled and reserved stock released", data: result });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to cancel order";
      return reply.code(message === "Order not found" ? 404 : 409).send({ status: "error", message });
    }
  });

  // Delivery partner oversight
  app.get(
    "/admin/delivery-partners",
    async (_request: FastifyRequest, reply: FastifyReply) => {
      try {
        const partners = await getAdminDeliveryPartners();

        return reply.send({
          status: "success",
          data: partners,
        });
      } catch (error) {
        app.log.error(error, "Admin delivery partner listing error");

        return reply.code(500).send({
          status: "error",
          message: "Unable to fetch delivery partners",
        });
      }
    },
  );

  app.get<{ Params: { userId: string } }>("/admin/delivery-partners/:userId", async (request, reply) => {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(request.params.userId)) {
      return reply.code(400).send({ status: "error", message: "Invalid delivery partner ID" });
    }
    try {
      const partner = await getAdminDeliveryPartnerDetails(request.params.userId);
      if (!partner) return reply.code(404).send({ status: "error", message: "Delivery partner not found" });
      return reply.send({ status: "success", data: partner });
    } catch (error) {
      request.log.error(error, "Admin delivery partner detail error");
      return reply.code(500).send({ status: "error", message: "Unable to fetch delivery partner details" });
    }
  });

  app.get("/admin/delivery-assignable-orders", async (request, reply) => {
    try {
      return reply.send({ status: "success", data: await getAdminAssignableOrders() });
    } catch (error) {
      request.log.error(error, "Assignable delivery orders query failed");
      return reply.code(500).send({ status: "error", message: "Unable to fetch assignable orders" });
    }
  });
}
