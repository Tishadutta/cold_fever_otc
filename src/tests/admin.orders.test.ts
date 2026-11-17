import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { FastifyInstance } from "fastify";
import jwt from "jsonwebtoken";
import { buildServer } from "../server";

describe("admin order management routes", () => {
  let app: FastifyInstance;
  const orderId = "22222222-2222-4222-8222-222222222222";
  const adminToken = () => jwt.sign({ role: "admin" }, process.env.JWT_SECRET!, { subject: "admin-order-test", expiresIn: "1h", algorithm: "HS256" });

  before(async () => {
    process.env.JWT_SECRET ??= "cold-fever-test-secret-only";
    app = await buildServer({ logger: false });
  });
  after(async () => { await app.close(); });

  it("protects order list, details, and cancellation with admin authorization", async () => {
    assert.equal((await app.inject({ method: "GET", url: "/admin/orders" })).statusCode, 401);
    assert.equal((await app.inject({ method: "GET", url: `/admin/orders/${orderId}` })).statusCode, 401);
    assert.equal((await app.inject({ method: "PATCH", url: `/admin/orders/${orderId}/cancel` })).statusCode, 401);
    const customer = jwt.sign({ role: "customer" }, process.env.JWT_SECRET!, { subject: "customer-order-test", expiresIn: "1h", algorithm: "HS256" });
    assert.equal((await app.inject({ method: "GET", url: "/admin/orders", headers: { authorization: `Bearer ${customer}` } })).statusCode, 403);
  });

  it("rejects invalid order list filters and order IDs", async () => {
    const headers = { authorization: `Bearer ${adminToken()}` };
    assert.equal((await app.inject({ method: "GET", url: "/admin/orders?status=unknown", headers })).statusCode, 400);
    assert.equal((await app.inject({ method: "GET", url: "/admin/orders?dateFrom=2026-02-31", headers })).statusCode, 400);
    assert.equal((await app.inject({ method: "GET", url: "/admin/orders?dateFrom=2026-11-10&dateTo=2026-11-01", headers })).statusCode, 400);
    assert.equal((await app.inject({ method: "GET", url: "/admin/orders/not-a-uuid", headers })).statusCode, 400);
    assert.equal((await app.inject({ method: "PATCH", url: "/admin/orders/not-a-uuid/cancel", headers })).statusCode, 400);
  });

  it("protects customer management and validates its filters", async () => {
    assert.equal((await app.inject({ method: "GET", url: "/admin/customers" })).statusCode, 401);
    const headers = { authorization: `Bearer ${adminToken()}` };
    assert.equal((await app.inject({ method: "GET", url: "/admin/customers?active=unknown", headers })).statusCode, 400);
    assert.equal((await app.inject({ method: "GET", url: "/admin/customers?dateFrom=2026-02-30", headers })).statusCode, 400);
    assert.equal((await app.inject({ method: "GET", url: "/admin/customers/not-a-uuid", headers })).statusCode, 400);
  });

  it("protects delivery partner details and assignment order listing", async () => {
    assert.equal((await app.inject({ method: "GET", url: "/admin/delivery-partners" })).statusCode, 401);
    assert.equal((await app.inject({ method: "GET", url: "/admin/delivery-assignable-orders" })).statusCode, 401);
    const headers = { authorization: `Bearer ${adminToken()}` };
    assert.equal((await app.inject({ method: "GET", url: "/admin/delivery-partners/not-a-uuid", headers })).statusCode, 400);
  });

  it("protects analytics and rejects unsupported report filters", async () => {
    assert.equal((await app.inject({ method: "GET", url: "/admin/analytics" })).statusCode, 401);
    const headers = { authorization: `Bearer ${adminToken()}` };
    assert.equal((await app.inject({ method: "GET", url: "/admin/analytics?category=unknown", headers })).statusCode, 400);
    assert.equal((await app.inject({ method: "GET", url: "/admin/analytics?dateFrom=2026-02-31", headers })).statusCode, 400);
    assert.equal((await app.inject({ method: "GET", url: "/admin/analytics/export?type=unknown", headers })).statusCode, 400);
  });

  it("lists database orders and returns 404 for an unknown order", { skip: !process.env.ADMIN_ORDER_TEST_DATABASE_URL }, async () => {
    const headers = { authorization: `Bearer ${adminToken()}` };
    const response = await app.inject({ method: "GET", url: "/admin/orders?limit=1&offset=0&search=&status=&paymentStatus=&dateFrom=&dateTo=", headers });
    assert.equal(response.statusCode, 200, response.body);
    assert.ok(Array.isArray(response.json().data));
    const detail = await app.inject({ method: "GET", url: `/admin/orders/${orderId}`, headers });
    assert.equal(detail.statusCode, 404);
    const cancel = await app.inject({ method: "PATCH", url: `/admin/orders/${orderId}/cancel`, headers, payload: { note: "Test" } });
    assert.equal(cancel.statusCode, 404);
  });

  it("returns customers with database activity metrics", { skip: !process.env.ADMIN_ORDER_TEST_DATABASE_URL }, async () => {
    const headers = { authorization: `Bearer ${adminToken()}` };
    const response = await app.inject({ method: "GET", url: "/admin/customers?limit=2&offset=0&search=&active=&dateFrom=&dateTo=", headers });
    assert.equal(response.statusCode, 200, response.body);
    assert.ok(Array.isArray(response.json().data));
    if (response.json().data.length) {
      assert.equal(typeof response.json().data[0].order_count, "number");
      assert.ok("total_paid" in response.json().data[0]);
    }
    const unknownCustomer = await app.inject({ method: "GET", url: "/admin/customers/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", headers });
    assert.equal(unknownCustomer.statusCode, 404);
  });

  it("loads partner activity and eligible assignment orders from the database", { skip: !process.env.ADMIN_ORDER_TEST_DATABASE_URL }, async () => {
    const headers = { authorization: `Bearer ${adminToken()}` };
    const partners = await app.inject({ method: "GET", url: "/admin/delivery-partners", headers });
    assert.equal(partners.statusCode, 200, partners.body);
    assert.ok(Array.isArray(partners.json().data));
    const eligible = await app.inject({ method: "GET", url: "/admin/delivery-assignable-orders", headers });
    assert.equal(eligible.statusCode, 200, eligible.body);
    assert.ok(Array.isArray(eligible.json().data));
    const unknownPartner = await app.inject({ method: "GET", url: "/admin/delivery-partners/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", headers });
    assert.equal(unknownPartner.statusCode, 404);
  });

  it("returns real analytics and CSV reports from the database", { skip: !process.env.ADMIN_ORDER_TEST_DATABASE_URL }, async () => {
    const headers = { authorization: `Bearer ${adminToken()}` };
    const data = await app.inject({ method: "GET", url: "/admin/analytics?dateFrom=2026-01-01&dateTo=2026-12-31", headers });
    assert.equal(data.statusCode, 200, data.body);
    const body = data.json().data;
    assert.equal(typeof body.summary.revenue, "string");
    assert.ok(Array.isArray(body.revenueTrend));
    assert.ok(Array.isArray(body.orderTrend));
    assert.ok(Array.isArray(body.productPerformance));
    assert.ok(Array.isArray(body.inventory));
    assert.ok(Array.isArray(body.customerTrend));
    assert.ok(Array.isArray(body.delivery.statuses));
    for (const type of ["revenue", "orders", "products", "inventory", "delivery"]) {
      const csv = await app.inject({ method: "GET", url: `/admin/analytics/export?type=${type}&dateFrom=2026-01-01&dateTo=2026-12-31`, headers });
      assert.equal(csv.statusCode, 200, `${type}: ${csv.body}`);
      assert.match(String(csv.headers["content-type"]), /text\/csv/);
    }
  });
});
