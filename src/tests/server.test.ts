import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { FastifyInstance } from "fastify";
import jwt from "jsonwebtoken";
import { buildServer } from "../server";

describe("Cold Fever OTC API", () => {
  let app: FastifyInstance;

  before(async () => {
    process.env.JWT_SECRET ??= "cold-fever-test-secret-only";

    app = await buildServer({ logger: false });
  });

  after(async () => {
    await app.close();
  });

  it("GET /health should return HTTP 200", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/health",
    });

    assert.equal(response.statusCode, 200);

    const body = response.json<{
      status: string;
      message: string;
      timestamp: string;
    }>();

    assert.equal(body.status, "ok");
    assert.equal(body.message, "Cold Fever OTC API is running");
    assert.ok(Date.parse(body.timestamp));
  });

  it("validates address coordinates before checking coverage", async () => {
    const missing = await app.inject({ method: "GET", url: "/delivery/serviceability" });
    assert.equal(missing.statusCode, 400);
    const invalid = await app.inject({ method: "GET", url: "/delivery/serviceability?latitude=91&longitude=0" });
    assert.equal(invalid.statusCode, 400);
  });

  it("keeps customer inventory preflight behind customer authentication", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/stores/11111111-1111-4111-8111-111111111111/availability",
      payload: { items: [{ productId: "22222222-2222-4222-8222-222222222222", quantity: 1 }] },
    });
    assert.equal(response.statusCode, 401);
  });

  it("allows the checkout idempotency key through CORS preflight", async () => {
    const response = await app.inject({
      method: "OPTIONS",
      url: "/orders",
      headers: {
        origin: "http://localhost:5173",
        "access-control-request-method": "POST",
        "access-control-request-headers": "authorization,content-type,idempotency-key",
      },
    });
    assert.equal(response.statusCode, 204);
    assert.match(String(response.headers["access-control-allow-headers"]), /idempotency-key/i);
  });

  it("GET /admin/dashboard should reject requests without a token", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/admin/dashboard",
    });

    assert.equal(response.statusCode, 401);
    assert.equal(response.json().status, "error");
  });

  it("GET /admin/dashboard should reject an invalid token", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/admin/dashboard",
      headers: {
        authorization: "Bearer invalid.test.token",
      },
    });

    assert.equal(response.statusCode, 401);
    assert.equal(response.json().status, "error");
  });

  it("should include security headers", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/health",
    });

    assert.equal(response.headers["x-content-type-options"], "nosniff");
  });
  it("should return a consistent JSON response for unknown routes", async () => {
    const response = await app.inject({ method: "GET", url: "/route-that-does-not-exist" });
    assert.equal(response.statusCode, 404);
    assert.deepEqual(response.json(), { status: "error", message: "Route not found" });
  });
  it("should return a generic validation error for invalid auth payloads", async () => {
    const response = await app.inject({ method: "POST", url: "/auth/login", payload: { email: "invalid", password: "short" } });
    assert.equal(response.statusCode, 400);
    assert.deepEqual(response.json(), { status: "error", message: "Request validation failed" });
  });
  it("should reject a customer attempting to access admin APIs", async () => {
    const token = jwt.sign(
      {
        role: "customer",
      },
      process.env.JWT_SECRET!,
      {
        subject: "test-customer-id",
        expiresIn: "1h",
        algorithm: "HS256",
      },
    );

    const response = await app.inject({
      method: "GET",
      url: "/admin/dashboard",
      headers: {
        authorization: `Bearer ${token}`,
      },
    });

    assert.equal(response.statusCode, 403);
  });

  it("should reject tokens containing an unauthorized role", async () => {
    const token = jwt.sign(
      {
        role: "superadmin",
      },
      process.env.JWT_SECRET!,
      {
        subject: "test-user-id",
        expiresIn: "1h",
        algorithm: "HS256",
      },
    );

    const response = await app.inject({
      method: "GET",
      url: "/admin/dashboard",
      headers: {
        authorization: `Bearer ${token}`,
      },
    });

    assert.equal(response.statusCode, 401);
  });

  it("should reject expired JWT tokens", async () => {
    const token = jwt.sign(
      {
        role: "admin",
      },
      process.env.JWT_SECRET!,
      {
        subject: "test-admin-id",
        expiresIn: -10,
        algorithm: "HS256",
      },
    );

    const response = await app.inject({
      method: "GET",
      url: "/admin/dashboard",
      headers: {
        authorization: `Bearer ${token}`,
      },
    });

    assert.equal(response.statusCode, 401);
  });
  it("GET /admin/dashboard should return statistics for an authenticated admin", async () => {
  const token = jwt.sign(
    { role: "admin" },
    process.env.JWT_SECRET!,
    {
      subject: "test-admin-id",
      expiresIn: "1h",
      algorithm: "HS256",
    },
  );

  const response = await app.inject({
    method: "GET",
    url: "/admin/dashboard",
    headers: {
      authorization: `Bearer ${token}`,
    },
  });

  assert.equal(
    response.statusCode,
    200,
    `Dashboard response: ${response.body}`,
  );

  const body = response.json();

  assert.equal(body.status, "success");
  assert.ok(body.data);
  assert.equal(typeof body.data.total_customers, "number");
  assert.equal(typeof body.data.active_products, "number");
  assert.equal(typeof body.data.total_orders, "number");
});

  // PRODUCT API TESTS

  it("GET /products/:id should reject an invalid product ID", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/products/invalid-id",
    });

    assert.equal(response.statusCode, 400);
    assert.equal(response.json().status, "error");
    assert.equal(response.json().message, "Invalid product ID format");
  });

  it("POST /products should reject requests without authentication", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/products",
      payload: {
        name: "Test Relief Pack",
        price: "199.00",
        stock: 10,
      },
    });

    assert.equal(response.statusCode, 401);
  });

  it("POST /products should reject customers", async () => {
    const token = jwt.sign({ role: "customer" }, process.env.JWT_SECRET!, {
      subject: "test-customer-id",
      expiresIn: "1h",
      algorithm: "HS256",
    });

    const response = await app.inject({
      method: "POST",
      url: "/products",
      headers: {
        authorization: `Bearer ${token}`,
      },
      payload: {
        name: "Test Relief Pack",
        price: "199.00",
        stock: 10,
      },
    });

    assert.equal(response.statusCode, 403);
  });

  it("POST /products should reject an invalid product price", async () => {
    const token = jwt.sign({ role: "admin" }, process.env.JWT_SECRET!, {
      subject: "test-admin-id",
      expiresIn: "1h",
      algorithm: "HS256",
    });

    const response = await app.inject({
      method: "POST",
      url: "/products",
      headers: {
        authorization: `Bearer ${token}`,
      },
      payload: {
        name: "Test Relief Pack",
        price: "0",
        stock: 10,
      },
    });

    assert.equal(response.statusCode, 400);
  });

  it("POST /products should reject negative stock", async () => {
    const token = jwt.sign({ role: "admin" }, process.env.JWT_SECRET!, {
      subject: "test-admin-id",
      expiresIn: "1h",
      algorithm: "HS256",
    });

    const response = await app.inject({
      method: "POST",
      url: "/products",
      headers: {
        authorization: `Bearer ${token}`,
      },
      payload: {
        name: "Test Relief Pack",
        price: "199.00",
        stock: -5,
      },
    });

    assert.equal(response.statusCode, 400);
  });
  // INVENTORY API TESTS

  const testStoreId = "11111111-1111-4111-8111-111111111111";
  const testProductId = "22222222-2222-4222-8222-222222222222";

  it("GET inventory should reject unauthenticated requests", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/stores/${testStoreId}/inventory`,
    });

    assert.equal(response.statusCode, 401);
  });

  it("GET inventory should reject an invalid store ID", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/stores/invalid-id/inventory",
    });

    assert.equal(response.statusCode, 400);
  });

  it("PATCH stock should reject unauthenticated requests", async () => {
    const response = await app.inject({
      method: "PATCH",
      url: `/stores/${testStoreId}/inventory/${testProductId}/stock`,
      payload: { quantityChange: 5 },
    });

    assert.equal(response.statusCode, 401);
  });

  it("PATCH stock should reject a zero quantity change", async () => {
    const response = await app.inject({
      method: "PATCH",
      url: `/stores/${testStoreId}/inventory/${testProductId}/stock`,
      payload: { quantityChange: 0 },
    });

    assert.equal(response.statusCode, 400);
  });

  it("POST reserve should reject unauthenticated requests", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/stores/${testStoreId}/inventory/${testProductId}/reserve`,
      payload: { quantity: 5 },
    });

    assert.equal(response.statusCode, 401);
  });

  it("POST reserve should reject zero quantity", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/stores/${testStoreId}/inventory/${testProductId}/reserve`,
      payload: { quantity: 0 },
    });

    assert.equal(response.statusCode, 400);
  });

  it("POST release should reject unauthenticated requests", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/stores/${testStoreId}/inventory/${testProductId}/release`,
      payload: { quantity: 5 },
    });

    assert.equal(response.statusCode, 401);
  });

  // BUNDLE API TESTS

  // GET /bundles should reject unauthenticated requests
  it("GET /bundles should reject unauthenticated requests", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/bundles",
    });

    assert.equal(response.statusCode, 401);
  });

  // GET /bundles should return active bundles for authenticated users
  it("GET /bundles should return active bundles", async () => {
    const token = jwt.sign({ role: "customer" }, process.env.JWT_SECRET!, {
      subject: "test-customer-id",
      expiresIn: "1h",
      algorithm: "HS256",
    });

    const response = await app.inject({
      method: "GET",
      url: "/bundles",
      headers: {
        authorization: `Bearer ${token}`,
      },
    });

    assert.equal(response.statusCode, 200);

    const body = response.json();

    assert.equal(body.status, "success");
    assert.ok(Array.isArray(body.data));
    assert.equal(body.count, body.data.length);
  });

  // GET /bundles/:id should reject unauthenticated requests
  it("GET /bundles/:id should reject unauthenticated requests", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/bundles/11111111-1111-4111-8111-111111111111",
    });

    assert.equal(response.statusCode, 401);
  });

  // GET /bundles/:id should reject invalid UUIDs
  it("GET /bundles/:id should reject invalid bundle IDs", async () => {
    const token = jwt.sign({ role: "customer" }, process.env.JWT_SECRET!, {
      subject: "test-customer-id",
      expiresIn: "1h",
      algorithm: "HS256",
    });

    const response = await app.inject({
      method: "GET",
      url: "/bundles/invalid-id",
      headers: {
        authorization: `Bearer ${token}`,
      },
    });

    assert.equal(response.statusCode, 400);
  });

  // GET /bundles/:id should return 404 for a nonexistent bundle
  it("GET /bundles/:id should return 404 for a nonexistent bundle", async () => {
    const token = jwt.sign({ role: "customer" }, process.env.JWT_SECRET!, {
      subject: "test-customer-id",
      expiresIn: "1h",
      algorithm: "HS256",
    });

    const response = await app.inject({
      method: "GET",
      url: "/bundles/11111111-1111-4111-8111-111111111111",
      headers: {
        authorization: `Bearer ${token}`,
      },
    });

    assert.equal(response.statusCode, 404);
    assert.equal(response.json().message, "Bundle not found");
  });

  it("POST /bundles/items should reject unauthenticated requests", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/bundles/items",
      payload: {
        bundleId: "11111111-1111-4111-8111-111111111111",
        productId: "22222222-2222-4222-8222-222222222222",
        quantity: 2,
      },
    });

    assert.equal(response.statusCode, 401);
  });

  it("POST /bundles/items should reject customers", async () => {
    const token = jwt.sign({ role: "customer" }, process.env.JWT_SECRET!, {
      subject: "test-customer-id",
      expiresIn: "1h",
      algorithm: "HS256",
    });

    const response = await app.inject({
      method: "POST",
      url: "/bundles/items",
      headers: {
        authorization: `Bearer ${token}`,
      },
      payload: {
        bundleId: "11111111-1111-4111-8111-111111111111",
        productId: "22222222-2222-4222-8222-222222222222",
        quantity: 2,
      },
    });

    assert.equal(response.statusCode, 403);
  });

  it("POST /bundles/items should reject invalid bundle IDs", async () => {
    const token = jwt.sign({ role: "admin" }, process.env.JWT_SECRET!, {
      subject: "test-admin-id",
      expiresIn: "1h",
      algorithm: "HS256",
    });

    const response = await app.inject({
      method: "POST",
      url: "/bundles/items",
      headers: {
        authorization: `Bearer ${token}`,
      },
      payload: {
        bundleId: "invalid-id",
        productId: "22222222-2222-4222-8222-222222222222",
        quantity: 2,
      },
    });

    assert.equal(response.statusCode, 400);
  });

  it("POST /bundles/items should reject zero quantity", async () => {
    const token = jwt.sign({ role: "admin" }, process.env.JWT_SECRET!, {
      subject: "test-admin-id",
      expiresIn: "1h",
      algorithm: "HS256",
    });

    const response = await app.inject({
      method: "POST",
      url: "/bundles/items",
      headers: {
        authorization: `Bearer ${token}`,
      },
      payload: {
        bundleId: "11111111-1111-4111-8111-111111111111",
        productId: "22222222-2222-4222-8222-222222222222",
        quantity: 0,
      },
    });

    assert.equal(response.statusCode, 400);
  });

  it("POST /bundles/items should reject quantities above 100", async () => {
    const token = jwt.sign({ role: "admin" }, process.env.JWT_SECRET!, {
      subject: "test-admin-id",
      expiresIn: "1h",
      algorithm: "HS256",
    });

    const response = await app.inject({
      method: "POST",
      url: "/bundles/items",
      headers: {
        authorization: `Bearer ${token}`,
      },
      payload: {
        bundleId: "11111111-1111-4111-8111-111111111111",
        productId: "22222222-2222-4222-8222-222222222222",
        quantity: 101,
      },
    });

    assert.equal(response.statusCode, 400);
  });
});
