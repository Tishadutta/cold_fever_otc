import type { FastifyInstance } from "fastify";
import { authenticate, authorizeAnalystPermission, authorizeRoles } from "../middleware/auth.middleware";
import {
  analystDashboard, listAnalystProducts, getAnalystProduct, createAnalystProduct,
  updateAnalystProduct, submitAnalystProduct, reviewProduct, listReviewProducts,
  createAnalystAccount, listAnalystAccounts, updateAnalystAccount, analystProfile,
  listInventory, adjustAnalystInventory, inventoryHistory, previewCSV, commitCSV,
  saveProductImage, readProductImage, analystReports, listImportRuns, adminAnalystActivity, listMySubmissions,
} from "../services/analyst.service";
import { pool } from "../db";
import { addStoreInventory } from "../services/inventory.service";

const uuid = "^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$";
const analyst = [authenticate, authorizeRoles("analyst")];
const catalog = [...analyst, authorizeAnalystPermission("catalog")];
const imports = [...analyst, authorizeAnalystPermission("imports")];
const inventoryPermission = [...analyst, authorizeAnalystPermission("inventory")];
const reportsPermission = [...analyst, authorizeAnalystPermission("reports")];
const admin = [authenticate, authorizeRoles("admin")];
const reviewer = [authenticate, authorizeRoles("admin", "pharmacist")];
const productSchema = {
  type: "object", additionalProperties: false,
  properties: {
    name: { type: "string", minLength: 1, maxLength: 150 }, category: { type: "string", enum: ["cold", "fever", "combo", "general"] },
    description: { type: ["string", "null"], maxLength: 12000 }, price: { type: ["string", "number"] }, stock: { type: "integer", minimum: 0 },
    brand: { type: ["string", "null"], maxLength: 150 }, manufacturer: { type: ["string", "null"], maxLength: 180 },
    sku: { type: ["string", "null"], maxLength: 80 }, barcode: { type: ["string", "null"], maxLength: 80 }, dosage_form: { type: ["string", "null"], maxLength: 100 },
    strength: { type: ["string", "null"], maxLength: 100 }, composition: { type: ["string", "null"], maxLength: 12000 }, pack_size: { type: ["string", "null"], maxLength: 100 },
    mrp: { type: ["string", "number", "null"] }, storage_instructions: { type: ["string", "null"], maxLength: 12000 },
    expiry_date: { type: ["string", "null"], format: "date" }, safety_information: { type: ["string", "null"], maxLength: 12000 },
    image_url: { type: ["string", "null"], maxLength: 255 },
  },
};

function replyError(reply: { code: (status: number) => { send: (body: object) => unknown } }, error: unknown, fallback: string) {
  const message = error instanceof Error ? error.message : fallback;
  const code = message.includes("not found") ? 404 : message.includes("already exists") || message.includes("duplicate key") ? 409 : message.includes("permission") || message.includes("own") ? 403 : 400;
  return reply.code(code).send({ status: "error", message });
}

export async function analystRoutes(app: FastifyInstance) {
  app.get("/analyst/profile", { preHandler: analyst }, async (request, reply) => {
    const profile = await analystProfile(request.user!.id);
    if (!profile) return reply.code(404).send({ status: "error", message: "Analyst profile unavailable" });
    return reply.send({ status: "success", data: profile });
  });
  app.get("/analyst/dashboard", { preHandler: reportsPermission }, async (_request, reply) => {
    try { return reply.send({ status: "success", data: await analystDashboard() }); }
    catch (error) { app.log.error(error, "Analyst dashboard failed"); return reply.code(500).send({ status: "error", message: "Unable to load analyst dashboard" }); }
  });
  app.get<{ Querystring: { limit?: string; offset?: string; search?: string; category?: string; status?: string; sort?: string; direction?: string } }>("/analyst/products", { preHandler: catalog }, async (request, reply) => {
    const q = request.query; const limit = Number(q.limit || 20), offset = Number(q.offset || 0);
    if (!Number.isInteger(limit) || limit < 1 || limit > 100 || !Number.isInteger(offset) || offset < 0 || (q.category && !["cold", "fever", "combo", "general"].includes(q.category)) || (q.status && !["draft", "pending_approval", "approved", "published", "rejected", "archived"].includes(q.status))) return reply.code(400).send({ status: "error", message: "Invalid catalog filters" });
    try { return reply.send({ status: "success", ...await listAnalystProducts(request.user!.id, { limit, offset, search: q.search?.slice(0, 120), category: q.category, status: q.status, sort: q.sort, direction: q.direction }) }); }
    catch (error) { app.log.error(error, "Analyst catalog failed"); return reply.code(500).send({ status: "error", message: "Unable to load analyst catalog" }); }
  });
  app.post<{ Body: Record<string, unknown> }>("/analyst/products", { preHandler: catalog, schema: { body: productSchema } }, async (request, reply) => {
    try { return reply.code(201).send({ status: "success", data: await createAnalystProduct(request.user!.id, request.body) }); }
    catch (error) { return replyError(reply, error, "Unable to create product"); }
  });
  app.get<{ Params: { id: string } }>("/analyst/products/:id", { preHandler: catalog, schema: { params: { type: "object", required: ["id"], properties: { id: { type: "string", pattern: uuid } } } } }, async (request, reply) => {
    try { return reply.send({ status: "success", data: await getAnalystProduct(request.params.id, request.user!.id) }); }
    catch (error) { return replyError(reply, error, "Unable to fetch product"); }
  });
  app.patch<{ Params: { id: string }; Body: Record<string, unknown> }>("/analyst/products/:id", { preHandler: catalog, schema: { params: { type: "object", required: ["id"], properties: { id: { type: "string", pattern: uuid } } }, body: { ...productSchema, minProperties: 1 } } }, async (request, reply) => {
    try { return reply.send({ status: "success", data: await updateAnalystProduct(request.user!.id, request.params.id, request.body) }); }
    catch (error) { return replyError(reply, error, "Unable to update product"); }
  });
  app.post<{ Params: { id: string } }>("/analyst/products/:id/submit", { preHandler: catalog }, async (request, reply) => {
    try { return reply.send({ status: "success", message: "Submitted for approval", data: await submitAnalystProduct(request.user!.id, request.params.id) }); }
    catch (error) { return replyError(reply, error, "Unable to submit product"); }
  });
  app.get<{ Querystring: { status?: string } }>("/admin/product-submissions", { preHandler: reviewer }, async (request, reply) => {
    const status = request.query.status || "pending_approval";
    if (!["pending_approval", "approved", "rejected", "draft"].includes(status)) return reply.code(400).send({ status: "error", message: "Invalid review status" });
    return reply.send({ status: "success", data: await listReviewProducts(status) });
  });
  app.get("/analyst/submissions", { preHandler: analyst }, async (request, reply) => {
    try { return reply.send({ status: "success", data: await listMySubmissions(request.user!.id) }); }
    catch (error) { request.log.error(error); return reply.code(500).send({ status: "error", message: "Unable to load submissions" }); }
  });
  app.patch<{ Params: { id: string }; Body: { action: "approve" | "reject" | "corrections" | "publish"; note?: string } }>("/admin/product-submissions/:id", { preHandler: reviewer, schema: { params: { type: "object", required: ["id"], properties: { id: { type: "string", pattern: uuid } } }, body: { type: "object", additionalProperties: false, required: ["action"], properties: { action: { type: "string", enum: ["approve", "reject", "corrections", "publish"] }, note: { type: "string", maxLength: 1000 } } } } }, async (request, reply) => {
    try { return reply.send({ status: "success", data: await reviewProduct(request.user!.id, request.params.id, request.body.action, request.body.note) }); }
    catch (error) { return replyError(reply, error, "Unable to review product"); }
  });
  app.get<{ Params: { storeId: string } }>("/analyst/stores/:storeId/inventory", { preHandler: inventoryPermission }, async (request, reply) => {
    if (!new RegExp(uuid, "i").test(request.params.storeId)) return reply.code(400).send({ status: "error", message: "Invalid store ID" });
    try { return reply.send({ status: "success", data: await listInventory(request.params.storeId) }); }
    catch (error) { app.log.error(error); return reply.code(500).send({ status: "error", message: "Unable to load store inventory" }); }
  });
    app.post<{ Params: { storeId: string; productId: string } }>(
      "/analyst/stores/:storeId/inventory/:productId",
      {
        preHandler: inventoryPermission,
        schema: {
          params: {
            type: "object",
            required: ["storeId", "productId"],
            properties: {
              storeId: { type: "string", pattern: uuid },
              productId: { type: "string", pattern: uuid },
            },
          },
        },
      },
      async (request, reply) => {
        try {
          const data = await addStoreInventory({
            storeId: request.params.storeId,
            productId: request.params.productId,
          });
          return reply.code(201).send({ status: "success", data });
        } catch (error) {
          return replyError(reply, error, "Unable to create inventory");
        }
      },
    );
  app.patch<{ Params: { storeId: string; productId: string }; Body: { quantityChange: number; note?: string } }>("/analyst/stores/:storeId/inventory/:productId", { preHandler: inventoryPermission, schema: { params: { type: "object", required: ["storeId", "productId"], properties: { storeId: { type: "string", pattern: uuid }, productId: { type: "string", pattern: uuid } } }, body: { type: "object", additionalProperties: false, required: ["quantityChange"], properties: { quantityChange: { type: "integer", minimum: -100000, maximum: 100000, not: { const: 0 } }, note: { type: "string", maxLength: 500 } } } } }, async (request, reply) => {
    try { return reply.send({ status: "success", data: await adjustAnalystInventory(request.user!.id, request.params.storeId, request.params.productId, request.body.quantityChange, request.body.note) }); }
    catch (error) { return replyError(reply, error, "Unable to adjust inventory"); }
  });
  app.get<{ Querystring: { limit?: string; offset?: string } }>("/analyst/inventory/history", { preHandler: inventoryPermission }, async (request, reply) => {
    const limit = Math.min(100, Math.max(1, Number(request.query.limit) || 30)), offset = Math.max(0, Number(request.query.offset) || 0);
    try { return reply.send({ status: "success", data: await inventoryHistory(limit, offset) }); }
    catch (error) { app.log.error(error); return reply.code(500).send({ status: "error", message: "Unable to load inventory history" }); }
  });
  app.get<{ Querystring: { storeId?: string } }>("/analyst/inventory/export", { preHandler: inventoryPermission }, async (request, reply) => {
    const storeId = request.query.storeId;
    if (!storeId || !new RegExp(uuid, "i").test(storeId)) return reply.code(400).send({ status: "error", message: "A valid storeId is required" });
    try { const rows = await listInventory(storeId); const csv = ["product_id,name,sku,category,available_stock,reserved_stock,expiry_date", ...rows.map(row => [row.product_id,row.name,row.sku,row.category,row.available_stock,row.reserved_stock,row.expiry_date].map(v => `"${String(v ?? "").replaceAll('"','""')}"`).join(","))].join("\r\n"); return reply.type("text/csv; charset=utf-8").header("Content-Disposition", "attachment; filename=store-inventory.csv").send(csv); }
    catch (error) { request.log.error(error); return reply.code(500).send({ status: "error", message: "Unable to export inventory" }); }
  });
  app.post<{ Body: { csv: string } }>("/analyst/import/preview", { preHandler: imports, bodyLimit: 2_300_000, schema: { body: { type: "object", additionalProperties: false, required: ["csv"], properties: { csv: { type: "string", maxLength: 2_000_000 } } } } }, async (request, reply) => {
    try { return reply.send({ status: "success", data: await previewCSV(request.body.csv) }); }
    catch (error) { return replyError(reply, error, "Unable to validate CSV"); }
  });
  app.post<{ Body: { csv: string; filename?: string } }>("/analyst/import/commit", { preHandler: imports, bodyLimit: 2_300_000, schema: { body: { type: "object", additionalProperties: false, required: ["csv"], properties: { csv: { type: "string", maxLength: 2_000_000 }, filename: { type: "string", maxLength: 255 } } } } }, async (request, reply) => {
    try { return reply.code(201).send({ status: "success", data: await commitCSV(request.user!.id, request.body.csv, request.body.filename) }); }
    catch (error) { return replyError(reply, error, "Unable to import CSV"); }
  });
  app.get("/analyst/import/history", { preHandler: imports }, async (request, reply) => {
    try { return reply.send({ status: "success", data: await listImportRuns(request.user!.id) }); }
    catch (error) { request.log.error(error); return reply.code(500).send({ status: "error", message: "Unable to load import history" }); }
  });
  app.post<{ Body: { dataUrl: string } }>("/analyst/uploads/product-image", { preHandler: catalog, bodyLimit: 7 * 1024 * 1024, schema: { body: { type: "object", additionalProperties: false, required: ["dataUrl"], properties: { dataUrl: { type: "string", maxLength: 7_000_000 } } } } }, async (request, reply) => {
    try { return reply.code(201).send({ status: "success", data: await saveProductImage(request.body.dataUrl) }); }
    catch (error) { return replyError(reply, error, "Unable to save image"); }
  });
  app.get<{ Params: { filename: string } }>("/uploads/products/:filename", async (request, reply) => {
    try { const image = await readProductImage(request.params.filename); return reply.type(image.type).header("Cache-Control", "public, max-age=31536000, immutable").send(image.bytes); }
    catch { return reply.code(404).send({ status: "error", message: "Image not found" }); }
  });
  app.get<{ Querystring: { dateFrom?: string; dateTo?: string; analystId?: string; category?: string; format?: string } }>("/analyst/reports", { preHandler: reportsPermission }, async (request, reply) => {
    const { dateFrom, dateTo, analystId, category } = request.query;
    if ((dateFrom && !/^\d{4}-\d{2}-\d{2}$/.test(dateFrom)) || (dateTo && !/^\d{4}-\d{2}-\d{2}$/.test(dateTo)) || (dateFrom && dateTo && dateFrom > dateTo) || (category && !["cold","fever","combo","general"].includes(category))) return reply.code(400).send({ status: "error", message: "Invalid report filters" });
    try { const data = await analystReports(dateFrom, dateTo, analystId, category); if (request.query.format === "csv") { const csv = ["analyst,products_added,products_updated,approvals,rejections", ...data.map(r => [r.analyst_name,r.products_added,r.products_updated,r.approvals,r.rejections].map(x => `"${String(x ?? "").replaceAll('"','""')}"`).join(","))].join("\r\n"); return reply.type("text/csv").header("Content-Disposition", "attachment; filename=analyst-performance.csv").send(csv); } return reply.send({ status: "success", data }); }
    catch (error) { app.log.error(error); return reply.code(500).send({ status: "error", message: "Unable to load analyst reports" }); }
  });
  app.get("/analyst/activity", { preHandler: analyst }, async (request, reply) => {
    try { const rows = await pool.query(`SELECT h.*,p.name AS product_name,u.name AS actor_name FROM product_status_history h LEFT JOIN products p ON p.id=h.product_id LEFT JOIN users u ON u.id=h.actor_user_id WHERE h.actor_user_id=$1::uuid ORDER BY h.created_at DESC LIMIT 100`, [request.user!.id]); return reply.send({ status: "success", data: rows.rows }); }
    catch (error) { request.log.error(error); return reply.code(500).send({ status: "error", message: "Unable to load activity" }); }
  });
  app.get("/admin/analysts", { preHandler: admin }, async (_request, reply) => {
    try { return reply.send({ status: "success", data: await listAnalystAccounts() }); }
    catch (error) { app.log.error(error); return reply.code(500).send({ status: "error", message: "Unable to list analysts" }); }
  });
  app.get<{ Querystring: { limit?: string; offset?: string } }>("/admin/analyst-activity", { preHandler: admin }, async (request, reply) => {
    const limit = Math.min(100, Math.max(1, Number(request.query.limit) || 50)), offset = Math.max(0, Number(request.query.offset) || 0);
    try { return reply.send({ status: "success", data: await adminAnalystActivity(limit, offset) }); }
    catch (error) { request.log.error(error); return reply.code(500).send({ status: "error", message: "Unable to load analyst activity" }); }
  });
  app.post<{ Body: { name: string; email: string; phone: string; password: string } }>("/admin/analysts", { preHandler: admin, schema: { body: { type: "object", additionalProperties: false, required: ["name", "email", "phone", "password"], properties: { name: { type: "string", minLength: 2, maxLength: 100 }, email: { type: "string", format: "email", maxLength: 255 }, phone: { type: "string", pattern: "^[0-9]{10,15}$" }, password: { type: "string", minLength: 8, maxLength: 72 } } } } }, async (request, reply) => {
    try { return reply.code(201).send({ status: "success", data: await createAnalystAccount(request.body) }); }
    catch (error) { return replyError(reply, error, "Unable to create analyst"); }
  });
  app.patch<{ Params: { id: string }; Body: { isActive?: boolean; permissions?: Record<string, boolean> } }>("/admin/analysts/:id", { preHandler: admin, schema: { params: { type: "object", required: ["id"], properties: { id: { type: "string", pattern: uuid } } }, body: { type: "object", additionalProperties: false, minProperties: 1, properties: { isActive: { type: "boolean" }, permissions: { type: "object", additionalProperties: false, properties: { catalog: { type: "boolean" }, inventory: { type: "boolean" }, imports: { type: "boolean" }, reports: { type: "boolean" } } } } } } }, async (request, reply) => {
    try { return reply.send({ status: "success", data: await updateAnalystAccount(request.params.id, request.body) }); }
    catch (error) { return replyError(reply, error, "Unable to update analyst"); }
  });
}
