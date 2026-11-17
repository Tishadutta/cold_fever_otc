import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { FastifyInstance } from "fastify";
import jwt from "jsonwebtoken";
import { buildServer } from "../server";

describe("product update and deactivation routes", () => {
  let app: FastifyInstance;
  const id = "22222222-2222-4222-8222-222222222222";
  const token = (role: string) => jwt.sign({ role }, process.env.JWT_SECRET!, {
    subject: `product-test-${role}`, expiresIn: "1h", algorithm: "HS256",
  });

  before(async () => {
    process.env.JWT_SECRET ??= "cold-fever-test-secret-only";
    app = await buildServer({ logger: false });
  });
  after(async () => { await app.close(); });

  it("requires authentication for PATCH and DELETE", async () => {
    for (const method of ["PATCH", "DELETE"] as const) {
      const response = await app.inject({ method, url: `/products/${id}`, payload: { name: "Updated" } });
      assert.equal(response.statusCode, 401);
    }
  });

  it("allows only admins to update and deactivate products", async () => {
    for (const method of ["PATCH", "DELETE"] as const) {
      const response = await app.inject({ method, url: `/products/${id}`, headers: { authorization: `Bearer ${token("customer")}` }, payload: { name: "Updated" } });
      assert.equal(response.statusCode, 403);
    }
  });

  it("rejects invalid IDs and invalid or empty update payloads", async () => {
    const headers = { authorization: `Bearer ${token("admin")}` };
    assert.equal((await app.inject({ method: "PATCH", url: "/products/not-a-uuid", headers, payload: { name: "Updated" } })).statusCode, 400);
    assert.equal((await app.inject({ method: "PATCH", url: `/products/${id}`, headers, payload: {} })).statusCode, 400);
    assert.equal((await app.inject({ method: "PATCH", url: `/products/${id}`, headers, payload: { price: "0" } })).statusCode, 400);
    assert.equal((await app.inject({ method: "PATCH", url: `/products/${id}`, headers, payload: { stock: -1 } })).statusCode, 400);
    assert.equal((await app.inject({ method: "PATCH", url: `/products/${id}`, headers, payload: { name: "   " } })).statusCode, 400);
  });

  it("returns 404 when an active product does not exist", { skip: !process.env.PRODUCT_TEST_DATABASE_URL }, async () => {
    const headers = { authorization: `Bearer ${token("admin")}` };
    const response = await app.inject({ method: "PATCH", url: `/products/${id}`, headers, payload: { name: "Updated" } });
    assert.equal(response.statusCode, 404, response.body);
    const deactivate = await app.inject({ method: "DELETE", url: `/products/${id}`, headers });
    assert.equal(deactivate.statusCode, 404, deactivate.body);
  });
});
